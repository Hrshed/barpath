import { exerciseLabel, tr } from "../i18n/index";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useWorkout } from "./context";
import {
  createWorkout,
  fromKg,
  numberText,
  repTarget,
  rpeTarget,
  toKg,
  workoutTotals,
  previousSet,
} from "./logic";
import {
  beginWorkout,
  cancelWorkout,
  completeSet,
  finish,
  mutateWorkout,
  patchSet,
  putSettings,
} from "./repository";
import type { ScheduleDay, SetLog, Workout } from "./types";
import { Dialog } from "../components/Dialog";
import { primeRestAudio } from "../components/RestTimer";
import { CapturePanel } from "./CapturePanel";
import { database } from "../storage";
import { TrainingHub } from "./TrainingHub";
import { AddExercise } from "./AddExercise";
import { WorkoutSets } from "./WorkoutSets";
import { SetCaptures } from "./WorkoutDetail";
export function Today() {
  const ctx = useWorkout(),
    navigate = useNavigate(),
    [cancel, setCancel] = useState(false),
    [finishing, setFinishing] = useState(false),
    [capture, setCapture] = useState<{
      id: string;
      mode: "video" | "velocity";
    } | null>(null),
    [adding, setAdding] = useState(false),
    [renaming, setRenaming] = useState(false),
    [name, setName] = useState("");
  const active = ctx.workouts.find((w) => w.status === "active"),
    totals = active ? workoutTotals(active) : null;
  async function start(d: ScheduleDay) {
    const day = d.program.document.weeks
      .find((w) => w.week === d.week)!
      .days.find((x) => x.day === d.day);
    if (!day) return;
    await ctx.act(async () => {
      const saved = await beginWorkout({
        ...createWorkout(
          d.program,
          d.week,
          day,
          ctx.attempts,
          ctx.settings,
          d.date,
        ),
        trainingDate: d.date,
      });
      const db = await database();
      const fresh = await db.get("programs", d.program.id);
      if (fresh && fresh.currentWeek !== d.week)
        await db.put("programs", {
          ...fresh,
          currentWeek: d.week,
          weekStartedAt: d.date,
        });
      return saved;
    });
  }
  if (active)
    return (
      <>
        <div className="workout-topbar">
          <WorkoutClock startedAt={active.startedAt} />
          <button
            className="button primary"
            disabled={ctx.captureBusy}
            onClick={() => setFinishing(true)}
          >
            {tr("Finish workout")}
          </button>
        </div>
        <div className="page-heading">
          <div>
            <div className="routine-title">
              <h1>{active.name}</h1>
              <button
                aria-label={tr("Rename workout")}
                onClick={() => {
                  setName(active.name);
                  setRenaming(true);
                }}
              >
                ⋯
              </button>
            </div>
          </div>
        </div>
        <details className="card workout-notes">
          <summary>{tr("Notes")}</summary>
          <label>
            <span className="sr-only">{tr("Workout notes")}</span>
            <textarea
              defaultValue={active.notes}
              key={active.id}
              onChange={(e) => {
                const notes = e.target.value;
                if (notes !== active.notes)
                  void ctx.act(() =>
                    mutateWorkout(active.id, (w) => ({ ...w, notes })),
                  );
              }}
            />
          </label>
        </details>
        {renaming && (
          <Dialog
            title={tr("Rename workout")}
            onClose={() => setRenaming(false)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void ctx.act(async () => {
                  if (!name.trim()) throw new Error("Enter a workout name.");
                  const saved = await mutateWorkout(active.id, (w) => ({
                    ...w,
                    name: name.trim(),
                  }));
                  setRenaming(false);
                  return saved;
                });
              }}
            >
              <label>
                {tr("Workout name") + " "}
                <input
                  required
                  maxLength={160}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <button className="button primary">{tr("Save name")}</button>
            </form>
          </Dialog>
        )}
        <WorkoutSets
          key={active.id}
          workout={active}
          onCapture={(id, mode = "velocity") => setCapture({ id, mode })}
        />
        <button
          className="add-exercises-button"
          onClick={() => setAdding(true)}
        >
          {tr("\uFF0B Add exercises")}
        </button>
        {adding && (
          <AddExercise workout={active} onClose={() => setAdding(false)} />
        )}

        <div className="workout-actions">
          <p>
            {tr("{{v0}} reps \u00B7 {{v1}} {{v2}} volume", {
              v0: totals!.reps,
              v1: numberText(fromKg(totals!.volume, active.units), 0),
              v2: active.units,
            })}
          </p>
          <div className="action-row">
            <button
              className="text-button danger-text"
              disabled={ctx.captureBusy}
              onClick={() => setCancel(true)}
            >
              {tr("Cancel workout")}
            </button>
          </div>
        </div>
        {cancel && (
          <Dialog
            title={tr("Cancel this workout?")}
            onClose={() => setCancel(false)}
          >
            <p>
              {tr(
                "Are you sure? You\u2019ll lose all set logs, captures, and video recordings for this workout. Your plan, previous workouts, and previously saved 1RM tests will remain.",
              )}
            </p>
            <div className="action-row">
              <button
                className="button danger"
                onClick={() =>
                  void ctx.act(async () => {
                    await cancelWorkout(active.id);
                    setCancel(false);
                    return true;
                  })
                }
              >
                {tr("Discard workout & recordings")}
              </button>
              <button className="button small" onClick={() => setCancel(false)}>
                {tr("Keep training")}
              </button>
            </div>
          </Dialog>
        )}
        {finishing && (
          <Dialog
            title={tr("Finish workout?")}
            onClose={() => setFinishing(false)}
          >
            <p>
              {tr(
                "{{v0}} of {{v1}} sets completed. Remaining sets will be marked skipped. Your logs and recordings will be kept.",
                {
                  v0: active.sets.filter((s) => s.status === "completed")
                    .length,
                  v1: active.sets.length,
                },
              )}
            </p>
            <p className="muted">
              {tr(
                "Only sets you explicitly marked as 1RM attempts are added to your test history.",
              )}
            </p>
            <div className="action-row">
              <button
                className="button primary"
                onClick={() =>
                  void ctx.act(async () => {
                    const w = await finish(active.id);
                    setFinishing(false);
                    navigate(`/history/${w.id}`);
                    return w;
                  })
                }
              >
                {tr("Save & finish")}
              </button>
              <button
                className="text-button"
                onClick={() => setFinishing(false)}
              >
                {tr("Keep training")}
              </button>
            </div>
          </Dialog>
        )}
        {capture && (
          <CapturePanel
            workout={active}
            initialSet={capture.id}
            initialMode={capture.mode}
            onClose={() => setCapture(null)}
          />
        )}
      </>
    );
  return <TrainingHub onStart={start} />;
}
export function SetCard({
  workout,
  set: s,
  index,
  onCapture,
  readOnly = false,
  compact = false,
  showExercise = false,
  hidePrescriptionNote = false,
}: {
  workout: Workout;
  set: SetLog;
  index: number;
  onCapture?: () => void;
  readOnly?: boolean;
  compact?: boolean;
  showExercise?: boolean;
  hidePrescriptionNote?: boolean;
}) {
  const ctx = useWorkout(),
    [saving, setSaving] = useState(false),
    [edited, setEdited] = useState<string[]>([]);
  const [fields, setFields] = useState({
    weight:
      s.actualWeightKg === null
        ? ""
        : numberText(fromKg(s.actualWeightKg, workout.units), 3),
    reps: s.actualReps === null ? "" : String(s.actualReps),
    rpe: s.reportedRpe === null ? "" : String(s.reportedRpe),
  });
  useEffect(() => {
    if (s.activeCaptureId)
      setFields((f) => ({
        ...f,
        reps: s.actualReps === null ? "" : String(s.actualReps),
      }));
  }, [s.activeCaptureId]);
  const patch = () => ({
    actualWeightKg:
      fields.weight === "" ? null : toKg(Number(fields.weight), workout.units),
    actualReps: fields.reps === "" ? null : Number(fields.reps),
    reportedRpe: fields.rpe === "" ? null : Number(fields.rpe),
  });
  function changeField(key: keyof typeof fields, value: string) {
    setFields((f) => ({ ...f, [key]: value }));
    setEdited((v) => (v.includes(key) ? v : [...v, key]));
    const n = value === "" ? null : Number(value);
    const changed =
      key === "weight"
        ? { actualWeightKg: n === null ? null : toKg(n, workout.units) }
        : key === "reps"
          ? { actualReps: n }
          : { reportedRpe: n };
    if (
      s.status !== "completed" ||
      (n !== null &&
        Number.isFinite(n) &&
        (key !== "reps" || (Number.isInteger(n) && n >= 1)) &&
        (key !== "rpe" || (n >= 1 && n <= 10 && (n * 2) % 1 === 0)))
    )
      void ctx.act(() => patchSet(workout.id, s.id, changed));
  }
  async function tick() {
    setSaving(true);
    primeRestAudio();
    await ctx.act(async () => {
      if (s.status !== "completed") await patchSet(workout.id, s.id, patch());
      return completeSet(workout.id, s.id, s.status !== "completed");
    });
    setSaving(false);
  }
  const prescribed = (key: string) =>
    s.status === "pending" &&
    !edited.includes(key) &&
    (key === "weight"
      ? s.actualWeightKg === s.targetLoadKg
      : key === "reps"
        ? s.prescription.reps.kind === "fixed" &&
          s.actualReps === s.prescription.reps.count
        : false);
  const est = s.stats.estimatedRpe;
  const previous = previousSet(workout, s, ctx.workouts);
  return (
    <article
      className={`${compact ? "compact-set" : "card"} set-card ${s.status === "completed" ? "completed" : ""}`}
    >
      {(!compact || showExercise) && <h2>{exerciseLabel(s.exercise)}</h2>}
      {readOnly ? (
        <>
          <p className="eyebrow">
            {tr("SET {{v0}} \u00B7 {{v1}}{{v2}}", {
              v0: s.round + 1,
              v1: tr(s.prescription.kind.toUpperCase()),
              v2: s.status === "skipped" ? tr(" \u00B7 SKIPPED") : "",
            })}
          </p>
          <p>
            {tr("{{v0}} reps \u00D7 {{v1}} \u00B7 reported RPE {{v2}}{{v3}}", {
              v0: numberText(s.actualReps, 0),
              v1:
                s.prescription.load.kind === "bodyweight" &&
                s.actualWeightKg === null
                  ? tr("bodyweight")
                  : tr("{{v0}} {{v1}}", {
                      v0:
                        s.actualWeightKg === null
                          ? "—"
                          : numberText(fromKg(s.actualWeightKg, workout.units)),
                      v1: workout.units,
                    }),
              v2: numberText(s.reportedRpe),
              v3: s.status === "completed" ? " \u2713" : "",
            })}
          </p>
          {s.notes && <p>{s.notes}</p>}
        </>
      ) : (
        <>
          <div className="set-input-row">
            <span
              className="set-number"
              aria-label={tr("Set {{v0}}", { v0: s.round + 1 })}
            >
              {s.round + 1}
            </span>
            <span className="previous-set" aria-label={tr("Previous set")}>
              {previous
                ? tr("{{v0}} \u00D7 {{v1}}", {
                    v0:
                      previous.actualWeightKg === null
                        ? "BW"
                        : numberText(
                            fromKg(previous.actualWeightKg, workout.units),
                          ),
                    v1: previous.actualReps ?? "—",
                  })
                : "\u2014"}
            </span>
            <label>
              <span>
                {s.prescription.load.kind === "bodyweight"
                  ? tr("+{{v0}}", { v0: workout.units })
                  : workout.units}
              </span>
              <input
                aria-label={tr("Actual load ({{v0}})", { v0: workout.units })}
                className={prescribed("weight") ? "prescribed-value" : ""}
                inputMode="decimal"
                type="number"
                min="0"
                step="any"
                value={fields.weight}
                placeholder={
                  s.prescription.load.kind === "bodyweight"
                    ? tr("BW")
                    : s.targetLoadKg === null
                      ? "\u2014"
                      : numberText(fromKg(s.targetLoadKg, workout.units))
                }
                onChange={(e) => changeField("weight", e.target.value)}
                onBlur={() =>
                  void ctx.act(() => patchSet(workout.id, s.id, patch()))
                }
              />
            </label>
            <label>
              <span>{tr("reps")}</span>
              <input
                aria-label={tr("Actual reps")}
                className={prescribed("reps") ? "prescribed-value" : ""}
                inputMode="numeric"
                type="number"
                min="0"
                max="1000"
                value={fields.reps}
                placeholder={repTarget(s.prescription)}
                onChange={(e) => changeField("reps", e.target.value)}
                onBlur={() =>
                  void ctx.act(() => patchSet(workout.id, s.id, patch()))
                }
              />
            </label>

            <button
              className={`set-tick ${s.status === "completed" ? "checked" : ""}`}
              disabled={saving}
              aria-label={
                s.status === "completed"
                  ? tr("Undo completion of set {{v0}}", { v0: index + 1 })
                  : tr("Complete set {{v0}}", { v0: index + 1 })
              }
              aria-pressed={s.status === "completed"}
              onClick={() => void tick()}
            >
              {saving ? "\u2026" : "\u2713"}
            </button>
            <details className="set-options">
              <summary aria-label={tr("Set options")}>⋯</summary>
              <div className="set-option-panel">
                <label>
                  <span>{tr("RPE")}</span>
                  <input
                    aria-label={tr("Your RPE")}
                    inputMode="decimal"
                    type="number"
                    min="1"
                    max="10"
                    step="0.5"
                    value={fields.rpe}
                    placeholder={
                      s.prescription.rpe ? rpeTarget(s.prescription) : "\u2014"
                    }
                    onChange={(e) => changeField("rpe", e.target.value)}
                    onBlur={() =>
                      void ctx.act(() => patchSet(workout.id, s.id, patch()))
                    }
                  />
                </label>
                <button
                  className="text-button capture-button"
                  onClick={onCapture}
                >
                  {s.exercise.velocityLift
                    ? tr("\u25CE Measure velocity / record video")
                    : tr("\u25CE Record video")}
                </button>
                <label>
                  {tr("Set notes") + " "}
                  <textarea
                    defaultValue={s.notes}
                    onChange={(e) =>
                      void ctx.act(() =>
                        patchSet(workout.id, s.id, { notes: e.target.value }),
                      )
                    }
                  />
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={s.confirmOneRm}
                    onChange={(e) =>
                      void ctx.act(() =>
                        patchSet(workout.id, s.id, {
                          confirmOneRm: e.target.checked,
                        }),
                      )
                    }
                  />{" "}
                  {tr(
                    "Explicitly record this as a tested 1RM attempt on Finish",
                  ) + " "}
                </label>
                {s.confirmOneRm && (
                  <label>
                    {tr("Attempt result") + " "}
                    <select
                      value={s.testSuccessful ? "success" : "failed"}
                      onChange={(e) =>
                        void ctx.act(() =>
                          patchSet(workout.id, s.id, {
                            testSuccessful: e.target.value === "success",
                          }),
                        )
                      }
                    >
                      <option value="success">{tr("Successful single")}</option>
                      <option value="failed">{tr("Failed attempt")}</option>
                    </select>
                  </label>
                )}
              </div>
            </details>
          </div>
          {s.prescription.notes && !hidePrescriptionNote && (
            <p className="prescription-note">{s.prescription.notes}</p>
          )}
        </>
      )}
      {(s.stats.meanVelocity !== null || est) && (
        <p className="set-metrics">
          {s.stats.meanVelocity !== null && (
            <span>
              {tr("{{v0}} m/s", { v0: numberText(s.stats.meanVelocity, 2) })}
            </span>
          )}
          {est && (
            <span
              title={tr("Low confidence velocity-loss heuristic")}
              aria-label={tr("Estimated RPE {{v0}}, low confidence", {
                v0: est.value,
              })}
            >
              {tr("~{{v0}}{{v1}} RPE", {
                v0: est.upperBound ? "\u2264" : "",
                v1: est.value,
              })}
            </span>
          )}
        </p>
      )}
      {s.captureIds.length > 0 && <SetCaptures workout={workout} set={s} />}
    </article>
  );
}
function WorkoutClock({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  return (
    <time className="workout-clock" aria-label={tr("Workout duration")}>
      {tr("\u25F7 {{v0}}:{{v1}}", {
        v0: Math.floor(seconds / 60),
        v1: String(seconds % 60).padStart(2, "0"),
      })}
    </time>
  );
}
