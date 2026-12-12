import type { ProgramDay } from "./schema";
import type { Workout } from "./types";
export function focusName(day: ProgramDay) {
  if (day.focus) return day.focus.trim().toLowerCase();
  const match = day.name.match(
    /\b(push|pull|legs?|arms?|upper|lower|full body|chest|back|shoulders)\b/i,
  );
  return match
    ? match[0].replace(/^leg$/i, "Legs").replace(/^arm$/i, "Arms").toLowerCase()
    : day.name
        .replace(/\b(first|second|third|day|[1-7ab])\b/gi, "")
        .trim()
        .toLowerCase() || day.name.toLowerCase();
}
export function weekProgress(
  days: ProgramDay[],
  workouts: Workout[],
  programId: string,
  week: number,
) {
  const finished = workouts.filter(
    (w) =>
      w.programId === programId &&
      w.week === week &&
      w.status === "finished" &&
      w.sets.some((s) => s.status === "completed"),
  );
  const done = new Set(finished.map((w) => w.day));
  const counts = new Map<string, number>();
  for (const d of days.filter((d) => d.blocks.length))
    if (done.has(d.day))
      counts.set(focusName(d), (counts.get(focusName(d)) ?? 0) + 1);
  return { done, counts, finished };
}
