import { locale, tr } from "./i18n/index";
import { useEffect, useRef, useState } from "react";
import { useWorkout } from "./workout/context";
import { CaptureEngine } from "./capture/engine";
import { checkEngines } from "./capture/health";
import { appUrl, repositoryUrl } from "./urls";
import type { CameraPreset } from "./capture/sensors";
import { contains, simplePolygon } from "./core/geometry";
import { demoSession } from "./core/demo";
import { toCsv } from "./core/metrics";
import {
  download,
  listSessions,
  listTrials,
  removeSession,
  saveSession,
  saveTrial,
} from "./storage";
import { VelocityChart } from "./components/VelocityChart";
import type {
  Calibration,
  Diagnostics,
  Lift,
  Phase,
  Point,
  Rep,
  Session,
  TrackingResult,
  ValidationTrial,
  VelocitySample,
} from "./types";
import "./styles.css";
const defaults: Diagnostics = {
  fps: 0,
  latencyMs: 0,
  points: 0,
  imuHz: 0,
  backend: "Not started",
  scanStatus: "",
  baselineM: 0,
  landmarks: 0,
  residualMm: null,
  stability: 0,
  elapsed: 0,
  warnings: [],
};
const number = (value: number | null | undefined, digits = 2) =>
  value === null || value === undefined ? "—" : value.toFixed(digits);
const date = (s: string) =>
  new Date(s).toLocaleString(locale(), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const stages = ["Select plate", "Scan & settle", "Lift"];
export default function App() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [tab, setTab] = useState<"measure" | "history" | "lab">("measure");
  const [lift, setLift] = useState<Lift>("Squat");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("iphone17");
  const [outline, setOutline] = useState<Point[]>([]);
  const [hub, setHub] = useState<Point | null>(null);
  const [track, setTrack] = useState<TrackingResult | null>(null);
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [diagnostics, setDiagnostics] = useState(defaults);
  const [sample, setSample] = useState<VelocitySample | null>(null);
  const [liveSamples, setLiveSamples] = useState<VelocitySample[]>([]);
  const [reps, setReps] = useState<Rep[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [trials, setTrials] = useState<ValidationTrial[]>([]);
  const [error, setError] = useState("");
  const [health, setHealth] = useState("");
  const [checking, setChecking] = useState(false);
  const [measured, setMeasured] = useState("");
  const [storageError, setStorageError] = useState("");
  const [cacheReady, setCacheReady] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const engine = useRef<CaptureEngine | null>(null);
  const trace = useRef<VelocitySample[]>([]);
  const lastRender = useRef(0);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const { needRefresh, offlineReady, updateApp, setCaptureBusy, canUpdate } =
    useWorkout();
  const updateServiceWorker = (_reload: boolean) => updateApp();
  const busy = [
    "starting",
    "outline",
    "hub",
    "scan",
    "ready",
    "lifting",
  ].includes(phase);
  useEffect(() => {
    setCaptureBusy(busy || checking);
    return () => setCaptureBusy(false);
  }, [busy, checking, setCaptureBusy]);
  const activeStage =
    phase === "scan" ? 1 : phase === "ready" || phase === "lifting" ? 2 : 0;
  const sampleMode = phase === "review" && !!session?.demo;
  const currentReps = phase === "review" ? (session?.reps ?? []) : reps;
  const shownSamples =
    phase === "review" ? (session?.samples ?? []) : liveSamples;
  const mean = currentReps.length
    ? currentReps.reduce((s, r) => s + r.meanMps, 0) / currentReps.length
    : null;
  const best = currentReps.length
    ? Math.max(...currentReps.map((r) => r.meanMps))
    : null;
  const latest = currentReps.at(-1);
  const currentCalibration = calibration ?? session?.calibration ?? null;
  const refresh = async () => {
    try {
      setSessions(await listSessions());
      setTrials(await listTrials());
      setStorageError("");
    } catch {
      setStorageError(
        "Local storage is unavailable. Export your results before leaving.",
      );
    }
  };
  useEffect(() => {
    void refresh();
    let disposed = false;
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.ready
        .then(() => {
          if (!disposed) setCacheReady(true);
        })
        .catch(() => {});
    }
    return () => {
      disposed = true;
      if (engine.current?.phase === "lifting")
        engine.current.stopSet("Returned to the workout menu.");
      engine.current?.close();
      void wakeLock.current?.release();
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    if (busy) {
      void navigator.wakeLock
        ?.request("screen")
        .then((lock) => {
          if (cancelled) void lock.release();
          else wakeLock.current = lock;
        })
        .catch(() => {});
    } else {
      void wakeLock.current?.release();
      wakeLock.current = null;
    }
    return () => {
      cancelled = true;
      void wakeLock.current?.release();
      wakeLock.current = null;
    };
  }, [busy]);
  useEffect(() => {
    const canvas = overlay.current;
    if (!canvas) return;
    const context = canvas.getContext("2d")!;
    const { width, height } = engine.current?.frameSize ?? {
      width: 360,
      height: 480,
    };
    canvas.width = width || 360;
    canvas.height = height || 480;
    const polygon =
      phase === "outline" || phase === "hub" ? outline : (track?.outline ?? []);
    const center = phase === "outline" || phase === "hub" ? hub : track?.hub;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (polygon.length) {
      context.beginPath();
      polygon.forEach((p, i) =>
        i ? context.lineTo(...p) : context.moveTo(...p),
      );
      if (phase !== "outline") context.closePath();
      context.strokeStyle = "#d5f778";
      context.lineWidth = 2;
      context.stroke();
      if (phase !== "outline") {
        context.fillStyle = "#d5f77818";
        context.fill();
      }
      if (phase === "outline")
        polygon.forEach((p) => {
          context.beginPath();
          context.arc(...p, 3.5, 0, 2 * Math.PI);
          context.fillStyle = "#d5f778";
          context.fill();
        });
    }
    if (center) {
      context.strokeStyle = "#d5f778";
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(...center, 7, 0, 2 * Math.PI);
      context.moveTo(center[0] - 11, center[1]);
      context.lineTo(center[0] + 11, center[1]);
      context.moveTo(center[0], center[1] - 11);
      context.lineTo(center[0], center[1] + 11);
      context.stroke();
    }
    if (phase === "scan" || phase === "lifting")
      (track?.points ?? []).forEach((p) => {
        context.fillStyle = "#d5f77899";
        context.fillRect(p[0] - 1, p[1] - 1, 2, 2);
      });
  }, [outline, hub, track, phase]);
  const start = () => {
    setError("");
    setSession(null);
    setSample(null);
    setReps([]);
    setLiveSamples([]);
    trace.current = [];
    setOutline([]);
    setHub(null);
    setTrack(null);
    setCalibration(null);
    setDiagnostics(defaults);
    const e = new CaptureEngine(
      {
        phase: (next) => {
          setPhase(next);
          if (next === "outline") {
            setOutline([]);
            setHub(null);
            setTrack(null);
          }
        },
        error: setError,
        tracking: setTrack,
        diagnostics: setDiagnostics,
        calibration: setCalibration,
        sample: (s, repList) => {
          trace.current.push(s);
          const now = performance.now();
          if (now - lastRender.current > 90) {
            lastRender.current = now;
            setSample(s);
            setReps([...repList]);
            setLiveSamples(trace.current.slice(-600));
          }
        },
        session: (s) => {
          setSession(s);
          setReps(s.reps);
          setSample(s.samples.filter((s) => s.valid).at(-1) ?? null);
          void saveSession(s)
            .then(refresh)
            .catch(() =>
              setStorageError(
                "The session could not be saved. Export the CSV now.",
              ),
            );
        },
      },
      cameraPreset,
    );
    engine.current?.close();
    engine.current = e;
    void e.start(video.current!);
  };
  const stop = () => {
    if (phase === "lifting") engine.current?.stopSet();
    else engine.current?.close();
  };
  const captureClick = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== "outline" && phase !== "hub") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const p: Point = [
      ((event.clientX - rect.left) * event.currentTarget.width) / rect.width,
      ((event.clientY - rect.top) * event.currentTarget.height) / rect.height,
    ];
    if (phase === "outline") {
      if (outline.length < 24) setOutline([...outline, p]);
    } else {
      if (!contains(p, outline)) {
        setError("Place the sleeve centre inside the plate outline.");
        return;
      }
      setHub(p);
      setError("");
      engine.current?.select({ outline, hub: p });
    }
  };
  const closeOutline = () => {
    if (!simplePolygon(outline)) {
      setError(
        "Tap at least four points around a clear plate face, in order. Avoid crossing the outline.",
      );
      return;
    }
    setError("");
    setPhase("hub");
  };
  const finishScan = () => {
    try {
      engine.current?.finishScan();
      setError("");
    } catch (e) {
      setError(String((e as Error).message));
    }
  };
  const beginSet = () => {
    try {
      trace.current = [];
      setLiveSamples([]);
      setError("");
      engine.current?.startSet(lift);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const rescan = () => {
    setOutline([]);
    setHub(null);
    setTrack(null);
    setCalibration(null);
    setError("");
    engine.current?.rescan();
  };
  const showSample = () => {
    engine.current?.close();
    setCalibration(null);
    setSession(demoSession());
    setPhase("review");
    setTab("measure");
    setError("");
  };
  const selectSaved = (s: Session) => {
    engine.current?.close();
    setCalibration(null);
    setSession(s);
    setPhase("review");
    setTab("measure");
    setError("");
  };
  const check = async () => {
    setChecking(true);
    setHealth("Loading local vision engines…");
    try {
      setHealth(await checkEngines());
    } catch (e) {
      setHealth((e as Error).message);
    } finally {
      setChecking(false);
    }
  };
  const addTrial = async () => {
    const m = Number(measured) / 100;
    if (!currentCalibration || !Number.isFinite(m) || m <= 0) {
      setError("Enter the measured horizontal plate width in centimetres.");
      return;
    }
    const trial: ValidationTrial = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      calibrationId: currentCalibration.id,
      estimatedM: currentCalibration.widthM,
      measuredM: m,
      errorPercent: (100 * (currentCalibration.widthM - m)) / m,
    };
    try {
      await saveTrial(trial);
      setMeasured("");
      await refresh();
      setError("");
    } catch {
      setStorageError("The validation result could not be saved.");
    }
  };
  const exportSession = () => {
    if (session)
      download(
        `barpath-${session.demo ? "sample" : session.createdAt.replaceAll(":", "-")}.csv`,
        toCsv(session.samples),
      );
  };
  return (
    <div className="app-shell">
      <header className="site-header">
        <a
          className="wordmark"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            if (!busy) setTab("measure");
          }}
        >
          <img src={appUrl("icon.svg")} width="32" height="32" alt="" />
          {tr("barpath")}
          <span className="wordmark-tag">{tr("VELOCITY LAB")}</span>
        </a>
        <nav aria-label={tr("Main navigation")}>
          {(["measure", "history", "lab"] as const).map((t) => (
            <button
              key={t}
              className={tab === t ? "nav-active" : ""}
              disabled={busy && t !== tab}
              onClick={() => setTab(t)}
            >
              {t === "measure"
                ? tr("Measure")
                : t === "history"
                  ? tr("Sessions")
                  : tr("Calibration lab")}
            </button>
          ))}
        </nav>
        <span className="local-badge">
          <i />
          {" " + tr("On your device") + " "}
        </span>
      </header>

      <main>
        <div className="page-heading">
          <div>
            <p className="eyebrow">{tr("YOUR PERSONAL TRAINING INSTRUMENT")}</p>
            <h1>
              {tab === "history"
                ? tr("A record of your work.")
                : tab === "lab"
                  ? tr("Measure the measurement.")
                  : tr("Every rep tells a story.")}
            </h1>
            <p className="lede">
              {tab === "history"
                ? tr("Your sets stay right here, on this device.")
                : tab === "lab"
                  ? tr(
                      "Check automatic sizing against a real measurement before trusting the numbers.",
                    )
                  : tr(
                      "A clearer view of bar speed. Scan your plate, set down your phone, and lift.",
                    )}
            </p>
          </div>
          <div className="version-label">
            <span>{tr("CAMERA + MOTION")}</span>
            <b>{tr("01 / PERSONAL EDITION")}</b>
          </div>
        </div>

        {error && (
          <div className="notice error" role="alert">
            <span>{tr(error)}</span>
            <button
              aria-label={tr("Dismiss message")}
              onClick={() => setError("")}
            >
              ×
            </button>
          </div>
        )}
        {storageError && (
          <div className="notice" role="status">
            {tr(storageError)}
          </div>
        )}
        {needRefresh && !busy && canUpdate && (
          <div className="notice">
            {tr("A new version is ready.") + " "}
            <button onClick={() => void updateServiceWorker(true)}>
              {tr("Update app \u2197")}
            </button>
          </div>
        )}

        {tab === "measure" && (
          <>
            <div className="workflow-strip">
              {stages.map((stage, i) => (
                <div
                  key={stage}
                  className={`workflow-step ${i === activeStage && phase !== "review" ? "current" : ""} ${i < activeStage ? "complete" : ""}`}
                >
                  <span>
                    {i < activeStage ? "\u2713" : tr("0{{v0}}", { v0: i + 1 })}
                  </span>
                  {tr(stage)}
                  <small>
                    {tr(
                      [
                        "Choose the visible face",
                        "Find its real-world scale",
                        "See your velocity",
                      ][i],
                    )}
                  </small>
                </div>
              ))}
              <span className="workflow-end">
                {tr("NO STANDARD PLATE SIZE REQUIRED") + " "}
                <span>↗</span>
              </span>
            </div>
            <div className="measurement-grid">
              <section
                className="camera-card"
                aria-label={tr("Camera and plate selection")}
              >
                <div className="card-title">
                  <span>
                    <i
                      className={`status-dot ${phase === "lifting" ? "recording" : ""}`}
                    />
                    {sampleMode
                      ? tr("SAMPLE SESSION")
                      : phase === "review"
                        ? tr("SESSION COMPLETE")
                        : busy
                          ? tr("CAMERA VIEW")
                          : tr("YOUR NEXT SET")}
                  </span>
                  <span className="mono">
                    {phase === "lifting"
                      ? tr("{{v0}} s", { v0: number(sample?.time ?? 0, 1) })
                      : busy
                        ? engine.current?.profile
                        : tr("1\u00D7 REAR CAMERA")}
                  </span>
                </div>
                <div className={`viewfinder ${busy ? "camera-active" : ""}`}>
                  <video
                    ref={video}
                    muted
                    playsInline
                    autoPlay
                    aria-label={tr("Rear camera preview")}
                  />
                  <canvas
                    ref={overlay}
                    className={
                      phase === "outline" || phase === "hub"
                        ? "interactive"
                        : ""
                    }
                    onPointerDown={captureClick}
                    aria-label={tr(
                      "Tap around the plate face, then mark the sleeve centre",
                    )}
                  />
                  {(!busy || phase === "starting") && (
                    <div className="camera-placeholder">
                      <div className="plate-illustration" aria-hidden="true">
                        <div className="plate-orbit" />
                        <div className="plate-ring">
                          <span>↗</span>
                        </div>
                        <div className="plate-track" />
                        <span className="plate-label">
                          {tr("TRACK THE CENTRE. SEE THE SPEED.")}
                        </span>
                      </div>
                      <h2>
                        {phase === "starting"
                          ? tr("Opening your camera\u2026")
                          : phase === "review"
                            ? sampleMode
                              ? tr("A feel for the flow.")
                              : tr("Good work. Keep the data.")
                            : tr("Ready when you are.")}
                      </h2>
                      <p>
                        {phase === "starting"
                          ? tr(
                              "Allow camera and motion access. Hold your phone upright.",
                            )
                          : phase === "review"
                            ? sampleMode
                              ? tr(
                                  "This is a synthetic example, not a camera measurement.",
                                )
                              : tr(
                                  "Review your velocity curve and export the frame data below.",
                                )
                            : tr(
                                "Start with your phone supported, facing a clear, textured plate. Keep the entire bar path in view.",
                              )}
                      </p>
                      {phase !== "starting" && (
                        <div className="placeholder-actions">
                          <button className="button primary" onClick={start}>
                            {phase === "review"
                              ? tr("Measure a new set")
                              : tr("Start camera")}{" "}
                            <span>↗</span>
                          </button>
                          {phase === "idle" && (
                            <button
                              className="text-button"
                              onClick={showSample}
                            >
                              {tr("Explore a sample") + " "}
                              <span>→</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {busy && phase !== "starting" && (
                    <>
                      <div className="viewfinder-corners" />
                      <div className="camera-instruction">
                        <span className="instruction-index">
                          {tr("0{{v0}}", { v0: activeStage + 1 })}
                        </span>
                        <div>
                          <strong>
                            {phase === "outline"
                              ? tr("Outline the plate face")
                              : phase === "hub"
                                ? tr("Tap the sleeve centre")
                                : phase === "scan"
                                  ? tr("Scan, then set the phone down")
                                  : phase === "ready"
                                    ? tr("Calibrated. Ready to lift.")
                                    : tr("Capture in progress")}
                          </strong>
                          <p>
                            {phase === "outline"
                              ? tr(
                                  "Tap 6\u201312 points around the face, in order. Keep the phone still.",
                                )
                              : phase === "hub"
                                ? tr(
                                    "Mark the centre where the bar passes through the plate.",
                                  )
                                : phase === "scan"
                                  ? tr(diagnostics.scanStatus)
                                  : phase === "ready"
                                    ? tr(
                                        "Keep the phone fixed and the plate visible. Start when ready.",
                                      )
                                    : tr(
                                        "Move in the plate plane. Keep the phone fixed.",
                                      )}
                          </p>
                        </div>
                      </div>
                    </>
                  )}
                </div>
                <div className="camera-controls">
                  <span className="camera-note">
                    {phase === "scan"
                      ? tr("{{v0}} m scan span \u00B7 {{v1}} plate landmarks", {
                          v0: number(diagnostics.baselineM, 2),
                          v1: diagnostics.landmarks,
                        })
                      : phase === "ready" && calibration
                        ? tr("{{v0}} \u00D7 {{v1}} cm estimated face", {
                            v0: number(calibration.widthM * 100, 1),
                            v1: number(calibration.heightM * 100, 1),
                          })
                        : phase === "review"
                          ? sampleMode
                            ? tr("SYNTHETIC EXAMPLE \u00B7 4 REPS")
                            : tr("SET COMPLETE \u00B7 EXPORT A COPY")
                          : phase === "lifting"
                            ? tr(
                                "{{v0}} processed fps \u00B7 {{v1}} ms est. delay",
                                {
                                  v0: diagnostics.fps,
                                  v1: number(diagnostics.latencyMs, 0),
                                },
                              )
                            : tr("Camera frames stay on your phone")}
                  </span>
                  <div className="control-actions">
                    {phase === "outline" && (
                      <>
                        <button
                          className="text-button"
                          disabled={!outline.length}
                          onClick={() => setOutline(outline.slice(0, -1))}
                        >
                          {tr("Undo")}
                        </button>
                        <button
                          className="button small primary"
                          disabled={outline.length < 4}
                          onClick={closeOutline}
                        >
                          {tr("Close outline \u2192")}
                        </button>
                      </>
                    )}
                    {phase === "hub" && (
                      <button
                        className="text-button"
                        onClick={() => setPhase("outline")}
                      >
                        {tr("Edit outline")}
                      </button>
                    )}
                    {phase === "scan" && (
                      <button
                        className="button small primary"
                        disabled={!calibration}
                        onClick={finishScan}
                      >
                        {tr("Finish scan \u2192")}
                      </button>
                    )}
                    {phase === "ready" && (
                      <>
                        <button className="text-button" onClick={rescan}>
                          {tr("Rescan")}
                        </button>
                        <button
                          className="button small primary"
                          onClick={beginSet}
                        >
                          {tr("Start set \u2192")}
                        </button>
                      </>
                    )}
                    {busy && (
                      <button
                        className={`button small ${phase === "lifting" ? "stop-button" : "quiet"}`}
                        onClick={stop}
                      >
                        {phase === "lifting"
                          ? tr("\u25A0 Stop set")
                          : tr("Cancel")}
                      </button>
                    )}
                  </div>
                </div>
              </section>

              <aside className="readout-column">
                <section className="velocity-card">
                  <div className="card-title">
                    <span>
                      {phase === "review"
                        ? tr("SET MEAN CONCENTRIC")
                        : tr("VERTICAL VELOCITY")}
                    </span>
                    <span
                      className={`readout-state ${phase === "lifting" ? "live" : ""}`}
                    >
                      {sampleMode
                        ? tr("SAMPLE")
                        : phase === "lifting"
                          ? tr("LIVE")
                          : phase === "review"
                            ? tr("RESULT")
                            : tr("STANDBY")}
                    </span>
                  </div>
                  <div className="big-number">
                    {number(
                      phase === "review"
                        ? mean
                        : phase === "lifting"
                          ? sample?.velocityMps
                          : null,
                    )}
                    <span>{tr("m/s")}</span>
                  </div>
                  <div className="velocity-axis">
                    <span>{tr("ECCENTRIC")}</span>
                    <div>
                      <i
                        style={{
                          left: `${Math.max(2, Math.min(98, 50 + (sample?.velocityMps ?? 0) * 35))}%`,
                        }}
                      />
                    </div>
                    <span>{tr("CONCENTRIC")}</span>
                  </div>
                  <p className="readout-caption">
                    {sampleMode
                      ? tr("An example of the results you can explore.")
                      : phase === "lifting"
                        ? sample?.valid
                          ? tr(
                              "Positive is up. Live estimate uses a 100 ms filter.",
                            )
                          : tr(
                              "Collecting enough frames for a velocity estimate\u2026",
                            )
                        : phase === "review"
                          ? tr("Mean upward speed across completed reps.")
                          : tr(
                              "Live speed appears once you start a calibrated set.",
                            )}
                  </p>
                </section>
                <section className="stat-grid">
                  <div>
                    <span>{tr("COMPLETED REPS")}</span>
                    <strong>
                      {currentReps.length.toString().padStart(2, "0")}
                    </strong>
                  </div>
                  <div>
                    <span>
                      {phase === "review"
                        ? tr("BEST REP")
                        : tr("LAST REP MEAN")}
                    </span>
                    <strong>
                      {number(phase === "review" ? best : latest?.meanMps)}
                      <small>{tr("m/s")}</small>
                    </strong>
                  </div>
                </section>
                <section className="setup-card">
                  <div className="card-title">
                    <span>{tr("THE MOVEMENT")}</span>
                    <span>↙</span>
                  </div>
                  <label className="sr-only" htmlFor="lift">
                    {tr("Movement")}
                  </label>
                  <select
                    id="lift"
                    value={phase === "review" ? (session?.lift ?? lift) : lift}
                    disabled={phase === "lifting" || phase === "review"}
                    onChange={(e) => setLift(e.target.value as Lift)}
                  >
                    <option value="Squat">{tr("Squat")}</option>
                    <option value="Bench press">{tr("Bench press")}</option>
                    <option value="Deadlift">{tr("Deadlift")}</option>
                  </select>
                  <p>
                    {tr(
                      "A fixed, mostly side-on view. Keep the bar\u2019s motion in the visible plate plane.",
                    )}
                  </p>
                </section>
              </aside>
            </div>

            {phase === "scan" && (
              <section className="scan-progress">
                <div>
                  <strong>
                    {calibration
                      ? tr("Geometry is stable")
                      : tr("Finding metric scale")}
                  </strong>
                  <span>
                    {tr("{{v0}} s \u00B7 {{v1}}", {
                      v0: number(diagnostics.elapsed, 0),
                      v1: diagnostics.backend,
                    })}
                  </span>
                </div>
                <progress
                  value={diagnostics.stability}
                  max={1}
                  aria-label={tr("Calibration stability")}
                />
                <p>
                  {tr(
                    "Keep the plate stationary. Start with a still hold, then sweep the phone sideways about half a metre with gentle changes of view. Scale is accepted only after a stable plate plane is found.",
                  )}
                </p>
              </section>
            )}
            {diagnostics.warnings.map((w) => (
              <div className="notice" key={w}>
                {tr(w)}
              </div>
            ))}
            {session?.interrupted && phase === "review" && (
              <div className="notice">
                {tr("This set ended early: {{v0}}", {
                  v0: session.interrupted,
                })}
              </div>
            )}
            <section className="chart-card">
              <div className="section-title">
                <div>
                  <p className="eyebrow">{tr("THE SHAPE OF YOUR SET")}</p>
                  <h2>
                    {tr("Velocity over time") + " "}
                    <span className="chart-dot" />
                  </h2>
                </div>
                <div className="chart-actions">
                  {phase === "review" && session && (
                    <>
                      <button className="text-button" onClick={exportSession}>
                        {tr("Export CSV \u2197")}
                      </button>
                      <button
                        className="text-button"
                        onClick={() =>
                          download(
                            `barpath-${session.id}.json`,
                            JSON.stringify(session, null, 2),
                            "application/json",
                          )
                        }
                      >
                        {tr("Session JSON \u2197")}
                      </button>
                    </>
                  )}
                </div>
              </div>
              {shownSamples.length ? (
                <VelocityChart samples={shownSamples} />
              ) : (
                <div className="chart-empty">
                  <div className="empty-chart-line" />
                  <p>{tr("A little effort. A useful signal.")}</p>
                  <span>
                    {tr("Your velocity curve will appear here during the set.")}
                  </span>
                </div>
              )}
              {currentReps.length > 0 && (
                <div className="rep-table-wrap">
                  <table className="rep-table">
                    <thead>
                      <tr>
                        <th>{tr("REP")}</th>
                        <th>{tr("MEAN \u2191")}</th>
                        <th>{tr("PEAK \u2191")}</th>
                        <th>{tr("TRAVEL")}</th>
                        <th>{tr("DURATION")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentReps.map((r) => (
                        <tr key={r.number}>
                          <td>{String(r.number).padStart(2, "0")}</td>
                          <td>
                            {number(r.meanMps)} <small>{tr("m/s")}</small>
                          </td>
                          <td>
                            {number(r.peakMps)} <small>{tr("m/s")}</small>
                          </td>
                          <td>
                            {number(r.travelM * 100, 1)}{" "}
                            <small>{tr("cm")}</small>
                          </td>
                          <td>
                            {number(r.end - r.start, 2)}{" "}
                            <small>{tr("s")}</small>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <div className="bottom-notes">
              <p>
                <strong>
                  {tr("A personal experiment in better feedback.")}
                </strong>{" "}
                {tr(
                  "Automatic scale is experimental. Use the calibration lab to check it; the accuracy target is 10% for rep means, not a guarantee.",
                ) + " "}
              </p>
              <details>
                <summary>
                  {tr("Setup & device details") + " "}
                  <span>+</span>
                </summary>
                <p>
                  {tr(
                    "Use the rear 1\u00D7 camera in portrait. Avoid edge-on plates, blank shiny faces, poor light, and moving backgrounds. Scan with the bar stationary, then leave the phone fixed throughout the set. Each camera reposition needs a fresh scan.",
                  )}
                </p>
                <label className="preset-label" htmlFor="camera-preset">
                  {tr("Camera model")}
                </label>
                <select
                  id="camera-preset"
                  className="preset-select"
                  disabled={busy}
                  value={cameraPreset}
                  onChange={(e) =>
                    setCameraPreset(e.target.value as CameraPreset)
                  }
                >
                  <option value="iphone17">
                    {tr("iPhone 17 \u00B7 main 26 mm")}
                  </option>
                  <option value="iphone17pro">
                    {tr("iPhone 17 Pro / Pro Max \u00B7 main 24 mm")}
                  </option>
                  <option value="auto">
                    {tr("Other device \u00B7 detected profile")}
                  </option>
                </select>
                <p>
                  {tr(
                    "Choose your actual model. Safari cannot distinguish every iPhone from its screen size.",
                  )}
                </p>
                <dl>
                  <div>
                    <dt>{tr("Processing")}</dt>
                    <dd>{tr("{{v0}} fps", { v0: diagnostics.fps })}</dd>
                  </div>
                  <div>
                    <dt>{tr("Motion samples")}</dt>
                    <dd>{tr("{{v0}} Hz", { v0: diagnostics.imuHz })}</dd>
                  </div>
                  <div>
                    <dt>{tr("Vision")}</dt>
                    <dd>{tr(diagnostics.backend)}</dd>
                  </div>
                  <div>
                    <dt>{tr("Plane residual")}</dt>
                    <dd>
                      {tr("{{v0}} mm", {
                        v0: number(diagnostics.residualMm, 1),
                      })}
                    </dd>
                  </div>
                </dl>
                <button
                  className="text-button"
                  disabled={busy || checking}
                  onClick={() => void check()}
                >
                  {checking
                    ? tr("Checking\u2026")
                    : tr("Check vision engines \u2197")}
                </button>
                {health && <p role="status">{health}</p>}
                <p>
                  {tr(
                    "Install on iPhone: Safari \u2192 Share \u2192 Add to Home Screen. Load once online so vision assets are cached.",
                  )}
                </p>
              </details>
            </div>
          </>
        )}

        {tab === "history" && (
          <section className="history-panel">
            <div className="section-title">
              <h2>
                {tr("Saved sessions") + " "}
                <span className="count">{sessions.length}</span>
              </h2>
              <button className="text-button" onClick={() => setTab("measure")}>
                {tr("Measure a set \u2197")}
              </button>
            </div>
            {sessions.length === 0 ? (
              <div className="empty-state">
                <span>↗</span>
                <h3>{tr("Your first set starts here.")}</h3>
                <p>
                  {tr(
                    "Completed sets are saved automatically. No account, no uploads.",
                  )}
                </p>
                <button
                  className="button primary"
                  onClick={() => setTab("measure")}
                >
                  {tr("Go to measure \u2192")}
                </button>
              </div>
            ) : (
              <div className="session-list">
                {sessions.map((s) => (
                  <article key={s.id}>
                    <button
                      className="session-open"
                      onClick={() => selectSaved(s)}
                    >
                      <span className="session-icon">↗</span>
                      <span>
                        <strong>{s.lift}</strong>
                        <small>
                          {tr("{{v0}}{{v1}}", {
                            v0: date(s.createdAt),
                            v1: s.interrupted ? tr(" \u00B7 interrupted") : "",
                          })}
                        </small>
                      </span>
                      <span className="session-summary">
                        {s.reps.length}
                        {" " + tr("reps") + " "}
                        <small>
                          {tr("{{v0}} m/s mean", {
                            v0: s.reps.length
                              ? number(
                                  s.reps.reduce((v, r) => v + r.meanMps, 0) /
                                    s.reps.length,
                                )
                              : "\u2014",
                          })}
                        </small>
                      </span>
                    </button>
                    <button
                      className="delete-button"
                      aria-label={tr("Delete {{v0}} session from {{v1}}", {
                        v0: s.lift,
                        v1: date(s.createdAt),
                      })}
                      onClick={() =>
                        void removeSession(s.id)
                          .then(refresh)
                          .catch(() =>
                            setStorageError("Could not delete this session."),
                          )
                      }
                    >
                      ×
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "lab" && (
          <div className="lab-grid">
            <section className="lab-card">
              <p className="eyebrow">
                {tr("FIRST MILESTONE \u00B7 SCALE VALIDATION")}
              </p>
              <h2>{tr("How close is your scan?")}</h2>
              <p>
                {tr(
                  "For development, measure the horizontal width of the same plate face you outlined. Compare it with the reconstructed width. The app never uses this measurement to set scale.",
                )}
              </p>
              <div className="lab-value">
                <span>{tr("LATEST ESTIMATED WIDTH")}</span>
                <strong>
                  {number(
                    currentCalibration ? currentCalibration.widthM * 100 : null,
                    1,
                  )}{" "}
                  <small>{tr("cm")}</small>
                </strong>
              </div>
              <label htmlFor="measured">
                {tr("Measured horizontal width (cm)")}
              </label>
              <div className="lab-input">
                <input
                  id="measured"
                  type="number"
                  min="1"
                  max="120"
                  step="0.1"
                  inputMode="decimal"
                  value={measured}
                  onChange={(e) => setMeasured(e.target.value)}
                  placeholder={tr("e.g. 37.5")}
                />
                <button
                  className="button primary"
                  disabled={!currentCalibration || !measured}
                  onClick={() => void addTrial()}
                >
                  {tr("Compare \u2192")}
                </button>
              </div>
              {!currentCalibration && (
                <p className="muted">
                  {tr("Complete a scan first, or open a saved camera session.")}
                </p>
              )}
              <div className="lab-protocol">
                <h3>{tr("The first acceptance check")}</h3>
                <p>
                  {tr(
                    "Scan three different plate sizes three times each. Aim for scale error within 5%, then verify rep mean velocity against marked travel and independently timed upward phases. Target the larger of 10% or 0.05 m/s error.",
                  )}
                </p>
              </div>
            </section>
            <section className="lab-card">
              <div className="section-title">
                <h2>{tr("Validation log")}</h2>
                {trials.length > 0 && (
                  <button
                    className="text-button"
                    onClick={() =>
                      download(
                        "barpath-scale-validation.json",
                        JSON.stringify(trials, null, 2),
                        "application/json",
                      )
                    }
                  >
                    {tr("Export \u2197")}
                  </button>
                )}
              </div>
              {!trials.length ? (
                <div className="empty-state compact">
                  <span>◎</span>
                  <p>{tr("Scan comparisons will appear here.")}</p>
                </div>
              ) : (
                <table className="rep-table">
                  <thead>
                    <tr>
                      <th>{tr("SCAN")}</th>
                      <th>{tr("EST.")}</th>
                      <th>{tr("REAL")}</th>
                      <th>{tr("ERROR")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trials.map((t, i) => (
                      <tr key={t.id}>
                        <td>{i + 1}</td>
                        <td>{number(t.estimatedM * 100, 1)}</td>
                        <td>{number(t.measuredM * 100, 1)}</td>
                        <td
                          className={
                            Math.abs(t.errorPercent) <= 5
                              ? "success-text"
                              : "error-text"
                          }
                        >
                          {tr("{{v0}}{{v1}}%", {
                            v0: t.errorPercent >= 0 ? "+" : "",
                            v1: number(t.errorPercent, 1),
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="engine-check">
                <button
                  className="text-button"
                  disabled={checking}
                  onClick={() => void check()}
                >
                  {checking
                    ? tr("Loading vision engines\u2026")
                    : tr("Check vision engines \u2197")}
                </button>
                {health && <p role="status">{health}</p>}
              </div>
            </section>
          </div>
        )}
      </main>
      <footer>
        <span>
          {tr("barpath")}{" "}
          <small>
            {tr("BY")}{" "}
            <a href={repositoryUrl} target="_blank" rel="noreferrer">
              {tr("HRSHED & CONTRIBUTORS")}
            </a>
          </small>
        </span>
        <p>
          <a href={appUrl("license.txt")} target="_blank" rel="noreferrer">
            {tr("Noncommercial \u00B7 attribution required")}
          </a>
        </p>
        <span className="offline-status">
          <i />
          {offlineReady || cacheReady
            ? tr("READY OFFLINE")
            : tr("LOCAL PROCESSING")}
        </span>
      </footer>
    </div>
  );
}
