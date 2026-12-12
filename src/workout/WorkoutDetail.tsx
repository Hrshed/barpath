import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useWorkout } from "./context";
import { fromKg, numberText, workoutTotals } from "./logic";
import { getCapture, selectCapture } from "./repository";
import type { SetLog, Workout } from "./types";
import type { Session } from "../types";
import { RecordingPlayer } from "../components/RecordingPlayer";
import { VelocityChart } from "../components/VelocityChart";
import { SetCard } from "./Today";
import { download } from "../storage";

export function History() {
  const { workouts } = useWorkout(),
    finished = workouts.filter((w) => w.status === "finished");
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">EVERY SET ADDS UP</p>
          <h1>History</h1>
          <p>Your finished workouts and saved captures.</p>
        </div>
        <Link className="button small" to="/measure">
          Earlier velocity sessions ↗
        </Link>
      </div>
      {!finished.length && (
        <div className="empty-state">
          <h2>Your training story starts here.</h2>
          <p>Finish a workout to save it in your history.</p>
        </div>
      )}
      <div className="card-grid">
        {finished.map((w) => {
          const totals = workoutTotals(w);
          return (
            <Link
              className="card history-card"
              key={w.id}
              to={`/history/${w.id}`}
            >
              <p className="eyebrow">
                {new Date(w.startedAt).toLocaleDateString()}
              </p>
              <h2>{w.name} ↗</h2>
              <p>
                {totals.sets} work sets · {totals.reps} reps ·{" "}
                {numberText(fromKg(totals.volume, w.units), 0)} {w.units} volume
              </p>
              <p className="muted">
                {w.sets.filter((s) => s.status === "skipped").length} skipped ·{" "}
                {duration(w)} min
              </p>
            </Link>
          );
        })}
      </div>
    </>
  );
}
export const duration = (w: Workout) =>
  w.finishedAt
    ? Math.max(
        0,
        Math.round(
          (Date.parse(w.finishedAt) - Date.parse(w.startedAt)) / 60000,
        ),
      )
    : 0;
export function WorkoutDetail() {
  const { id } = useParams(),
    ctx = useWorkout(),
    w = ctx.workouts.find((w) => w.id === id);
  if (!w)
    return (
      <div className="empty-state">
        <h1>Workout not found</h1>
        <Link to="/history">Back to history</Link>
      </div>
    );
  async function exportJson() {
    const captures = (
      await Promise.all(w!.sets.flatMap((s) => s.captureIds).map(getCapture))
    ).filter(Boolean);
    download(
      `barpath-${w!.scheduledDate}.json`,
      JSON.stringify(
        {
          schemaVersion: 1,
          workout: w,
          captures,
          recordings: ctx.recordings.filter((r) => r.workoutId === id),
        },
        null,
        2,
      ),
      "application/json",
    );
  }
  return (
    <>
      <Link className="inline-link" to="/history">
        ← History
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {new Date(w.startedAt).toLocaleString()} · {w.status.toUpperCase()}
          </p>
          <h1>{w.name}</h1>
          <p>
            {duration(w)} min · Week {w.week}, day {w.day}
          </p>
        </div>
        <div className="action-row">
          <button
            className="button small"
            onClick={() => void ctx.act(exportJson)}
          >
            Export metrics JSON
          </button>
          <button className="text-button" onClick={() => exportCsv(w)}>
            Export CSV
          </button>
        </div>
      </div>
      <p className="muted">
        Videos can be replayed and downloaded with each set below. Metrics
        exports contain video metadata; download video files separately.
      </p>
      {w.notes && <p className="card preserve-lines">{w.notes}</p>}
      {w.sets.map((s, i) => (
        <SetCard key={s.id} workout={w} set={s} index={i} readOnly />
      ))}
    </>
  );
}
export function SetCaptures({
  workout,
  set: s,
}: {
  workout: Workout;
  set: SetLog;
}) {
  const [open, setOpen] = useState(false),
    [captures, setCaptures] = useState<Session[]>([]),
    ctx = useWorkout();
  useEffect(() => {
    if (!open) return;
    let disposed = false;
    void Promise.all(s.captureIds.map(getCapture))
      .then((rows) => {
        if (!disposed) setCaptures(rows.filter((x): x is Session => !!x));
      })
      .catch((e) => ctx.setError(String(e)));
    return () => {
      disposed = true;
    };
  }, [open, s.captureIds.join(",")]);
  return (
    <details
      className="takes"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        {s.captureIds.length} saved{" "}
        {s.captureIds.length === 1 ? "take" : "takes"} · videos & velocity
      </summary>
      {captures.map((c, i) => (
        <section className="take" key={c.id}>
          <div className="row-between">
            <h3>
              Take {i + 1} {s.activeCaptureId === c.id ? "· selected" : ""}
            </h3>
            {s.activeCaptureId !== c.id && (
              <button
                className="text-button"
                onClick={() =>
                  void ctx.act(() => selectCapture(workout.id, s.id, c.id))
                }
              >
                Use for metrics
              </button>
            )}
          </div>
          <p className="muted">
            {new Date(c.createdAt).toLocaleTimeString()} · {c.reps.length}{" "}
            detected reps {c.interrupted ? `· ${c.interrupted}` : ""}
          </p>
          {c.samples.length > 0 && (
            <VelocityChart samples={c.samples} compact />
          )}
          {ctx.recordings
            .filter((r) => r.captureId === c.id)
            .map((r) => (
              <RecordingPlayer key={r.id} recording={r} />
            ))}
          {!ctx.recordings.some((r) => r.captureId === c.id) && (
            <p className="muted">Metrics only · no saved video</p>
          )}
        </section>
      ))}
    </details>
  );
}
function exportCsv(w: Workout) {
  const quote = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = [
    [
      "date",
      "exercise",
      "status",
      "type",
      "load_" + w.units,
      "reps",
      "reported_rpe",
      "estimated_rpe",
      "rpe_method",
      "rpe_confidence",
      "mean_mps",
      "peak_mps",
      "velocity_loss",
      "e1rm_" + w.units,
      "volume_" + w.units,
      "notes",
    ],
    ...w.sets.map((s) => [
      w.scheduledDate,
      s.exercise.name,
      s.status,
      s.prescription.kind,
      s.actualWeightKg === null ? null : fromKg(s.actualWeightKg, w.units),
      s.actualReps,
      s.reportedRpe,
      s.stats.estimatedRpe?.value,
      s.stats.estimatedRpe?.method,
      s.stats.estimatedRpe?.confidence,
      s.stats.meanVelocity,
      s.stats.peakVelocity,
      s.stats.velocityLoss,
      s.stats.e1rmKg === null ? null : fromKg(s.stats.e1rmKg, w.units),
      s.stats.volumeKg === null ? null : fromKg(s.stats.volumeKg, w.units),
      s.notes,
    ]),
  ];
  download(
    `barpath-${w.scheduledDate}.csv`,
    rows.map((row) => row.map(quote).join(",")).join("\r\n"),
  );
}
