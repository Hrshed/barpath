import { exerciseLabel, tr } from "../i18n/index";
import { useState, type CSSProperties } from "react";
import type { Workout, SetLog } from "./types";
import { SetCard } from "./Today";
import { useWorkout } from "./context";
import { appendSet } from "./repository";
import { SetRest } from "./SetRest";
export function workoutGroups(workout: Workout) {
  const warmups = workout.sets.filter((s) => s.prescription.kind === "warmup");
  const groups: {
    id: string;
    name: string;
    rows: SetLog[];
  }[] = warmups.length
    ? [{ id: "warmups", name: "Warm-up", rows: warmups }]
    : [];
  for (const block of new Set(workout.sets.map((s) => s.block))) {
    const rows = workout.sets.filter(
      (s) => s.block === block && s.prescription.kind !== "warmup",
    );
    if (rows.length)
      groups.push({
        id: `block-${block}`,
        name: Array.from(new Set(rows.map((s) => s.exercise.name))).join(" + "),
        rows,
      });
  }
  return groups;
}
export function WorkoutSets({
  workout,
  onCapture,
}: {
  workout: Workout;
  onCapture: (id: string, mode?: "video" | "velocity") => void;
}) {
  const ctx = useWorkout();
  const groups = workoutGroups(workout);
  const next = groups
    .flatMap((g) => g.rows)
    .find((s) => s.status === "pending");
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      groups.map((g) => [g.id, g.rows.some((s) => s.id === next?.id)]),
    ),
  );
  function go(id: string) {
    setExpanded((v) => ({ ...v, [id]: true }));
    requestAnimationFrame(() =>
      document.getElementById(`group-${id}`)?.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "start",
      }),
    );
  }
  return (
    <div className="set-list grouped-sets training-sets">
      {groups.map((g, gi) => {
        const commonNote =
          g.rows[0]?.prescription.notes &&
          g.rows.every(
            (s) => s.prescription.notes === g.rows[0].prescription.notes,
          )
            ? g.rows[0].prescription.notes
            : null;
        const done = g.rows.filter((s) => s.status === "completed").length;
        return (
          <details
            id={`group-${g.id}`}
            className={`card exercise-bubble tank-group ${g.id === "warmups" ? "warmup-group" : ""}`}
            key={g.id}
            open={expanded[g.id] ?? true}
            onToggle={(e) => {
              const open = e.currentTarget.open;
              setExpanded((v) =>
                v[g.id] === open ? v : { ...v, [g.id]: open },
              );
            }}
            style={
              { "--fill": `${(done / g.rows.length) * 100}%` } as CSSProperties
            }
          >
            <summary>
              <strong>
                {g.id === "warmups"
                  ? tr("Warm-up")
                  : Array.from(
                      new Set(g.rows.map((s) => exerciseLabel(s.exercise))),
                    ).join(" + ")}
              </strong>
              <span className="exercise-capture-actions">
                {(["video", "velocity"] as const).map((mode) => {
                  const chosen =
                    g.rows.find((s) => s.status === "pending") ??
                    g.rows.at(-1)!;
                  return (
                    <button
                      key={mode}
                      disabled={
                        mode === "velocity" && !chosen.exercise.velocityLift
                      }
                      title={
                        mode === "velocity"
                          ? tr("Measure bar velocity")
                          : tr("Record set video")
                      }
                      aria-label={
                        mode === "video" ? tr("Record") : tr("Velocity")
                      }
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onCapture(chosen.id, mode);
                      }}
                    >
                      {mode === "video" ? "\u25C9" : "\u3030"}
                      <span>
                        {mode === "video" ? tr("Record") : tr("Velocity")}
                      </span>
                    </button>
                  );
                })}
              </span>
              <span
                aria-label={tr("{{v0}} of {{v1}} sets completed", {
                  v0: done,
                  v1: g.rows.length,
                })}
              >
                {tr("{{v0}}/{{v1}} \u2713", { v0: done, v1: g.rows.length })}
              </span>
            </summary>
            {commonNote && <p className="pinned-note">{commonNote}</p>}
            <div className="set-table-header">
              <span>{tr("Set")}</span>
              <span>{tr("Previous")}</span>
              <span>{workout.units}</span>
              <span>{tr("Reps")}</span>
              <span>✓</span>
              <span />
            </div>
            <div className="group-rows">
              {g.rows.map((s, ri) => (
                <div
                  key={s.id}
                  className={`training-row ${s.status === "completed" ? "row-done" : ""} ${s.id === next?.id ? "row-current" : ""}`}
                  data-current={s.id === next?.id ? "true" : undefined}
                >
                  <SetCard
                    compact
                    hidePrescriptionNote={!!commonNote}
                    showExercise={
                      g.id === "warmups"
                        ? ri === 0 ||
                          g.rows[ri - 1].exercise.id !== s.exercise.id
                        : s.superset
                    }
                    workout={workout}
                    set={s}
                    index={workout.sets.indexOf(s)}
                    onCapture={() => onCapture(s.id)}
                  />
                  <SetRest
                    workout={workout}
                    set={s}
                    index={workout.sets.indexOf(s)}
                  />
                </div>
              ))}
            </div>
            <button
              className="add-set-button"
              onClick={() =>
                void ctx.act(() => appendSet(workout.id, g.rows.at(-1)!.id))
              }
            >
              {tr("\uFF0B Add Set")}
            </button>
            {done === g.rows.length && groups[gi + 1] && (
              <button
                className="next-exercise"
                onClick={() => go(groups[gi + 1].id)}
              >
                {tr("Next \u00B7 {{v0}} \u2192", { v0: groups[gi + 1].name })}
              </button>
            )}
          </details>
        );
      })}
    </div>
  );
}
