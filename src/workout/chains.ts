import { addDays, dateKey, dayDifference } from "./logic";
import type { Workout } from "./types";
export interface ChainDay {
  training: boolean;
  chain: number;
  connected: boolean;
  before: boolean;
  after: boolean;
}
/** Counts only completed logged training. A rolling seven-day window shares the rest budget. */
export function trainingChains(
  workouts: Workout[],
  restAllowance: number,
  today = dateKey(),
) {
  const allowance = Math.min(7, Math.max(0, Math.floor(restAllowance)));
  const dates = Array.from(
    new Set(
      workouts
        .filter(
          (w) =>
            w.status === "finished" &&
            w.sets.some((s) => s.status === "completed"),
        )
        .map((w) => w.trainingDate ?? dateKey(new Date(w.startedAt)))
        .filter((d) => d <= today),
    ),
  ).sort();
  const trained = new Set(dates),
    segments: string[][] = [];
  function allowed(last: string, next: string, start: string) {
    const gap = dayDifference(next, last) - 1;
    if (gap > allowance) return false;
    const windowStart = [start, addDays(next, -6)].sort().at(-1)!;
    const count = dates.filter((d) => d >= windowStart && d <= next).length;
    return dayDifference(next, windowStart) + 1 - count <= allowance;
  }
  for (const d of dates) {
    const current = segments.at(-1);
    if (current && allowed(current.at(-1)!, d, current[0])) {
      for (
        let day = addDays(current.at(-1)!, 1);
        day <= d;
        day = addDays(day, 1)
      )
        current.push(day);
    } else segments.push([d]);
  }
  const result = new Map<string, ChainDay>();
  segments.forEach((segment, chain) => {
    const connected = segment.filter((d) => trained.has(d)).length > 1;
    segment.forEach((d, i) =>
      result.set(d, {
        training: trained.has(d),
        chain,
        connected,
        before: i > 0,
        after: i < segment.length - 1,
      }),
    );
  });
  return result;
}
