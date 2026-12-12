import { cameraPosition, norm, sub, planeCoordinates } from "../core/geometry";
import { ScanEstimator } from "../core/calibration";
import { RepDetector, VelocityEstimator } from "../core/metrics";
import { requestSensors, Sensors } from "./sensors";
import type { CameraPreset } from "./sensors";
import type {
  Calibration,
  Diagnostics,
  Lift,
  Phase,
  PlateSelection,
  Pose,
  Session,
  TrackingResult,
  VioResult,
  VelocitySample,
} from "../types";

type Events = {
  phase: (phase: Phase) => void;
  error: (message: string) => void;
  tracking: (result: TrackingResult) => void;
  diagnostics: (diagnostics: Diagnostics) => void;
  calibration: (calibration: Calibration | null) => void;
  sample: (sample: VelocitySample, reps: Session["reps"]) => void;
  session: (session: Session) => void;
};
const waitFor = (test: () => boolean, ms: number, message: string) =>
  new Promise<void>((resolve, reject) => {
    const start = performance.now();
    const tick = () => {
      if (test()) resolve();
      else if (performance.now() - start > ms) reject(new Error(message));
      else setTimeout(tick, 50);
    };
    tick();
  });
export class CaptureEngine {
  phase: Phase = "idle";
  calibration: Calibration | null = null;
  candidate: Calibration | null = null;
  private sensors = new Sensors();
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private capture = document.createElement("canvas");
  private context = this.capture.getContext("2d", {
    willReadFrequently: true,
  })!;
  private tracker: Worker | null = null;
  private vio: Worker | null = null;
  private trackerReady = false;
  private vioReady = false;
  private vioStarted = false;
  private trackerBusy = false;
  private vioPending = 0;
  private scan: ScanEstimator | null = null;
  private callback = 0;
  private generation = 0;
  private frameClock = 0;
  private lastClock = -Infinity;
  private lastMedia = -Infinity;
  private lastVio = -Infinity;
  private trackers = new Map<number, TrackingResult>();
  private metadata = new Map<number, { media: number; perf: number }>();
  private pendingVio = new Map<number, VioResult>();
  private poseHistory: { t: number; pose: Pose }[] = [];
  private lastTrack: TrackingResult | null = null;
  private estimator = new VelocityEstimator();
  private detector = new RepDetector();
  private session: Session | null = null;
  private startMedia: number | null = null;
  private lastSeenSample = -Infinity;
  private origin: [number, number] | null = null;
  private processed: number[] = [];
  private syncValues: number[] = [];
  private syncChanges = 0;
  private axesChanges = 0;
  private scanStarted = 0;
  private lastUi = 0;
  private heartbeat = 0;
  private lastResultAt = 0;
  private backend = "WASM";
  private invalid = false;
  private diagnostic: Diagnostics = {
    fps: 0,
    latencyMs: 0,
    points: 0,
    imuHz: 0,
    backend: "WASM",
    scanStatus: "Ready to begin",
    baselineM: 0,
    landmarks: 0,
    residualMm: null,
    stability: 0,
    elapsed: 0,
    warnings: [],
  };
  constructor(
    private events: Events,
    private preset: CameraPreset = "iphone17",
    private retainCalibration = false,
  ) {}
  private setPhase(phase: Phase) {
    this.phase = phase;
    this.events.phase(phase);
  }
  async start(video: HTMLVideoElement) {
    const generation = ++this.generation;
    this.setPhase("starting");
    this.video = video;
    this.invalid = false;
    let cameraPromise: Promise<MediaStream> | null = null;
    try {
      if (!isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw new Error(
          "Open this app over HTTPS to use the camera and motion sensors.",
        );
      if (innerWidth > innerHeight)
        throw new Error(
          "Hold your phone upright in portrait, then start again.",
        );
      // Both permission requests begin before the first await, preserving iOS user activation.
      const motion = requestSensors();
      cameraPromise = navigator.mediaDevices.getUserMedia({
        audio: false,
        video: this.constraints(),
      });
      const both = await Promise.allSettled([motion, cameraPromise]);
      if (both[1].status === "fulfilled") this.stream = both[1].value;
      for (const result of both)
        if (result.status === "rejected") throw result.reason;
      if (generation !== this.generation) {
        this.stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      const sensors = this.sensors;
      await sensors.initialize(this.preset);
      if (generation !== this.generation) {
        sensors.stop();
        return;
      }
      this.stream = await this.mainCamera(this.stream!);
      if (generation !== this.generation) {
        this.stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.srcObject = this.stream;
      await video.play();
      if (generation !== this.generation) return;
      await waitFor(
        () => generation !== this.generation || video.videoWidth > 0,
        5000,
        "The camera did not start. Try Safari again.",
      );
      if (generation !== this.generation) return;
      const scale = 360 / Math.min(video.videoWidth, video.videoHeight);
      this.capture.width = Math.round(video.videoWidth * scale);
      this.capture.height = Math.round(video.videoHeight * scale);
      this.initWorkers();
      await waitFor(
        () =>
          generation !== this.generation ||
          (this.trackerReady && this.vioReady),
        30000,
        "Vision assets could not initialize. Reload online and try again.",
      );
      if (generation !== this.generation) return;
      await waitFor(
        () =>
          generation !== this.generation || this.sensors.history.length > 10,
        10000,
        "No motion samples arrived. Use your iPhone and allow Motion & Orientation Access.",
      );
      if (generation !== this.generation) return;
      this.stream.getVideoTracks()[0].onended = () =>
        this.invalidate("The camera stopped. Start the camera and scan again.");
      this.sensors.onBump = () => {
        if (this.phase === "ready" || this.phase === "lifting")
          this.invalidate(
            "Phone movement detected. Put it back on its support and scan again.",
          );
      };
      this.sensors.onSample = (sample) => {
        if (this.phase === "scan" && this.vioStarted) {
          const a = new Float64Array(sample);
          this.vio?.postMessage({ type: "imu", samples: a.buffer }, [a.buffer]);
        }
      };
      document.addEventListener("visibilitychange", this.visibility);
      window.addEventListener("orientationchange", this.orientation);
      screen.orientation?.addEventListener("change", this.orientation);
      this.lastResultAt = performance.now();
      this.heartbeat = window.setInterval(() => {
        if (
          ["scan", "ready", "lifting"].includes(this.phase) &&
          performance.now() - this.lastResultAt > 4000
        )
          this.invalidate(
            "Camera tracking stopped responding. Start a fresh scan.",
          );
        if (
          ["scan", "ready", "lifting"].includes(this.phase) &&
          performance.now() - this.sensors.lastReceivedAt > 1500
        )
          this.invalidate(
            "Motion sensor stream stopped. Start the camera again.",
          );
      }, 1500);
      this.setPhase("outline");
      this.schedule();
    } catch (error) {
      if (generation !== this.generation) return;
      this.close();
      this.events.error(error instanceof Error ? error.message : String(error));
    }
  }
  get frameSize() {
    return { width: this.capture.width, height: this.capture.height };
  }
  get mediaStream() {
    return this.stream;
  }
  get profile() {
    return this.sensors.device?.label ?? "Camera";
  }
  private constraints(): MediaTrackConstraints {
    return {
      facingMode: { ideal: "environment" },
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 60, max: 60 },
    };
  }
  private async mainCamera(stream: MediaStream) {
    let devices: MediaDeviceInfo[];
    try {
      devices = await navigator.mediaDevices.enumerateDevices();
    } catch {
      return stream;
    }
    const main = devices.find(
      (d) =>
        d.kind === "videoinput" &&
        /^(back camera|rückkamera|caméra arrière|cámara trasera)$/i.test(
          d.label,
        ),
    );
    if (
      !main ||
      stream.getVideoTracks()[0].getSettings().deviceId === main.deviceId
    )
      return stream;
    stream.getTracks().forEach((t) => t.stop());
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { ...this.constraints(), deviceId: { exact: main.deviceId } },
    });
  }
  private initWorkers() {
    this.tracker = new Worker(
      new URL("../workers/tracker.ts", import.meta.url),
      { type: "module" },
    );
    this.vio = new Worker(appUrl("vendor/vio/worker.js"), { type: "module" });
    this.tracker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") this.trackerReady = true;
      if (m.type === "error") {
        this.events.error(m.message);
        this.invalidate("Plate tracker failed. Restart the camera.");
      }
      if (m.type === "track") this.onTrack(m as TrackingResult);
    };
    this.vio.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") {
        this.vioReady = true;
        this.backend = `${m.threads} WASM thread${m.threads === 1 ? "" : "s"}`;
      }
      if (m.type === "started") {
        this.vioStarted = true;
        this.backend = m.gpu ? "WebGPU + WASM" : this.backend;
        this.sendImuHistory();
      }
      if (m.type === "dropped")
        this.vioPending = Math.max(0, this.vioPending - 1);
      if (m.type === "result") {
        this.vioPending = Math.max(0, this.vioPending - 1);
        if (this.phase !== "scan") return;
        this.pendingVio.set(m.t, m);
        this.combine(m.t);
        if (m.sync) this.synchronize(m.sync);
      }
      if (m.type === "error") {
        this.events.error(`Calibration engine: ${m.message}`);
        this.invalidate("Calibration engine failed. Restart the camera.");
      }
    };
    const workerError = (e: ErrorEvent) => {
      this.events.error(e.message || "A vision worker failed to load.");
      this.invalidate("Vision worker stopped. Restart the camera.");
    };
    this.tracker.onerror = workerError;
    this.vio.onerror = workerError;
    this.tracker.postMessage({ type: "init" });
    this.vio.postMessage({ type: "init", threads: crossOriginIsolated });
  }
  select(selection: PlateSelection) {
    this.invalid = false;
    this.calibration = null;
    this.candidate = null;
    this.events.calibration(null);
    this.tracker?.postMessage({ type: "selection", selection });
    this.trackerBusy = false;
    this.lastTrack = null;
    this.beginVio();
    this.setPhase("scan");
  }
  private beginVio() {
    const { width, height } = this.frameSize,
      rig = this.sensors.buildRig(width, height);
    const k = this.sensors.profiles.intrinsics(
      width,
      height,
      this.sensors.calibration.focal35,
    );
    this.scan = new ScanEstimator(
      k,
      width,
      height,
      this.stream!.getVideoTracks()[0].getSettings(),
    );
    this.candidate = null;
    this.events.calibration(null);
    this.poseHistory = [];
    this.trackers.clear();
    this.pendingVio.clear();
    this.vioStarted = false;
    this.vioPending = 0;
    this.lastVio = -Infinity;
    this.scanStarted = performance.now();
    this.lastResultAt = performance.now();
    this.vio?.postMessage({
      type: "start",
      rig,
      gpu: true,
      watchdog: { enabled: true, stillStart: true },
    });
  }
  private sendImuHistory() {
    const a = new Float64Array(this.sensors.history.flat());
    this.vio?.postMessage({ type: "imu", samples: a.buffer }, [a.buffer]);
  }
  private synchronize(sync: NonNullable<VioResult["sync"]>) {
    if (this.axesChanges < 2 && this.sensors.correctAxes(sync)) {
      this.axesChanges++;
      this.syncValues = [];
      this.beginVio();
      return;
    }
    // The same conservative convergence criteria as the upstream capture page.
    this.syncValues.push(sync.offsetMs);
    this.syncValues = this.syncValues.slice(-3);
    const stable =
      this.syncValues.length === 3 &&
      Math.max(...this.syncValues) - Math.min(...this.syncValues) < 4;
    if (
      this.syncChanges < 2 &&
      stable &&
      sync.correlation > 0.93 &&
      sync.intervals >= 250 &&
      sync.rateRadS > 0.15 &&
      Math.abs(sync.offsetMs) >= 15
    ) {
      this.sensors.calibration.timeOffsetMs = Math.round(
        this.sensors.calibration.timeOffsetMs + sync.offsetMs,
      );
      this.sensors.save();
      this.syncChanges++;
      this.syncValues = [];
      this.beginVio();
    }
    if (
      sync.correlation > 0.9 &&
      sync.axisSpread >= 0.3 &&
      sync.intervals >= 200 &&
      sync.rotationErrorDeg > 45
    ) {
      // A mismatched sensor-axis convention cannot yield an accepted calibration.
      this.invalidate(
        "Camera and gyroscope axes disagree. Restart the camera; this browser/device combination needs calibration.",
      );
    }
  }
  private schedule() {
    if (this.video && this.phase !== "idle" && this.phase !== "review")
      this.callback = this.video.requestVideoFrameCallback(this.onFrame);
  }
  private onFrame: VideoFrameRequestCallback = (now, meta) => {
    this.schedule();
    if (
      !["scan", "ready", "lifting"].includes(this.phase) ||
      this.invalid ||
      this.trackerBusy
    )
      return;
    const sizeScale =
      360 / Math.min(this.video!.videoWidth, this.video!.videoHeight);
    if (
      Math.round(this.video!.videoWidth * sizeScale) !== this.capture.width ||
      Math.round(this.video!.videoHeight * sizeScale) !== this.capture.height
    ) {
      this.invalidate("Camera dimensions changed. A fresh scan is required.");
      return;
    }
    if (meta.mediaTime === this.lastMedia) return;
    const perf = performance.now();
    const choices = [meta.captureTime, meta.presentationTime, now];
    while (
      this.frameClock < 2 &&
      (!Number.isFinite(choices[this.frameClock]) ||
        Math.abs(choices[this.frameClock]! - perf) > 1000 ||
        choices[this.frameClock]! <= this.lastClock)
    )
      this.frameClock++;
    const clock = choices[this.frameClock] ?? now;
    this.lastClock = clock;
    const scan = this.phase === "scan";
    if (
      scan &&
      (!this.vioStarted || this.vioPending >= 2 || clock - this.lastVio < 30)
    )
      return;
    if (
      this.lastMedia !== -Infinity &&
      meta.mediaTime - this.lastMedia > 0.2 &&
      this.phase === "lifting"
    )
      this.estimator.reset();
    this.lastMedia = meta.mediaTime;
    const t = Math.round((clock + this.sensors.calibration.timeOffsetMs) * 1e6);
    this.context.drawImage(
      this.video!,
      0,
      0,
      this.capture.width,
      this.capture.height,
    );
    const rgba = this.context.getImageData(
      0,
      0,
      this.capture.width,
      this.capture.height,
    ).data;
    const gray = new Uint8Array(this.capture.width * this.capture.height);
    for (let i = 0, j = 0; i < gray.length; i++, j += 4)
      gray[i] = (77 * rgba[j] + 150 * rgba[j + 1] + 29 * rgba[j + 2]) >> 8;
    this.metadata.set(t, { media: meta.mediaTime, perf: clock });
    if (this.metadata.size > 150) {
      const oldest = this.metadata.keys().next().value!;
      this.metadata.delete(oldest);
      this.trackers.delete(oldest);
      this.pendingVio.delete(oldest);
    }
    if (scan) {
      const copy = gray.slice();
      this.vioPending++;
      this.lastVio = clock;
      this.vio?.postMessage(
        { type: "frame", t, gray: copy.buffer, ...this.frameSize },
        [copy.buffer],
      );
    }
    this.trackerBusy = true;
    this.tracker?.postMessage(
      { type: "frame", t, gray: gray.buffer, ...this.frameSize },
      [gray.buffer],
    );
  };
  private onTrack(track: TrackingResult) {
    this.trackerBusy = false;
    this.lastResultAt = performance.now();
    this.lastTrack = track;
    this.events.tracking(track);
    this.trackers.set(track.t, track);
    const meta = this.metadata.get(track.t);
    if (!meta) return;
    if (this.phase === "scan") this.combine(track.t);
    if ((this.phase === "ready" || this.phase === "lifting") && !track.valid) {
      this.invalidate(track.reason ?? "Tracking lost. Scan again.");
      return;
    }
    const now = performance.now();
    this.processed.push(now);
    this.processed = this.processed.filter((t) => now - t < 1000);
    this.diagnostic = {
      ...this.diagnostic,
      fps: this.processed.length,
      latencyMs: Math.max(0, now - meta.perf) + 50,
      points: track.points.length,
      imuHz: this.sensors.rate,
      backend: this.backend,
      elapsed: (now - this.scanStarted) / 1000,
      warnings:
        this.processed.length < 25 && this.phase === "lifting"
          ? ["Processing below 30 fps; review timing before trusting results."]
          : [],
    };
    if (this.phase === "lifting" && this.calibration && this.session) {
      const pos = planeCoordinates(track.hub, this.calibration);
      if (!this.origin && pos) this.origin = pos;
      this.startMedia ??= meta.media;
      const time = meta.media - this.startMedia;
      if (time <= this.lastSeenSample) return;
      this.lastSeenSample = time;
      const velocity = pos ? this.estimator.update(time, pos[1]) : null;
      const sample: VelocitySample = {
        time,
        xM: pos && this.origin ? pos[0] - this.origin[0] : null,
        yM: pos && this.origin ? pos[1] - this.origin[1] : null,
        velocityMps: velocity,
        valid: velocity !== null,
        confidence: track.confidence,
        latencyMs: this.diagnostic.latencyMs,
        reason: velocity === null ? "Filter warming up" : undefined,
      };
      this.session.samples.push(sample);
      this.detector.update(sample);
      this.session.reps = [...this.detector.reps];
      this.events.sample(sample, this.session.reps);
      if (time >= 600)
        this.invalidate("Ten-minute capture limit reached. Start a new set.");
    }
    if (now - this.lastUi > 100) {
      this.lastUi = now;
      this.events.diagnostics({ ...this.diagnostic });
    }
  }
  private combine(t: number) {
    const v = this.pendingVio.get(t),
      track = this.trackers.get(t);
    if (!v || !track || !this.scan) return;
    this.pendingVio.delete(t);
    const pose = Array.from(v.camera) as Pose;
    if (v.status === "track") this.poseHistory.push({ t: t / 1e9, pose });
    this.poseHistory = this.poseHistory.filter((p) => t / 1e9 - p.t < 0.8);
    const c = this.scan.update(v, track);
    this.candidate = c;
    this.diagnostic = {
      ...this.diagnostic,
      scanStatus: this.scan.message,
      baselineM: this.scan.baseline,
      landmarks: this.scan.count,
      residualMm:
        this.scan.residual === null ? null : this.scan.residual * 1000,
      stability: this.scan.stability,
    };
    this.events.calibration(c);
  }
  finishScan() {
    const c = this.candidate;
    if (!c || !this.lastTrack || performance.now() - this.lastResultAt > 300)
      throw new Error(
        "The scan is not stable yet. Keep the plate visible and continue the sweep.",
      );
    const still =
      this.poseHistory.length > 5 &&
      this.poseHistory.at(-1)!.t - this.poseHistory[0].t >= 0.6 &&
      this.poseHistory.every(
        (p) =>
          norm(
            sub(
              cameraPosition(p.pose),
              cameraPosition(this.poseHistory.at(-1)!.pose),
            ),
          ) < 0.015,
      );
    if (performance.now() - this.sensors.stillSince < 1000 || !still)
      throw new Error(
        "Set the phone on its support and leave it still for one second, then finish.",
      );
    this.calibration = c;
    this.vio?.postMessage({ type: "stop" });
    this.vioStarted = false;
    this.tracker?.postMessage({ type: "calibration", calibration: c });
    this.trackerBusy = false;
    this.setPhase("ready");
    this.events.calibration(c);
  }
  startSet(lift: Lift) {
    if (!this.calibration || this.invalid)
      throw new Error("Complete a fresh calibration scan first.");
    this.session = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      lift,
      calibration: this.calibration,
      samples: [],
      reps: [],
      demo: false,
    };
    this.startMedia = null;
    this.origin = null;
    this.lastSeenSample = -Infinity;
    this.estimator = new VelocityEstimator();
    this.detector = new RepDetector();
    this.processed = [];
    this.setPhase("lifting");
    return this.session.id;
  }
  stopSet(reason?: string) {
    if (this.session) {
      this.detector.finish();
      this.session.reps = [...this.detector.reps];
      this.session.interrupted = reason;
      this.events.session(this.session);
      this.session = null;
    }
    if (
      this.retainCalibration &&
      !reason &&
      this.calibration &&
      !this.invalid
    ) {
      this.setPhase("ready");
    } else {
      this.close(false);
      this.setPhase("review");
    }
  }
  rescan() {
    if (!this.stream) {
      this.setPhase("idle");
      return;
    }
    this.invalid = false;
    this.calibration = null;
    this.candidate = null;
    this.lastTrack = null;
    this.trackerBusy = false;
    this.vio?.postMessage({ type: "stop" });
    this.tracker?.postMessage({ type: "stop" });
    this.events.calibration(null);
    this.setPhase("outline");
    this.lastResultAt = performance.now();
  }
  private invalidate(message: string) {
    if (this.invalid || !["scan", "ready", "lifting"].includes(this.phase))
      return;
    this.invalid = true;
    this.candidate = null;
    this.calibration = null;
    this.events.calibration(null);
    if (this.phase === "lifting") {
      const last = this.session?.samples.at(-1);
      if (last) {
        const s = {
          ...last,
          time: last.time + 0.000001,
          valid: false,
          velocityMps: null,
          reason: message,
        };
        this.session?.samples.push(s);
        this.detector.update(s);
      }
      this.stopSet(message);
    } else {
      this.vio?.postMessage({ type: "stop" });
      this.setPhase("outline");
    }
    this.events.error(message);
  }
  private visibility = () => {
    if (document.hidden)
      this.interrupt(
        "Capture interrupted while the app was hidden. A fresh scan is required.",
      );
  };
  private orientation = () =>
    this.interrupt(
      "Phone orientation changed. Return to portrait and start a fresh scan.",
    );
  private interrupt(message: string) {
    if (this.phase === "lifting") this.invalidate(message);
    else if (this.phase !== "idle" && this.phase !== "review") {
      this.close();
      this.events.error(message);
    }
  }
  close(setIdle = true) {
    ++this.generation;
    if (this.video && this.callback)
      this.video.cancelVideoFrameCallback(this.callback);
    this.callback = 0;
    window.clearInterval(this.heartbeat);
    this.tracker?.terminate();
    this.vio?.terminate();
    this.tracker = null;
    this.vio = null;
    this.trackerReady = false;
    this.vioReady = false;
    this.vioStarted = false;
    this.trackerBusy = false;
    this.vioPending = 0;
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    this.sensors.stop();
    this.sensors = new Sensors();
    document.removeEventListener("visibilitychange", this.visibility);
    window.removeEventListener("orientationchange", this.orientation);
    screen.orientation?.removeEventListener("change", this.orientation);
    this.metadata.clear();
    this.pendingVio.clear();
    this.trackers.clear();
    this.poseHistory = [];
    this.frameClock = 0;
    this.lastClock = -Infinity;
    this.lastMedia = -Infinity;
    this.syncChanges = 0;
    this.axesChanges = 0;
    this.syncValues = [];
    if (setIdle) this.setPhase("idle");
  }
}
import { appUrl } from "../urls";
