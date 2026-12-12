import { locale, tr } from "../i18n/index";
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
          <p className="eyebrow">{tr("EVERY SET ADDS UP")}</p>
          <h1>{tr("History")}</h1>
          <p>{tr("Your finished workouts and saved captures.")}</p>
        </div>
        <Link className="button small" to="/measure">
          {tr("Earlier velocity sessions \u2197")}
        </Link>
      </div>
      {!finished.length && (
        <div className="empty-state">
          <h2>{tr("Your training story starts here.")}</h2>
          <p>{tr("Finish a workout to save it in your history.")}</p>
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
                {new Date(w.startedAt).toLocaleDateString(locale())}
              </p>
              <h2>{tr("{{v0}} \u2197", { v0: w.name })}</h2>
              <p>
                {tr(
                  "{{v0}} work sets \u00B7 {{v1}} reps \u00B7 {{v2}} {{v3}} volume",
                  {
                    v0: totals.sets,
                    v1: totals.reps,
                    v2: numberText(fromKg(totals.volume, w.units), 0),
                    v3: w.units,
                  },
                )}
              </p>
              <p className="muted">
                {tr("{{v0}} skipped \u00B7 {{v1}} min", {
                  v0: w.sets.filter((s) => s.status === "skipped").length,
                  v1: duration(w),
                })}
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
        <h1>{tr("Workout not found")}</h1>
        <Link to="/history">{tr("Back to history")}</Link>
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
        {tr("\u2190 History")}
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {tr("{{v0}} \u00B7 {{v1}}", {
              v0: new Date(w.startedAt).toLocaleString(locale()),
              v1: tr(w.status.toUpperCase()),
            })}
          </p>
          <h1>{w.name}</h1>
          <p>
            {tr("{{v0}} min \u00B7 Week {{v1}}, day {{v2}}", {
              v0: duration(w),
              v1: w.week,
              v2: w.day,
            })}
          </p>
        </div>
        <div className="action-row">
          <button
            className="button small"
            onClick={() => void ctx.act(exportJson)}
          >
            {tr("Export metrics JSON")}
          </button>
          <button className="text-button" onClick={() => exportCsv(w)}>
            {tr("Export CSV")}
          </button>
        </div>
      </div>
      <p className="muted">
        {tr(
          "Videos can be replayed and downloaded with each set below. Metrics exports contain video metadata; download video files separately.",
        )}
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
        {tr("{{v0}} saved {{v1}} \u00B7 videos & velocity", {
          v0: s.captureIds.length,
          v1: s.captureIds.length === 1 ? tr("take") : tr("takes"),
        })}
      </summary>
      {captures.map((c, i) => (
        <section className="take" key={c.id}>
          <div className="row-between">
            <h3>
              {tr("Take {{v0}} {{v1}}", {
                v0: i + 1,
                v1: s.activeCaptureId === c.id ? tr("\u00B7 selected") : "",
              })}
            </h3>
            {s.activeCaptureId !== c.id && (
              <button
                className="text-button"
                onClick={() =>
                  void ctx.act(() => selectCapture(workout.id, s.id, c.id))
                }
              >
                {tr("Use for metrics")}
              </button>
            )}
          </div>
          <p className="muted">
            {tr("{{v0}} \u00B7 {{v1}} detected reps {{v2}}", {
              v0: new Date(c.createdAt).toLocaleTimeString(locale()),
              v1: c.reps.length,
              v2: c.interrupted
                ? tr("\u00B7 {{v0}}", { v0: c.interrupted })
                : "",
            })}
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
            <p className="muted">{tr("Metrics only \u00B7 no saved video")}</p>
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
