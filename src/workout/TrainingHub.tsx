import { useState } from "react";
import { Link } from "react-router-dom";
import { useWorkout } from "./context";
import { startQuickWorkout } from "./repository";
import { database } from "../storage";
import { addDays, dateKey, dayDifference } from "./logic";

import type { ScheduleDay } from "./types";
import { focusName, weekProgress } from "./rotation";

export function TrainingHub({
  onStart,
}: {
  onStart: (day: ScheduleDay) => Promise<void>;
}) {
  const ctx = useWorkout(),
    p = ctx.programs.find((p) => p.active),
    today = dateKey();
  const [selectedDate, setSelectedDate] = useState(today),
    [month, setMonth] = useState(today.slice(0, 7)),
    [showCalendar, setShowCalendar] = useState(false),
    [preview, setPreview] = useState<number | null>(null);
  if (!p)
    return (
      <>
        <div className="page-heading">
          <div>
            <p className="eyebrow">YOUR TRAINING, AT YOUR PACE</p>
            <h1>Today’s training</h1>
          </div>
          <Link className="button small" to="/measure">
            Velocity tool ↗
          </Link>
        </div>
        <div className="empty-state">
          <h2>Give your training a home.</h2>
          <button
            className="button primary"
            onClick={() => void ctx.act(() => startQuickWorkout())}
          >
            Quick workout
          </button>
          <Link className="button small" to="/plans">
            Build your plan →
          </Link>
        </div>
      </>
    );
  const weeks = p.document.weeks.slice().sort((a, b) => a.week - b.week);
  const inferred =
    weeks.find((w) => {
      const progress = weekProgress(w.days, ctx.workouts, p.id, w.week);
      return w.days.some((d) => d.blocks.length && !progress.done.has(d.day));
    }) ?? weeks.at(-1)!;
  const week = weeks.find((w) => w.week === p.currentWeek) ?? inferred;
  const days = week.days
      .filter((d) => d.blocks.length)
      .slice()
      .sort((a, b) => a.day - b.day),
    progress = weekProgress(days, ctx.workouts, p.id, week.week);
  const quotas =
    week.quota ??
    Array.from(new Set(days.map(focusName))).map((focus) => ({
      focus,
      sessions: days.filter((d) => focusName(d) === focus).length,
    }));
  const next = days.find((d) => !progress.done.has(d.day));
  const anchor =
    p.weekStartedAt ??
    (progress.finished.length
      ? progress.finished
          .map((w) => w.trainingDate ?? dateKey(new Date(w.startedAt)))
          .sort()[0]
      : week.week === weeks[0].week
        ? (p.startDate ?? today)
        : today);
  const trainDates = new Set(
    progress.finished.map(
      (w) => w.trainingDate ?? dateKey(new Date(w.startedAt)),
    ),
  );
  const elapsed = Math.max(0, dayDifference(today, anchor));
  const actualRest = Math.max(
    0,
    elapsed -
      Array.from(trainDates).filter((d) => d < today && d >= anchor).length,
  );
  const passed = next
    ? days.filter((d) => d.day < next.day).length
    : days.length;
  const expectedRest = next
    ? Math.max(0, next.day - 1 - passed)
    : (week.restDays ?? Math.max(0, 7 - days.length));
  const delta = actualRest - expectedRest;
  async function chooseWeek(value: number) {
    await ctx.act(async () => {
      const db = await database();
      const fresh = await db.get("programs", p!.id);
      await db.put("programs", {
        ...fresh,
        currentWeek: value,
        weekStartedAt: today,
      });
      return true;
    });
    setPreview(null);
  }
  const first = month + "-01",
    offset = (new Date(first + "T12:00:00").getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, i) =>
    addDays(first, i - offset),
  );
  function shift(n: number) {
    const d = new Date(first + "T12:00:00");
    d.setMonth(d.getMonth() + n);
    setMonth(dateKey(d).slice(0, 7));
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{p.document.name}</p>
          <h1>Today’s training</h1>
          <p>Suggested order. Your pace.</p>
        </div>
      </div>
      <button
        className="button small quick-workout"
        onClick={() => void ctx.act(() => startQuickWorkout())}
      >
        ＋ Quick workout
      </button>
      <div className="hub-toolbar">
        <label>
          Program week
          <select
            value={week.week}
            onChange={(e) => void chooseWeek(Number(e.target.value))}
          >
            {weeks.map((w) => (
              <option key={w.week} value={w.week}>
                Week {w.week}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button small"
          onClick={() => setShowCalendar(!showCalendar)}
        >
          ▦ Calendar · {selectedDate}
        </button>
      </div>
      <div className="quota-strip">
        {quotas.map((q) => (
          <span key={q.focus}>
            <strong>{q.focus}</strong>{" "}
            {progress.counts.get(q.focus.trim().toLowerCase()) ?? 0}/
            {q.sessions}
          </span>
        ))}
        <span>
          Rest {delta >= 0 ? "+" : ""}
          {delta} days
        </span>
      </div>
      <details className="hub-help">
        <summary>About rest balance</summary>
        <p className="muted small-copy">
          Rest balance compares elapsed rest days with the suggested order up to
          your next session. Suggested total:{" "}
          {week.restDays ?? Math.max(0, 7 - days.length)} rest days. No sessions
          expire or move automatically.
        </p>
      </details>
      {showCalendar && (
        <section className="card month-calendar" aria-label="Training calendar">
          <div className="row-between">
            <button
              className="text-button"
              aria-label="Previous month"
              onClick={() => shift(-1)}
            >
              ←
            </button>
            <h2>
              {new Date(first + "T12:00:00").toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </h2>
            <button
              className="text-button"
              aria-label="Next month"
              onClick={() => shift(1)}
            >
              →
            </button>
          </div>
          <div className="calendar-grid">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <span key={d}>{d}</span>
            ))}
            {cells.map((d) => {
              const logs = ctx.workouts.filter(
                (w) =>
                  (w.trainingDate ?? dateKey(new Date(w.startedAt))) === d &&
                  w.status === "finished",
              );
              return (
                <button
                  key={d}
                  className={`${d === selectedDate ? "selected" : ""} ${d.slice(0, 7) !== month ? "outside" : ""}`}
                  aria-label={`Choose ${d}`}
                  aria-pressed={d === selectedDate}
                  onClick={() => setSelectedDate(d)}
                >
                  {Number(d.slice(-2))}
                  {logs.length > 0 && <i />}
                </button>
              );
            })}
          </div>
          <label>
            Training date
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </label>
          <p className="muted">
            Choose the date, then the session you’re at below. Calendar dots
            show completed training.
          </p>
          {ctx.workouts
            .filter(
              (w) =>
                (w.trainingDate ?? dateKey(new Date(w.startedAt))) ===
                  selectedDate && w.status === "finished",
            )
            .map((w) => (
              <Link className="calendar-log" key={w.id} to={`/history/${w.id}`}>
                {w.name} ✓ →
              </Link>
            ))}
        </section>
      )}
      <div className="week-hub">
        {days.map((d, index) => {
          const done = progress.done.has(d.day),
            isNext = next?.day === d.day;
          const saved = progress.finished.find((w) => w.day === d.day);
          return (
            <article
              className={`session-tile ${done ? "done" : ""} ${isNext ? "next" : ""}`}
              key={d.day}
            >
              <p className="eyebrow">
                {done
                  ? "COMPLETED"
                  : isNext
                    ? "UP NEXT"
                    : `SESSION ${index + 1}`}{" "}
                · {focusName(d)}
              </p>
              <h2>{d.name}</h2>
              <p className="muted">
                {d.blocks.reduce((n, b) => n + b.exercises.length, 0)} exercises
                ·{" "}
                {d.blocks.reduce(
                  (n, b) =>
                    n + b.exercises.reduce((m, e) => m + e.sets.length, 0),
                  0,
                )}{" "}
                sets
              </p>
              {done ? (
                <Link className="button small" to={`/history/${saved!.id}`}>
                  View workout ✓
                </Link>
              ) : (
                <button
                  className={`button small ${isNext ? "primary" : ""}`}
                  onClick={() =>
                    void onStart({
                      program: p,
                      week: week.week,
                      day: d.day,
                      name: d.name,
                      date: selectedDate,
                      rest: false,
                    })
                  }
                >
                  Start workout →
                </button>
              )}
              <button
                className="text-button tile-exercises"
                aria-label={`Show exercises for ${d.name}`}
                onClick={() => setPreview(preview === d.day ? null : d.day)}
              >
                {preview === d.day ? "−" : "≡"}
              </button>
              {preview === d.day && (
                <ul>
                  {d.blocks
                    .flatMap((b) => b.exercises)
                    .map((e, i) => (
                      <li key={i}>
                        {
                          p.document.exercises.find(
                            (x) => x.id === e.exerciseId,
                          )?.name
                        }{" "}
                        · {e.sets.length} sets
                      </li>
                    ))}
                </ul>
              )}
            </article>
          );
        })}
      </div>
      {!next && (
        <p className="card">
          Week complete ✓ Choose the next program week whenever you’re ready.
        </p>
      )}
    </>
  );
}
