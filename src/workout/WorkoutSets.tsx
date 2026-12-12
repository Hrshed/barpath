import { useState, type CSSProperties } from "react";
import type { Workout, SetLog } from "./types";
import { SetCard } from "./Today";
import { SetRest } from "./SetRest";

export function workoutGroups(workout: Workout) {
  const warmups = workout.sets.filter((s) => s.prescription.kind === "warmup");
  const groups: { id: string; name: string; rows: SetLog[] }[] = warmups.length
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
  onCapture: (id: string) => void;
}) {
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
        const done = g.rows.filter((s) => s.status === "completed").length;
        return (
          <details
            id={`group-${g.id}`}
            className={`card exercise-bubble tank-group ${g.id === "warmups" ? "warmup-group" : ""}`}
            key={g.id}
            open={expanded[g.id] ?? false}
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
              <strong>{g.name}</strong>
              <span aria-label={`${done} of ${g.rows.length} sets completed`}>
                {done}/{g.rows.length} ✓
              </span>
            </summary>
            <div className="group-rows">
              {g.rows.map((s, ri) => (
                <div
                  key={s.id}
                  className={`training-row ${s.status === "completed" ? "row-done" : ""} ${s.id === next?.id ? "row-current" : ""}`}
                  data-current={s.id === next?.id ? "true" : undefined}
                >
                  <SetCard
                    compact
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
            {done === g.rows.length && groups[gi + 1] && (
              <button
                className="next-exercise"
                onClick={() => go(groups[gi + 1].id)}
              >
                Next · {groups[gi + 1].name} →
              </button>
            )}
          </details>
        );
      })}
    </div>
  );
}
