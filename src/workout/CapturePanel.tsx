import { tr } from "../i18n/index";
import { useEffect, useRef, useState } from "react";
import { CaptureEngine } from "../capture/engine";
import { SetRecorder } from "../capture/recorder";
import { contains, simplePolygon } from "../core/geometry";
import type {
  Calibration,
  Phase,
  Point,
  Session,
  TrackingResult,
} from "../types";
import { Dialog } from "../components/Dialog";
import { useWorkout } from "./context";
import { completeSet, putSettings, saveCapture } from "./repository";
import type { Workout } from "./types";
import { numberText } from "./logic";
import { primeRestAudio } from "../components/RestTimer";
import { download } from "../storage";
export function CapturePanel({
  workout,
  initialSet,
  initialMode = "velocity",
  onClose,
}: {
  workout: Workout;
  initialSet: string;
  initialMode?: "video" | "velocity";
  onClose: () => void;
}) {
  const ctx = useWorkout(),
    [setId, setSetId] = useState(initialSet),
    [phase, setPhase] = useState<Phase>("idle"),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [outline, setOutline] = useState<Point[]>([]),
    [track, setTrack] = useState<TrackingResult | null>(null),
    [calibration, setCalibration] = useState<Calibration | null>(null),
    [scanStatus, setScanStatus] = useState(""),
    [reps, setReps] = useState(0),
    [speed, setSpeed] = useState<number | null>(null),
    [saving, setSaving] = useState(false),
    [remember, setRemember] = useState(false),
    [videoChoice, setVideoChoice] = useState<boolean | null>(
      ctx.settings.videoPolicy === "ask"
        ? null
        : ctx.settings.videoPolicy === "always",
    );
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    engine = useRef<CaptureEngine | null>(null),
    stream = useRef<MediaStream | null>(null),
    recorder = useRef<SetRecorder | null>(null),
    take = useRef<Session | null>(null),
    captureSet = useRef(setId),
    completeRequested = useRef(false),
    pending = useRef<Promise<void>>(Promise.resolve()),
    closing = useRef(false),
    starting = useRef(false),
    mounted = useRef(true);
  const [videoOnly, setVideoOnly] = useState(initialMode === "video");
  const selected = workout.sets.find((s) => s.id === setId)!,
    velocity = !!selected.exercise.velocityLift && !videoOnly;
  const [aspect, setAspect] = useState("3 / 4");
  const [failedCapture, setFailedCapture] = useState<{
    session: Session;
    setId: string;
    complete: boolean;
  } | null>(null);
  const latest = useRef({ ctx, workout });
  latest.current = { ctx, workout };
  useEffect(() => {
    mounted.current = true;
    ctx.setCaptureBusy(true);
    const hidden = () => {
      if (document.hidden && take.current && !engine.current) {
        void finishVideo("Recording interrupted while the app was hidden.");
      }
    };
    const leaving = (event: BeforeUnloadEvent) => {
      if (take.current || engine.current?.phase === "lifting") {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", leaving);
    let lock: WakeLockSentinel | null = null;
    void navigator.wakeLock
      ?.request("screen")
      .then((l) => {
        if (!mounted.current) void l.release();
        else lock = l;
      })
      .catch(() => {});
    return () => {
      mounted.current = false;
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("beforeunload", leaving);
      if (engine.current?.phase === "lifting")
        engine.current.stopSet("The capture screen was closed.");
      else if (take.current) void finishVideo("The capture screen was closed.");
      engine.current?.close();
      void recorder.current?.stop("Capture was closed.");
      stream.current?.getTracks().forEach((t) => t.stop());
      void pending.current.finally(() => ctx.setCaptureBusy(false));
      void lock?.release();
    };
  }, []);
  async function persist(session: Session) {
    setSaving(true);
    try {
      const record = await recorder.current?.stop(session.interrupted ?? "");
      recorder.current = null;
      if (record) session.recordingId = record.id;
      const saved = await saveCapture(workout.id, captureSet.current, session);
      setFailedCapture(null);
      if (saved && completeRequested.current && !session.interrupted) {
        primeRestAudio();
        await completeSet(workout.id, captureSet.current, true);
      }
      if (record?.status === "failed")
        setError(
          `Video could not be fully saved: ${record.error}. Velocity metrics were retained.`,
        );
      else
        setMessage(
          session.interrupted
            ? "Interrupted take saved. Reopen the camera for a fresh scan."
            : completeRequested.current
              ? "Take saved and set completed."
              : "Take saved. Mark the set complete when ready.",
        );
      await latest.current.ctx.refresh();
    } catch (e) {
      setFailedCapture({
        session,
        setId: captureSet.current,
        complete: completeRequested.current,
      });
      void latest.current.ctx.refresh().catch(() => {});
      setError(
        `Could not finish saving: ${String(e instanceof Error ? e.message : e)}. Retry or download the metrics before closing this screen.`,
      );
    } finally {
      if (mounted.current) setSaving(false);
      completeRequested.current = false;
      take.current = null;
    }
  }
  async function finishVideo(reason = "") {
    const session = take.current;
    if (!session) return;
    take.current = null;
    session.interrupted = reason || undefined;
    setPhase("ready");
    pending.current = persist(session);
    await pending.current;
  }
  async function startCamera() {
    if (starting.current) return;
    starting.current = true;
    setError("");
    setMessage("");
    if (videoChoice === null && velocity) {
      setError("Choose whether to save video first.");
      starting.current = false;
      return;
    }
    if (remember && ctx.settings.videoPolicy === "ask")
      void ctx.act(() =>
        putSettings({
          ...ctx.settings,
          videoPolicy: videoChoice ? "always" : "never",
        }),
      );
    if (velocity) {
      engine.current?.close();
      stream.current = null;
      engine.current = new CaptureEngine(
        {
          phase: setPhase,
          error: setError,
          tracking: setTrack,
          calibration: setCalibration,
          diagnostics: (d) => setScanStatus(d.scanStatus),
          sample: (s, rs) => {
            setSpeed(s.valid ? s.velocityMps : null);
            setReps(rs.length);
          },
          session: (s) => {
            pending.current = persist(s);
          },
        },
        ctx.settings.cameraPreset,
        true,
      );
      await engine.current.start(video.current!);
    } else {
      setPhase("starting");
      try {
        const result = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (closing.current || !mounted.current) {
          result.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = result;
        result.getVideoTracks()[0].addEventListener("ended", () => {
          if (take.current) void finishVideo("The camera stream ended.");
        });
        video.current!.srcObject = result;
        await video.current!.play();
        setPhase("ready");
      } catch (e) {
        setError(String(e));
        setPhase("idle");
      }
    }
    starting.current = false;
  }
  async function begin() {
    if (saving || starting.current) return;
    setError("");
    setMessage("");
    setReps(0);
    setSpeed(null);
    captureSet.current = setId;
    completeRequested.current = false;
    if (remember && ctx.settings.videoPolicy === "ask")
      void ctx.act(() =>
        putSettings({
          ...ctx.settings,
          videoPolicy: videoChoice ? "always" : "never",
        }),
      );
    try {
      let id: string;
      if (velocity)
        id = engine.current!.startSet(selected.exercise.velocityLift!);
      else {
        const s: Session = {
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          lift: selected.exercise.name,
          calibration: null,
          samples: [],
          reps: [],
          demo: false,
        };
        take.current = s;
        id = s.id;
        setPhase("lifting");
      }
      if (videoChoice || !velocity) {
        const media = engine.current?.mediaStream ?? stream.current;
        if (!media) throw new Error("Camera stream is unavailable.");
        const r = new SetRecorder({
          workoutId: workout.id,
          setId,
          captureId: id,
        });
        recorder.current = r;
        starting.current = true;
        setSaving(true);
        try {
          await r.start(media);
        } catch (e) {
          recorder.current = null;
          setError(
            `Video unavailable: ${String(e)}. You can still save this set's metrics.`,
          );
        } finally {
          starting.current = false;
          setSaving(false);
        }
      }
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  }
  function stop(complete: boolean) {
    if (starting.current) return;
    if (complete) primeRestAudio();
    completeRequested.current = complete;
    if (engine.current) engine.current.stopSet();
    else void finishVideo();
  }
  async function close() {
    if (saving) return;
    closing.current = true;
    if (engine.current?.phase === "lifting")
      engine.current.stopSet("Capture closed before the set was saved.");
    else if (take.current)
      await finishVideo("Capture closed before the set was saved.");
    engine.current?.close();
    stream.current?.getTracks().forEach((t) => t.stop());
    await pending.current;
    onClose();
  }
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const size = engine.current?.frameSize ?? {
      width: video.current?.videoWidth || 360,
      height: video.current?.videoHeight || 480,
    };
    c.width = size.width || 360;
    c.height = size.height || 480;
    const context = c.getContext("2d")!;
    context.clearRect(0, 0, c.width, c.height);
    const polygon =
      phase === "outline" || phase === "hub" ? outline : (track?.outline ?? []);
    if (polygon.length) {
      context.beginPath();
      polygon.forEach((p, i) =>
        i ? context.lineTo(...p) : context.moveTo(...p),
      );
      if (phase !== "outline") context.closePath();
      context.strokeStyle = "#d5f778";
      context.lineWidth = 3;
      context.stroke();
      polygon.forEach((p) => {
        context.beginPath();
        context.arc(...p, 4, 0, Math.PI * 2);
        context.fillStyle = "#d5f778";
        context.fill();
      });
    }
    if (track?.hub && phase !== "outline") {
      context.beginPath();
      context.arc(...track.hub, 8, 0, Math.PI * 2);
      context.stroke();
    }
  }, [outline, track, phase]);
  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!velocity || !["outline", "hub"].includes(phase)) return;
    const r = event.currentTarget.getBoundingClientRect();
    const p: Point = [
      ((event.clientX - r.left) * event.currentTarget.width) / r.width,
      ((event.clientY - r.top) * event.currentTarget.height) / r.height,
    ];
    if (phase === "outline") setOutline([...outline, p].slice(0, 24));
    else if (!contains(p, outline))
      setError("Tap the sleeve centre inside the plate face.");
    else {
      setError("");
      engine.current?.select({ outline, hub: p });
    }
  }
  const inFlight = phase === "lifting" || saving;
  return (
    <Dialog
      title={tr("Capture a set")}
      wide
      onClose={() => void close()}
      locked={saving}
    >
      <label>
        {tr("Set to capture") + " "}
        <select
          value={setId}
          disabled={inFlight || phase === "starting"}
          onChange={(e) => {
            const next = workout.sets.find((s) => s.id === e.target.value)!;
            if (!!next.exercise.velocityLift !== velocity) {
              engine.current?.close();
              engine.current = null;
              stream.current?.getTracks().forEach((t) => t.stop());
              stream.current = null;
              setPhase("idle");
            }
            setSetId(e.target.value);
            if (ctx.settings.videoPolicy === "ask") setVideoChoice(null);
            setMessage("");
          }}
        >
          {workout.sets.map((s) => (
            <option key={s.id} value={s.id}>
              {tr("{{v0}} \u00B7 set {{v1}}{{v2}}", {
                v0: s.exercise.name,
                v1: s.round + 1,
                v2: s.status === "completed" ? " \u2713" : "",
              })}
            </option>
          ))}
        </select>
      </label>
      {velocity && videoChoice === null && (
        <div className="card">
          <h3>{tr("Keep a video of this set?")}</h3>
          <p>
            {tr(
              "Metrics are saved either way. Video uses local storage on this phone.",
            )}
          </p>
          <div className="action-row">
            <button
              className="button small"
              onClick={() => setVideoChoice(false)}
            >
              {tr("Metrics only")}
            </button>
            <button
              className="button small"
              onClick={() => setVideoChoice(true)}
            >
              {tr("Save video too")}
            </button>
          </div>
          <label className="check-label">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />{" "}
            {tr("Remember my choice") + " "}
          </label>
        </div>
      )}
      {velocity &&
        videoChoice !== null &&
        ctx.settings.videoPolicy === "ask" &&
        !inFlight && (
          <div className="action-row">
            <span className="muted">
              {videoChoice ? tr("Video + metrics") : tr("Metrics only")}
            </span>
            <button
              className="text-button"
              onClick={() => setVideoChoice(null)}
            >
              {tr("Change recording choice")}
            </button>
            <label className="check-label">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />{" "}
              {tr("Remember my choice") + " "}
            </label>
          </div>
        )}
      <p className="muted">
        {velocity
          ? tr(
              "Use the main rear camera in portrait. Trace the plate face, tap its sleeve centre, then scan it with a small sideways movement. Settle the phone before lifting.",
            )
          : tr(
              "Video only for this exercise. Enter reps and load in the set log.",
            )}
      </p>
      <div
        className={`camera-layout ${selected.exercise.velocityLift ? "with-tools" : ""}`}
      >
        {selected.exercise.velocityLift && (
          <aside className="capture-mode-tools" aria-label={tr("Camera tools")}>
            <button
              className={`button small ${!videoOnly ? "primary" : ""}`}
              aria-pressed={!videoOnly}
              disabled={inFlight || phase === "starting"}
              onClick={() => {
                engine.current?.close();
                engine.current = null;
                stream.current?.getTracks().forEach((t) => t.stop());
                stream.current = null;
                setVideoOnly(false);
                setPhase("idle");
              }}
            >
              {tr("\u25CE Velocity")}
            </button>
            <button
              className={`button small ${videoOnly ? "primary" : ""}`}
              aria-pressed={videoOnly}
              disabled={inFlight || phase === "starting"}
              onClick={() => {
                engine.current?.close();
                engine.current = null;
                stream.current?.getTracks().forEach((t) => t.stop());
                stream.current = null;
                setVideoOnly(true);
                setPhase("idle");
              }}
            >
              {tr("\u25BB Video only")}
            </button>
          </aside>
        )}
        <div className="workout-viewfinder" style={{ aspectRatio: aspect }}>
          <video
            ref={video}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight)
                setAspect(`${v.videoWidth} / ${v.videoHeight}`);
            }}
            playsInline
            muted
            autoPlay
            aria-label={tr("Live camera")}
          />
          <canvas
            ref={canvas}
            onPointerDown={point}
            aria-label={tr("Plate selection")}
          />
          {phase === "lifting" && (
            <div className="capture-readout">
              {velocity
                ? tr("{{v0}} m/s \u00B7 {{v1}} reps", {
                    v0: numberText(speed, 2),
                    v1: reps,
                  })
                : tr("\u25CF Recording")}
            </div>
          )}
        </div>
      </div>
      <p className="capture-instructions">
        {phase === "outline"
          ? tr("Tap at least four points around the plate face in order.")
          : phase === "hub"
            ? tr("Tap the centre of the bar sleeve.")
            : phase === "scan"
              ? tr(scanStatus)
              : phase === "ready"
                ? tr("Ready. Keep the phone fixed.")
                : phase === "starting"
                  ? tr("Opening camera and motion sensors\u2026")
                  : phase === "lifting"
                    ? tr("Set in progress.")
                    : tr("Open the camera when you are ready.")}
      </p>
      {calibration && (
        <p className="muted">
          {tr("Estimated face: {{v0}} \u00D7 {{v1}} cm", {
            v0: numberText(calibration.widthM * 100),
            v1: numberText(calibration.heightM * 100),
          })}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {tr(error)}
        </p>
      )}
      {failedCapture && (
        <div className="action-row">
          <button
            className="button small"
            disabled={saving}
            onClick={() => {
              captureSet.current = failedCapture.setId;
              completeRequested.current = failedCapture.complete;
              pending.current = persist(failedCapture.session);
            }}
          >
            {tr("Retry saving take")}
          </button>
          <button
            className="text-button"
            onClick={() =>
              download(
                `barpath-take-${failedCapture.session.id}.json`,
                JSON.stringify(failedCapture.session, null, 2),
                "application/json",
              )
            }
          >
            {tr("Download unsaved take metrics")}
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="success-message">
          {tr(message)}
        </p>
      )}
      <div className="action-row">
        {["idle", "review"].includes(phase) && (
          <button
            className="button primary"
            disabled={saving || (velocity && videoChoice === null)}
            onClick={() => void startCamera()}
          >
            {tr("Open camera")}
          </button>
        )}
        {phase === "outline" && (
          <>
            <button
              className="text-button"
              onClick={() => setOutline(outline.slice(0, -1))}
            >
              {tr("Undo point")}
            </button>
            <button
              className="button small"
              onClick={() => {
                if (simplePolygon(outline)) {
                  setError("");
                  setPhase("hub");
                } else
                  setError(
                    "Use at least four points without crossing the outline.",
                  );
              }}
            >
              {tr("Close outline")}
            </button>
          </>
        )}
        {phase === "hub" && (
          <button className="text-button" onClick={() => setPhase("outline")}>
            {tr("Edit outline")}
          </button>
        )}
        {phase === "scan" && (
          <button
            className="button primary"
            disabled={!calibration}
            onClick={() => {
              try {
                engine.current?.finishScan();
              } catch (e) {
                setError(String(e));
              }
            }}
          >
            {tr("Finish scan")}
          </button>
        )}
        {phase === "ready" && (
          <>
            <button
              className="button primary"
              disabled={saving || (velocity && videoChoice === null)}
              onClick={() => void begin()}
            >
              {tr("Start capture")}
            </button>
            {velocity && (
              <button
                className="text-button"
                disabled={saving}
                onClick={() => {
                  setOutline([]);
                  setTrack(null);
                  engine.current?.rescan();
                }}
              >
                {tr("Fresh scan")}
              </button>
            )}
          </>
        )}
        {phase === "lifting" && (
          <>
            <button
              className="button primary"
              disabled={saving}
              onClick={() => stop(true)}
            >
              {tr("\u2713 Save take & complete set")}
            </button>
            <button
              className="button small"
              disabled={saving}
              onClick={() => stop(false)}
            >
              {tr("Save take only")}
            </button>
          </>
        )}
        <button
          className="text-button"
          disabled={saving}
          onClick={() => void close()}
        >
          {saving ? tr("Saving\u2026") : tr("Close camera")}
        </button>
      </div>
      {phase === "ready" && velocity && (
        <p className="muted">
          {tr(
            "You can capture the next set here while the camera stays open. Movement, backgrounding, or closing the camera requires a fresh scan.",
          )}
        </p>
      )}
    </Dialog>
  );
}
