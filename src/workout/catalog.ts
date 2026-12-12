import rows from "./exercise-catalog.json";
import { builtInExercises, type Exercise } from "./schema";
const aliases: Record<string, string> = {
  "exercise-barbell-bench-press-medium-grip": "barbell-bench-press",
  "exercise-barbell-full-squat": "barbell-back-squat",
  "exercise-barbell-deadlift": "barbell-deadlift",
  "exercise-standing-military-press": "barbell-overhead-press",
};
export const catalogEntries = rows.filter((r) => !aliases[r.id]);
const common = [
  "Pullups",
  "Pushups",
  "Dumbbell Bench Press",
  "Dumbbell Bicep Curl",
  "Bent Over Barbell Row",
  "Lat Pulldown",
  "Leg Press",
  "Romanian Deadlift",
  "Barbell Hip Thrust",
  "Seated Cable Rows",
];
export const exerciseCatalog: Exercise[] = [
  ...builtInExercises,
  ...catalogEntries
    .slice()
    .sort((a, b) => {
      const ai = common.indexOf(a.name),
        bi = common.indexOf(b.name);
      return (
        (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi) ||
        a.name.localeCompare(b.name)
      );
    })
    .map((r) => ({ id: r.id, name: r.name, velocityLift: null })),
];
const infoById = new Map(catalogEntries.map((e) => [e.id, e]));
export const bigFour = [
  "barbell-back-squat",
  "barbell-bench-press",
  "barbell-deadlift",
  "barbell-overhead-press",
];
const standardSlugs: Record<string, string> = {
  "barbell-back-squat": "squat",
  "barbell-bench-press": "bench-press",
  "barbell-deadlift": "deadlift",
  "barbell-overhead-press": "shoulder-press",
  "push-up": "push-ups",
  "dumbbell-row": "dumbbell-row",
};
export function standardsUrl(id: string) {
  return standardSlugs[id]
    ? `https://strengthlevel.com/strength-standards/${standardSlugs[id]}`
    : "https://strengthlevel.com/strength-standards";
}
export function bodyweightExercise(id: string) {
  return (
    infoById.get(id)?.equipment === "body only" ||
    ["push-up", "pull-up"].includes(id)
  );
}
export function exerciseSearch(
  exercises: Exercise[],
  query: string,
  equipment = "all",
  label: (exercise: Exercise) => string = (e) => e.name,
) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const extra: Record<string, string> = {
    "barbell-overhead-press": "ohp shoulder military press",
    "barbell-back-squat": "squat squats",
    "barbell-bench-press": "bench press bp",
    "barbell-deadlift": "deadlift dl",
  };
  return exercises.filter((e) => {
    const info = infoById.get(e.id);
    return (
      (equipment === "all" ||
        (info?.equipment ?? (bigFour.includes(e.id) ? "barbell" : null)) ===
          equipment) &&
      terms.every((t) =>
        `${e.name} ${label(e)} ${extra[e.id] ?? ""} ${info?.equipment ?? ""} ${info?.muscles.join(" ") ?? ""}`
          .toLowerCase()
          .includes(t),
      )
    );
  });
}
