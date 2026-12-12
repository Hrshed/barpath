import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useWorkout } from "./context";
import {
  addDays,
  createWorkout,
  dateKey,
  fromKg,
  numberText,
  repTarget,
  rpeTarget,
  schedule,
  toKg,
  workoutTotals,
} from "./logic";
import {
  beginWorkout,
  cancelWorkout,
  completeSet,
  finish,
  mutateWorkout,
  patchSet,
  putSettings,
  rescheduleDay,
} from "./repository";
import type { ScheduleDay, SetLog, Workout } from "./types";
import { Dialog } from "../components/Dialog";
import { RestTimer, primeRestAudio } from "../components/RestTimer";
import { CapturePanel } from "./CapturePanel";
import { SetCaptures } from "./WorkoutDetail";

export function Today() {
  const ctx = useWorkout(),
    navigate = useNavigate(),
    [cancel, setCancel] = useState(false),
    [finishing, setFinishing] = useState(false),
    [capture, setCapture] = useState<string | null>(null),
    [move, setMove] = useState<ScheduleDay | null>(null),
    [moveDate, setMoveDate] = useState(dateKey()),
    [selectedDate, setSelectedDate] = useState(dateKey());
  const active = ctx.workouts.find((w) => w.status === "active"),
    program = ctx.programs.find((p) => p.active),
    calendar = program ? schedule(program) : [],
    today = dateKey(),
    totals = active ? workoutTotals(active) : null;
  async function start(d: ScheduleDay) {
    const day = d.program.document.weeks
      .find((w) => w.week === d.week)!
      .days.find((x) => x.day === d.day);
    if (!day) return;
    await ctx.act(() =>
      beginWorkout(
        createWorkout(
          d.program,
          d.week,
          day,
          ctx.attempts,
          ctx.settings,
          d.date,
        ),
      ),
    );
  }
  if (active)
    return (
      <>
        <div className="page-heading">
          <div>
            <p className="eyebrow">WORKOUT IN PROGRESS · SAVED ON THIS PHONE</p>
            <h1>{active.name}</h1>
            <p>
              Week {active.week} · Day {active.day} · {active.scheduledDate}
            </p>
          </div>
          <span className="status-pill">
            {totals!.sets} completed work sets
          </span>
        </div>
        <RestTimer
          workout={active}
          sound={ctx.settings.restSound}
          onChange={(deadline) =>
            void ctx.act(() =>
              mutateWorkout(active.id, (w) => ({
                ...w,
                restDeadline: deadline,
              })),
            )
          }
          onToggleSound={() =>
            void ctx.act(() =>
              putSettings({
                ...ctx.settings,
                restSound: !ctx.settings.restSound,
              }),
            )
          }
        />
        {active.notes && <p className="card preserve-lines">{active.notes}</p>}
        <div className="set-list">
          {active.sets.map((s, i) => (
            <SetCard
              key={s.id}
              workout={active}
              set={s}
              index={i}
              onCapture={() => setCapture(s.id)}
            />
          ))}
        </div>
        <label className="card">
          Workout notes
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
        <div className="workout-actions">
          <p>
            {totals!.reps} reps ·{" "}
            {numberText(fromKg(totals!.volume, active.units), 0)} {active.units}{" "}
            volume
          </p>
          <div className="action-row">
            <button
              className="button primary"
              disabled={ctx.captureBusy}
              onClick={() => setFinishing(true)}
            >
              Finish workout
            </button>
            <button
              className="text-button danger-text"
              disabled={ctx.captureBusy}
              onClick={() => setCancel(true)}
            >
              Cancel workout
            </button>
          </div>
        </div>
        {cancel && (
          <Dialog title="Cancel this workout?" onClose={() => setCancel(false)}>
            <p>
              Are you sure? You’ll lose all set logs, captures, and video
              recordings for this workout. Your plan, previous workouts, and
              previously saved 1RM tests will remain.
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
                Discard workout & recordings
              </button>
              <button className="button small" onClick={() => setCancel(false)}>
                Keep training
              </button>
            </div>
          </Dialog>
        )}
        {finishing && (
          <Dialog title="Finish workout?" onClose={() => setFinishing(false)}>
            <p>
              {active.sets.filter((s) => s.status === "completed").length} of{" "}
              {active.sets.length} sets completed. Remaining sets will be marked
              skipped. Your logs and recordings will be kept.
            </p>
            <p className="muted">
              Only sets you explicitly marked as 1RM attempts are added to your
              test history.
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
                Save & finish
              </button>
              <button
                className="text-button"
                onClick={() => setFinishing(false)}
              >
                Keep training
              </button>
            </div>
          </Dialog>
        )}
        {capture && (
          <CapturePanel
            workout={active}
            initialSet={capture}
            onClose={() => setCapture(null)}
          />
        )}
      </>
    );
  const shown = calendar.filter((d) => d.date === selectedDate),
    missed = calendar.filter(
      (d) =>
        !d.rest &&
        d.date < today &&
        !ctx.workouts.some(
          (w) =>
            w.programId === d.program.id &&
            w.week === d.week &&
            w.day === d.day &&
            w.scheduledDate === d.date &&
            w.status === "finished",
        ),
    );
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {new Date()
              .toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })
              .toUpperCase()}
          </p>
          <h1>Today’s training</h1>
          <p>
            {program
              ? program.document.name
              : "A little structure. A lot of progress."}
          </p>
        </div>
        <Link className="button small" to="/measure">
          Velocity tool ↗
        </Link>
      </div>
      {!program ? (
        <div className="empty-state">
          <h2>Give your training a home.</h2>
          <p>
            Create a program, then activate it to put your sessions on the
            calendar.
          </p>
          <Link className="button primary" to="/plans">
            Build your plan →
          </Link>
        </div>
      ) : (
        <>
          <div className="calendar-controls">
            <button
              className="text-button"
              aria-label="Previous day"
              onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            >
              ←
            </button>
            <label>
              Training date
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
            </label>
            <button
              className="text-button"
              aria-label="Next day"
              onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            >
              →
            </button>
            <button
              className="text-button"
              onClick={() => setSelectedDate(today)}
            >
              Today
            </button>
          </div>
          {!shown.length && (
            <div className="card">
              <h2>No training scheduled</h2>
              <p>Choose another date or update your program.</p>
            </div>
          )}
          {shown.map((d) => {
            const done = ctx.workouts.find(
              (w) =>
                w.status === "finished" &&
                w.programId === d.program.id &&
                w.week === d.week &&
                w.day === d.day &&
                w.scheduledDate === d.date,
            );
            return (
              <article
                className="card scheduled-workout"
                key={`${d.week}:${d.day}`}
              >
                <p className="eyebrow">
                  WEEK {d.week} · DAY {d.day}
                </p>
                <h2>{d.name}</h2>
                {d.rest ? (
                  <p>Time to recover.</p>
                ) : (
                  <>
                    <p>
                      {d.program.document.weeks
                        .find((w) => w.week === d.week)!
                        .days.find((x) => x.day === d.day)!
                        .blocks.map((b) =>
                          b.exercises
                            .map(
                              (e) =>
                                d.program.document.exercises.find(
                                  (x) => x.id === e.exerciseId,
                                )!.name,
                            )
                            .join(" + "),
                        )
                        .join(" · ")}
                    </p>
                    <div className="action-row">
                      {done ? (
                        <Link
                          className="button small"
                          to={`/history/${done.id}`}
                        >
                          View completed workout ✓
                        </Link>
                      ) : (
                        <button
                          className="button primary"
                          onClick={() => void start(d)}
                        >
                          Start workout →
                        </button>
                      )}
                      <button
                        className="text-button"
                        onClick={() => {
                          setMove(d);
                          setMoveDate(d.date);
                        }}
                      >
                        Reschedule
                      </button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
          {missed.length > 0 && (
            <details className="card">
              <summary>Earlier unfinished workouts ({missed.length})</summary>
              {missed.map((d) => (
                <div className="schedule-row" key={`${d.week}:${d.day}`}>
                  <div>
                    <strong>{d.name}</strong>
                    <p className="muted">
                      {d.date} · W{d.week} D{d.day}
                    </p>
                  </div>
                  <div className="action-row">
                    <button
                      className="button small"
                      onClick={() => void start(d)}
                    >
                      Start
                    </button>
                    <button
                      className="text-button"
                      onClick={() => {
                        setMove(d);
                        setMoveDate(today);
                      }}
                    >
                      Move
                    </button>
                  </div>
                </div>
              ))}
            </details>
          )}
          <details className="card">
            <summary>Full program calendar</summary>
            {calendar.map((d) => (
              <button
                className="calendar-day"
                key={`${d.week}:${d.day}`}
                onClick={() => setSelectedDate(d.date)}
              >
                <span>
                  {d.date} · W{d.week} D{d.day}
                </span>
                <strong>{d.name}</strong>
              </button>
            ))}
          </details>
        </>
      )}
      {move && (
        <Dialog title="Reschedule workout" onClose={() => setMove(null)}>
          <p>
            {move.name} · Week {move.week}, day {move.day}
          </p>
          <label>
            New date
            <input
              type="date"
              value={moveDate}
              onChange={(e) => setMoveDate(e.target.value)}
            />
          </label>
          <button
            className="button primary"
            onClick={() =>
              void ctx.act(async () => {
                await rescheduleDay(
                  move.program.id,
                  move.week,
                  move.day,
                  moveDate,
                );
                setSelectedDate(moveDate);
                setMove(null);
                return true;
              })
            }
          >
            Move workout
          </button>
        </Dialog>
      )}
    </>
  );
}
export function SetCard({
  workout,
  set: s,
  index,
  onCapture,
  readOnly = false,
}: {
  workout: Workout;
  set: SetLog;
  index: number;
  onCapture?: () => void;
  readOnly?: boolean;
}) {
  const ctx = useWorkout(),
    [saving, setSaving] = useState(false),
    [fields, setFields] = useState({
      weight:
        s.actualWeightKg === null
          ? ""
          : numberText(fromKg(s.actualWeightKg, workout.units), 3),
      reps: s.actualReps === null ? "" : String(s.actualReps),
      rpe: s.reportedRpe === null ? "" : String(s.reportedRpe),
    });
  // Refresh local fields after a capture fills reps, without resetting an in-progress edit.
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
    setFields({ ...fields, [key]: value });
    const numeric = value === "" ? null : Number(value);
    const changed =
      key === "weight"
        ? {
            actualWeightKg:
              numeric === null ? null : toKg(numeric, workout.units),
          }
        : key === "reps"
          ? { actualReps: numeric }
          : { reportedRpe: numeric };
    // Save pending edits immediately, including blanks. Completed sets keep their last valid value while editing.
    if (
      s.status !== "completed" ||
      (numeric !== null &&
        Number.isFinite(numeric) &&
        (key !== "reps" || (Number.isInteger(numeric) && numeric >= 1)) &&
        (key !== "rpe" ||
          (numeric >= 1 && numeric <= 10 && (numeric * 2) % 1 === 0)))
    )
      void ctx.act(() => patchSet(workout.id, s.id, changed));
  }
  async function saveFields() {
    await ctx.act(() => patchSet(workout.id, s.id, patch()));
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
  const estimated = s.stats.estimatedRpe;
  return (
    <article
      className={`card set-card ${s.status === "completed" ? "completed" : ""}`}
    >
      <div className="row-between">
        <div>
          <p className="eyebrow">
            {s.superset
              ? `SUPERSET ${s.block + 1} · ROUND ${s.round + 1}`
              : `SET ${s.round + 1}`}{" "}
            · {s.prescription.kind.toUpperCase()}
            {s.status === "skipped" ? " · SKIPPED" : ""}
          </p>
          <h2>{s.exercise.name}</h2>
        </div>
        {!readOnly && (
          <button
            className={`set-tick ${s.status === "completed" ? "checked" : ""}`}
            disabled={saving}
            aria-label={
              s.status === "completed"
                ? `Undo completion of set ${index + 1}`
                : `Complete set ${index + 1}`
            }
            aria-pressed={s.status === "completed"}
            onClick={() => void tick()}
          >
            {saving ? "…" : "✓"}
          </button>
        )}
      </div>
      <p className="target-line">
        Target: {repTarget(s.prescription)} reps ·{" "}
        {s.prescription.load.kind === "bodyweight"
          ? "bodyweight"
          : s.targetLoadKg !== null
            ? `${numberText(fromKg(s.targetLoadKg, workout.units))} ${workout.units}`
            : s.prescription.load.kind === "percent1rm"
              ? "needs tested 1RM — enter load"
              : "enter load"}{" "}
        · RPE {rpeTarget(s.prescription)} · {s.restSeconds}s{" "}
        {s.superset ? "round " : ""}rest
      </p>
      {s.prescription.load.kind === "percent1rm" && (
        <p className="muted small-copy">
          {s.prescription.load.percent}% of{" "}
          {s.oneRmId
            ? "tested 1RM at workout start. Target is fixed for this workout."
            : "tested 1RM. No eligible test found."}
        </p>
      )}
      {s.prescription.notes && (
        <p className="preserve-lines">{s.prescription.notes}</p>
      )}
      {readOnly ? (
        <p>
          {numberText(s.actualReps, 0)} reps ×{" "}
          {s.prescription.load.kind === "bodyweight"
            ? "bodyweight"
            : `${s.actualWeightKg === null ? "—" : numberText(fromKg(s.actualWeightKg, workout.units))} ${workout.units}`}{" "}
          · reported RPE {numberText(s.reportedRpe)}
          {s.status === "completed" ? " ✓" : ""}
        </p>
      ) : (
        <>
          <div className="actual-fields">
            <label>
              Actual load ({workout.units})
              <input
                inputMode="decimal"
                type="number"
                min="0"
                step="any"
                value={fields.weight}
                placeholder={
                  s.prescription.load.kind === "bodyweight"
                    ? "Optional added load"
                    : "Total weight"
                }
                onChange={(e) => changeField("weight", e.target.value)}
                onBlur={() => void saveFields()}
              />
            </label>
            <label>
              Actual reps
              <input
                inputMode="numeric"
                type="number"
                min="0"
                max="1000"
                value={fields.reps}
                onChange={(e) => changeField("reps", e.target.value)}
                onBlur={() => void saveFields()}
              />
            </label>
            <label>
              Your RPE
              <input
                inputMode="decimal"
                type="number"
                min="1"
                max="10"
                step="0.5"
                value={fields.rpe}
                placeholder="Optional"
                onChange={(e) => changeField("rpe", e.target.value)}
                onBlur={() => void saveFields()}
              />
            </label>
          </div>
          <details className="set-options">
            <summary>Notes & 1RM attempt</summary>
            <label>
              Set notes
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
              Explicitly record this as a tested 1RM attempt on Finish
            </label>
            {s.confirmOneRm && (
              <>
                <label>
                  Attempt result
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
                    <option value="success">Successful single</option>
                    <option value="failed">Failed attempt</option>
                  </select>
                </label>
                <p className="muted">
                  Successful tests need exactly 1 rep. Failed attempts never set
                  percentage targets. This is separate from calculated e1RM.
                </p>
              </>
            )}
          </details>
          <button className="text-button capture-button" onClick={onCapture}>
            {s.exercise.velocityLift
              ? "◎ Measure velocity / record video"
              : "◎ Record video"}
          </button>
        </>
      )}
      {(s.stats.meanVelocity !== null || estimated) && (
        <p className="set-metrics">
          Mean {numberText(s.stats.meanVelocity, 2)} m/s · Peak{" "}
          {numberText(s.stats.peakVelocity, 2)} m/s · Loss{" "}
          {numberText(
            s.stats.velocityLoss === null ? null : s.stats.velocityLoss * 100,
          )}
          %
          {estimated && (
            <>
              {" "}
              · Est. RPE {estimated.upperBound ? "≤" : ""}
              {estimated.value} <span className="muted">(low confidence)</span>
            </>
          )}
        </p>
      )}
      {estimated && (
        <p className="muted small-copy">
          Velocity-loss heuristic v1. Not validated as an RPE measurement. Your
          reported RPE is stored separately.
        </p>
      )}
      {s.captureIds.length > 0 && <SetCaptures workout={workout} set={s} />}
      {readOnly && s.notes && <p className="preserve-lines">{s.notes}</p>}
    </article>
  );
}
