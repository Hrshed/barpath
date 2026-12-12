import { useEffect, useRef, useState } from "react";
import { Chart, CategoryScale, Legend } from "chart.js";
import { useWorkout } from "./context";
import { addDays, dateKey, fromKg, latestOneRm, numberText } from "./logic";
import { duration } from "./WorkoutDetail";
import { deleteOneRm, putOneRm } from "./repository";
import { ExercisePicker } from "./ExercisePicker";
import { bigFour, standardsUrl } from "./catalog";
import { Dialog } from "../components/Dialog";
Chart.register(CategoryScale, Legend);
type Metric =
  | "volume"
  | "weight"
  | "reps"
  | "sets"
  | "rpe"
  | "e1rm"
  | "velocity"
  | "loss"
  | "duration";
const metricNames: Record<Metric, string> = {
  volume: "Volume",
  weight: "Heaviest load",
  reps: "Reps",
  sets: "Completed sets",
  rpe: "RPE",
  e1rm: "Estimated & tested 1RM",
  velocity: "Bar velocity",
  loss: "Velocity loss",
  duration: "Workout duration",
};
export function Progress() {
  const ctx = useWorkout(),
    [exercise, setExercise] = useState("all"),
    [metric, setMetric] = useState<Metric>("volume"),
    [range, setRange] = useState("90"),
    [warmups, setWarmups] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    unit = ctx.settings.units;
  const since =
    range === "all" ? "0000-00-00" : addDays(dateKey(), -Number(range));
  const rows = ctx.workouts
    .filter(
      (w) => w.status === "finished" && dateKey(new Date(w.startedAt)) >= since,
    )
    .slice()
    .reverse()
    .map((w) => ({
      w,
      sets: w.sets.filter(
        (s) =>
          s.status === "completed" &&
          (warmups || s.prescription.kind !== "warmup") &&
          (exercise === "all" || s.exercise.id === exercise),
      ),
    }))
    .filter((r) => metric === "duration" || r.sets.length);
  const average = (arr: (number | null)[]) => {
    const values = arr.filter((x): x is number => x !== null);
    return values.length
      ? values.reduce((s, v) => s + v, 0) / values.length
      : null;
  };
  const maximum = (arr: (number | null)[]) => {
    const values = arr.filter((x): x is number => x !== null);
    return values.length ? Math.max(...values) : null;
  };
  const points = rows.map(({ w, sets }) => {
    let primary: number | null = null,
      secondary: number | null = null;
    if (metric === "volume")
      primary = fromKg(
        sets.reduce((n, s) => n + (s.stats.volumeKg ?? 0), 0),
        unit,
      );
    if (metric === "weight") {
      const value = maximum(sets.map((s) => s.actualWeightKg));
      primary = value === null ? null : fromKg(value, unit);
    }
    if (metric === "reps")
      primary = sets.reduce((n, s) => n + (s.actualReps ?? 0), 0);
    if (metric === "sets") primary = sets.length;
    if (metric === "rpe") {
      primary = average(sets.map((s) => s.reportedRpe));
      secondary = average(sets.map((s) => s.stats.estimatedRpe?.value ?? null));
    }
    if (metric === "e1rm") {
      const value = maximum(sets.map((s) => s.stats.e1rmKg));
      primary = value === null ? null : fromKg(value, unit);
    }
    if (metric === "velocity") {
      primary = average(sets.map((s) => s.stats.meanVelocity));
      secondary = maximum(sets.map((s) => s.stats.peakVelocity));
    }
    if (metric === "loss") {
      const value = average(sets.map((s) => s.stats.velocityLoss));
      primary = value === null ? null : value * 100;
    }
    if (metric === "duration") primary = duration(w);
    return {
      date: dateKey(new Date(w.startedAt)),
      label: w.name,
      primary,
      secondary,
    };
  });
  const tested =
    metric === "e1rm"
      ? ctx.attempts
          .filter(
            (a) =>
              a.successful &&
              a.performedDate >= since &&
              (exercise === "all" || a.exerciseId === exercise),
          )
          .map((a) => ({
            date: a.performedDate,
            label:
              ctx.exercises.find((e) => e.id === a.exerciseId)?.name ??
              a.exerciseId,
            primary: null as number | null,
            secondary: fromKg(a.weightKg, unit),
          }))
      : [];
  const combined = [...points, ...tested].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const hasData = combined.some(
    (p) => p.primary !== null || p.secondary !== null,
  );
  const suffix = ["volume", "weight", "e1rm"].includes(metric)
    ? unit
    : metric === "velocity"
      ? "m/s"
      : metric === "loss"
        ? "%"
        : metric === "duration"
          ? "minutes"
          : "";
  useEffect(() => {
    if (!canvas.current || !hasData) return;
    const chart = new Chart(canvas.current, {
      type: "line",
      data: {
        labels: combined.map((p) => p.date),
        datasets: [
          {
            label:
              metric === "rpe"
                ? "Reported RPE"
                : metric === "velocity"
                  ? "Mean concentric"
                  : metric === "e1rm"
                    ? "Calculated e1RM"
                    : metricNames[metric],
            data: combined.map((p) => p.primary),
            borderColor: "#567439",
            backgroundColor: "#567439",
            pointRadius: 4,
            borderWidth: 2,
            spanGaps: true,
          },
          ...(["rpe", "velocity", "e1rm"].includes(metric)
            ? [
                {
                  label:
                    metric === "rpe"
                      ? "Estimated RPE · low confidence"
                      : metric === "velocity"
                        ? "Peak velocity"
                        : "Successful tested 1RM",
                  data: combined.map((p) => p.secondary),
                  borderColor: "#b58b46",
                  backgroundColor: "#b58b46",
                  borderDash: [4, 4],
                  pointRadius: 5,
                  showLine: metric !== "e1rm",
                  spanGaps: true,
                },
              ]
            : []),
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: {
            display: ["rpe", "velocity", "e1rm"].includes(metric),
            position: "bottom",
          },
          tooltip: {
            callbacks: {
              title: (items) => {
                const p = combined[items[0]?.dataIndex ?? 0];
                return `${p.date} · ${p.label}`;
              },
              label: (item) =>
                `${item.dataset.label}: ${numberText(item.parsed.y, 2)} ${suffix}`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { maxTicksLimit: 6 } },
          y: { beginAtZero: true, title: { display: !!suffix, text: suffix } },
        },
      },
    });
    return () => chart.destroy();
  }, [JSON.stringify(combined), metric, suffix, hasData]);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">THE LONG VIEW</p>
          <h1>Progress</h1>
          <p>Finished workouts. Measured over time.</p>
        </div>
      </div>
      <section className="card">
        <div className="form-grid">
          <label>
            Exercise
            <select
              value={exercise}
              onChange={(e) => setExercise(e.target.value)}
            >
              <option value="all">All exercises</option>
              {ctx.exercises
                .filter(
                  (e) =>
                    bigFour.includes(e.id) ||
                    ctx.workouts.some((w) =>
                      w.sets.some((s) => s.exercise.id === e.id),
                    ) ||
                    ctx.attempts.some((a) => a.exerciseId === e.id),
                )
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Metric
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as Metric)}
            >
              {Object.entries(metricNames).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Period
            <select value={range} onChange={(e) => setRange(e.target.value)}>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="all">All time</option>
            </select>
          </label>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={warmups}
            onChange={(e) => setWarmups(e.target.checked)}
          />{" "}
          Include warm-up sets
        </label>
        {hasData ? (
          <>
            <div className="progress-chart">
              <canvas
                ref={canvas}
                role="img"
                aria-label={`${metricNames[metric]} over time`}
              />
            </div>
            <details>
              <summary>View graph data</summary>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Workout / test</th>
                      <th>
                        {metricNames[metric]} {suffix}
                      </th>
                      <th>Secondary series</th>
                    </tr>
                  </thead>
                  <tbody>
                    {combined.map((p, i) => (
                      <tr key={i}>
                        <td>{p.date}</td>
                        <td>{p.label}</td>
                        <td>{numberText(p.primary, 2)}</td>
                        <td>{numberText(p.secondary, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        ) : (
          <div className="empty-state">
            <h2>No data for this view yet.</h2>
            <p>Complete sets and finish a workout to see your progress.</p>
          </div>
        )}
        <p className="muted small-copy">
          Volume is total external load × reps. Bodyweight is excluded unless
          added load is logged. Calculated e1RM uses Epley for 1–10 reps
          (singles use the actual load). It never sets your percentage targets.
          Estimated RPE uses an unvalidated velocity-loss heuristic. Duration
          covers elapsed time from Start to Finish, including breaks.
        </p>
      </section>
    </>
  );
}
export function OneRmLedger() {
  const ctx = useWorkout(),
    [exercise, setExercise] = useState(
      ctx.exercises[0]?.id ?? "barbell-back-squat",
    ),
    [weight, setWeight] = useState(""),
    [performed, setPerformed] = useState(dateKey()),
    [successful, setSuccessful] = useState(true),
    [remove, setRemove] = useState<string | null>(null),
    [picking, setPicking] = useState(false);
  const unit = ctx.settings.units,
    latest = latestOneRm(ctx.attempts, exercise),
    records = ctx.attempts
      .filter((a) => a.exerciseId === exercise)
      .sort(
        (a, b) =>
          b.performedDate.localeCompare(a.performedDate) ||
          b.recordedAt.localeCompare(a.recordedAt),
      );
  return (
    <section className="card">
      <div className="one-rm-lifts">
        {bigFour.map((id) => {
          const e = ctx.exercises.find((e) => e.id === id)!;
          const rm = latestOneRm(ctx.attempts, id);
          return (
            <button
              key={id}
              className={exercise === id ? "selected" : ""}
              onClick={() => setExercise(id)}
            >
              <strong>{e.name.replace("Barbell ", "")}</strong>
              <span>
                {rm ? `${numberText(fromKg(rm.weightKg, unit))} ${unit}` : "＋"}
              </span>
            </button>
          );
        })}
        <button className="other-rm" onClick={() => setPicking(true)}>
          ＋ Other exercise
        </button>
      </div>
      <details className="rm-guidance">
        <summary>How to establish a 1RM</summary>
        <p>
          A 1RM is the heaviest load you complete once with controlled
          technique. If you already know yours, enter the load and date below.
        </p>
        <p>
          Warm up with light movement and progressively heavier practice sets.
          If you are experienced with the lift, use a spotter or rack safeties
          for heavy attempts and rest fully between attempts. Stop if technique
          breaks down or you feel pain. A maximal attempt is optional; you can
          keep training without one.
        </p>
        <a
          className="inline-link"
          href="https://www.mayoclinic.org/healthy-lifestyle/fitness/in-depth/weight-training/art-20045842"
          target="_blank"
          rel="noopener noreferrer"
        >
          Weight training technique guidance ↗
        </a>
      </details>
      {picking && (
        <ExercisePicker
          title="Choose a 1RM exercise"
          onClose={() => setPicking(false)}
          onChoose={(e) => {
            setExercise(e.id);
            setPicking(false);
          }}
        />
      )}
      <p className="eyebrow">EXPLICIT TESTS ONLY</p>
      <h2>Tested 1RM history</h2>
      <p>
        Percentage targets use the latest successful test for that exercise,
        even if it is lower than an earlier result.
      </p>
      <div className="form-grid">
        <label>
          Test exercise
          <select
            value={exercise}
            onChange={(e) => setExercise(e.target.value)}
          >
            {ctx.exercises
              .filter((e) => bigFour.includes(e.id) || e.id === exercise)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Test date
          <input
            type="date"
            max={dateKey()}
            value={performed}
            onChange={(e) => setPerformed(e.target.value)}
          />
        </label>
        <label>
          Test weight ({unit})
          <input
            inputMode="decimal"
            type="number"
            min="0.1"
            step="any"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
          />
        </label>
        <label>
          Test result
          <select
            value={successful ? "success" : "failed"}
            onChange={(e) => setSuccessful(e.target.value === "success")}
          >
            <option value="success">Successful single</option>
            <option value="failed">Failed attempt</option>
          </select>
        </label>
      </div>
      <button
        className="button small"
        onClick={() =>
          void ctx.act(async () => {
            if (!weight) throw new Error("Enter the tested weight.");
            await putOneRm({
              id: crypto.randomUUID(),
              exerciseId: exercise,
              weightKg:
                unit === "kg" ? Number(weight) : Number(weight) * 0.45359237,
              performedDate: performed,
              recordedAt: new Date().toISOString(),
              successful,
            });
            setWeight("");
            return true;
          })
        }
      >
        Save explicit 1RM test
      </button>
      <p className="current-1rm">
        Current tested 1RM:{" "}
        <strong>
          {latest
            ? `${numberText(fromKg(latest.weightKg, unit))} ${unit} · ${latest.performedDate}`
            : "not recorded"}
        </strong>
      </p>
      <a
        className="button small compare-strength"
        href={standardsUrl(exercise)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Compare on Strength Level ↗
      </a>
      <p className="muted small-copy">
        Open their standards to compare by bodyweight, age and sex. Your data is
        not sent automatically.
      </p>
      {records.map((r) => (
        <div className="schedule-row" key={r.id}>
          <div>
            <strong>
              {numberText(fromKg(r.weightKg, unit))} {unit}
            </strong>
            <p className="muted">
              {r.performedDate} · {r.successful ? "successful" : "failed"}
              {latest?.id === r.id ? " · current baseline" : ""}
              {r.sourceWorkoutId ? " · recorded in workout" : ""}
            </p>
          </div>
          <button
            className="text-button danger-text"
            onClick={() => setRemove(r.id)}
          >
            Delete test
          </button>
        </div>
      ))}
      {remove && (
        <Dialog title="Delete tested 1RM?" onClose={() => setRemove(null)}>
          <p>
            Future percentage targets will use the remaining latest successful
            test. Workouts already started keep their saved target weights.
          </p>
          <div className="action-row">
            <button
              className="button danger"
              onClick={() =>
                void ctx.act(async () => {
                  await deleteOneRm(remove);
                  setRemove(null);
                  return true;
                })
              }
            >
              Delete test
            </button>
            <button className="text-button" onClick={() => setRemove(null)}>
              Keep test
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
