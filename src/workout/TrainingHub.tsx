import { locale, tr } from "../i18n/index";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useWorkout } from "./context";
import { startQuickWorkout } from "./repository";
import { database } from "../storage";
import { addDays, dateKey, dayDifference, validDateKey } from "./logic";
import type { ScheduleDay } from "./types";
import { trainingChains } from "./chains";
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
            <p className="eyebrow">{tr("YOUR TRAINING, AT YOUR PACE")}</p>
            <h1>{tr("Today\u2019s training")}</h1>
          </div>
          <Link className="button small" to="/measure">
            {tr("Velocity tool \u2197")}
          </Link>
        </div>
        <div className="empty-state">
          <h2>{tr("Give your training a home.")}</h2>
          <button
            className="button primary"
            onClick={() => void ctx.act(() => startQuickWorkout())}
          >
            {tr("Quick workout")}
          </button>
          <Link className="button small" to="/plans">
            {tr("Build your plan \u2192")}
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
    (days.every((d) => d.focus?.trim())
      ? Array.from(new Set(days.map(focusName))).map((focus) => ({
          focus,
          sessions: days.filter((d) => focusName(d) === focus).length,
        }))
      : []);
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
  const chains = trainingChains(
    ctx.workouts,
    week.restDays ?? Math.max(0, 7 - days.length),
    today,
  );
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
          <h1>{tr("Today\u2019s training")}</h1>
          <p>{tr("Suggested order. Your pace.")}</p>
        </div>
      </div>
      <button
        className="button small quick-workout"
        onClick={() => void ctx.act(() => startQuickWorkout())}
      >
        {tr("\uFF0B Quick workout")}
      </button>
      <div className="hub-toolbar">
        <label>
          {tr("Program week") + " "}
          <select
            value={week.week}
            onChange={(e) => void chooseWeek(Number(e.target.value))}
          >
            {weeks.map((w) => (
              <option key={w.week} value={w.week}>
                {tr("Week {{v0}}", { v0: w.week })}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button small"
          onClick={() => setShowCalendar(!showCalendar)}
        >
          {tr("\u25A6 Calendar \u00B7 {{v0}}", {
            v0: new Date(selectedDate + "T12:00:00").toLocaleDateString(
              locale(),
              { day: "numeric", month: "short" },
            ),
          })}
        </button>
      </div>
      <div className="quota-strip">
        {!quotas.length && (
          <span>
            {tr("Sessions {{done}}/{{total}}", {
              done: progress.done.size,
              total: days.length,
            })}
          </span>
        )}
        {quotas.map((q) => (
          <span key={q.focus}>
            <strong>{q.focus}</strong>{" "}
            {progress.counts.get(q.focus.trim().toLowerCase()) ?? 0}/
            {q.sessions}
          </span>
        ))}
        <span>
          {tr("Rest {{v0}}{{v1}} days", {
            v0: delta >= 0 ? "+" : "",
            v1: delta,
          })}
        </span>
      </div>
      <details className="hub-help">
        <summary>{tr("About rest balance")}</summary>
        <p className="muted small-copy">
          {tr(
            "Rest balance compares elapsed rest days with the suggested order up to your next session. Suggested total: {{v0}} rest days. No sessions expire or move automatically.",
            { v0: week.restDays ?? Math.max(0, 7 - days.length) },
          )}
        </p>
      </details>
      {showCalendar && (
        <section
          className="card month-calendar"
          aria-label={tr("Training calendar")}
        >
          <div className="row-between">
            <button
              className="text-button"
              aria-label={tr("Previous month")}
              onClick={() => shift(-1)}
            >
              ←
            </button>
            <h2>
              {new Date(first + "T12:00:00").toLocaleDateString(locale(), {
                month: "long",
                year: "numeric",
              })}
            </h2>
            <button
              className="text-button"
              aria-label={tr("Next month")}
              onClick={() => shift(1)}
            >
              →
            </button>
          </div>
          <div className="calendar-grid">
            {Array.from({ length: 7 }, (_, i) =>
              new Date(2026, 0, 5 + i, 12).toLocaleDateString(locale(), {
                weekday: "short",
              }),
            ).map((d, i) => (
              <span key={i}>{d}</span>
            ))}
            {cells.map((d) => {
              const logs = ctx.workouts.filter(
                (w) =>
                  (w.trainingDate ?? dateKey(new Date(w.startedAt))) === d &&
                  w.status === "finished" &&
                  w.sets.some((s) => s.status === "completed"),
              );
              const chain = chains.get(d);
              return (
                <button
                  key={d}
                  className={`${d === selectedDate ? "selected" : ""} ${d.slice(0, 7) !== month ? "outside" : ""} ${chain?.training ? (chain.connected ? "chain-training" : "training-day") : chain ? "chain-rest" : ""} ${chain?.before ? "chain-before" : ""} ${chain?.after ? "chain-after" : ""}`}
                  data-chain={chain?.chain}
                  data-training={chain?.training ? "true" : undefined}
                  aria-label={tr("Choose {{v0}}", { v0: d })}
                  aria-pressed={d === selectedDate}
                  onClick={() => setSelectedDate(d)}
                >
                  {Number(d.slice(-2))}
                  {logs.length > 0 && <i />}
                </button>
              );
            })}
          </div>
          <div className="chain-legend">
            <span className="legend-training">{tr("Training")}</span>
            <span className="legend-rest">{tr("Rest day")}</span>
          </div>
          <label className="training-date-field">
            {tr("Training date") + " "}
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (!validDateKey(e.target.value)) return;
                setSelectedDate(e.target.value);
                setMonth(e.target.value.slice(0, 7));
              }}
            />
          </label>
          <p className="muted">
            {tr(
              "Choose the date, then the session you\u2019re at below. Calendar dots show completed training.",
            )}
          </p>
          {ctx.workouts
            .filter(
              (w) =>
                (w.trainingDate ?? dateKey(new Date(w.startedAt))) ===
                  selectedDate && w.status === "finished",
            )
            .map((w) => (
              <Link className="calendar-log" key={w.id} to={`/history/${w.id}`}>
                {tr("{{v0}} \u2713 \u2192", { v0: w.name })}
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
                  ? tr("COMPLETED")
                  : isNext
                    ? tr("UP NEXT")
                    : tr("SESSION {{v0}}", { v0: index + 1 })}
                {d.focus?.trim() ? ` · ${d.focus}` : ""}
              </p>
              <h2>{d.name}</h2>
              {d.emphasis && <p className="session-emphasis">{d.emphasis}</p>}
              <p className="muted">
                {tr("{{v0}} exercises \u00B7 {{v1}} sets", {
                  v0: d.blocks.reduce((n, b) => n + b.exercises.length, 0),
                  v1: d.blocks.reduce(
                    (n, b) =>
                      n + b.exercises.reduce((m, e) => m + e.sets.length, 0),
                    0,
                  ),
                })}
              </p>
              {done ? (
                <Link className="button small" to={`/history/${saved!.id}`}>
                  {tr("View workout \u2713")}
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
                  {tr("Start workout \u2192")}
                </button>
              )}
              <button
                className="text-button tile-exercises"
                aria-label={tr("Show exercises for {{v0}}", { v0: d.name })}
                onClick={() => setPreview(preview === d.day ? null : d.day)}
              >
                {preview === d.day ? "\u2212" : "\u2261"}
              </button>
              {preview === d.day && (
                <ul>
                  {d.blocks
                    .flatMap((b) => b.exercises)
                    .map((e, i) => (
                      <li key={i}>
                        {tr("{{v0}} \u00B7 {{v1}} sets", {
                          v0: p.document.exercises.find(
                            (x) => x.id === e.exerciseId,
                          )?.name,
                          v1: e.sets.length,
                        })}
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
          {tr(
            "Week complete \u2713 Choose the next program week whenever you\u2019re ready.",
          )}
        </p>
      )}
    </>
  );
}
