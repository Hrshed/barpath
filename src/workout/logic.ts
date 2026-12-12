import type { Session } from "../types";
import type { Exercise, ProgramDay, Unit } from "./schema";
import type {
  OneRmAttempt,
  Program,
  RpeEstimate,
  ScheduleDay,
  SetLog,
  SetStats,
  Settings,
  Workout,
} from "./types";

export const toKg = (n: number, unit: Unit) =>
  unit === "lb" ? n * 0.45359237 : n;
export const fromKg = (n: number, unit: Unit) =>
  unit === "lb" ? n / 0.45359237 : n;
export const numberText = (n: number | null | undefined, digits = 1) =>
  n == null ? "—" : Number(n.toFixed(digits)).toString();
export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function validDateKey(key: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  return y >= 1900 && y <= 2200 && dateKey(new Date(y, m - 1, d, 12)) === key;
}
export function addDays(key: string, days: number) {
  const [y, m, d] = key.split("-").map(Number);
  return dateKey(new Date(y, m - 1, d + days, 12));
}
export function dayDifference(a: string, b: string) {
  const utc = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(a) - utc(b)) / 86400000);
}
export function latestOneRm(
  records: OneRmAttempt[],
  exerciseId: string,
  asOf = dateKey(),
) {
  return (
    records
      .filter(
        (r) =>
          r.exerciseId === exerciseId &&
          r.successful &&
          r.performedDate <= asOf,
      )
      .sort(
        (a, b) =>
          b.performedDate.localeCompare(a.performedDate) ||
          b.recordedAt.localeCompare(a.recordedAt),
      )[0] ?? null
  );
}
export function resolvedLoad(
  set: SetLog["prescription"],
  exerciseId: string,
  unit: Unit,
  attempts: OneRmAttempt[],
  settings: Settings,
  asOf = dateKey(),
) {
  if (set.load.kind === "fixed") {
    const kg = toKg(set.load.weight, unit);
    return { exact: kg, rounded: kg, source: null };
  }
  if (set.load.kind !== "percent1rm")
    return { exact: null, rounded: null, source: null };
  const rm = latestOneRm(
    attempts,
    set.load.referenceExerciseId ?? exerciseId,
    asOf,
  );
  if (!rm) return { exact: null, rounded: null, source: null };
  const exact = (rm.weightKg * set.load.percent) / 100;
  const rounded = toKg(
    Math.round(fromKg(exact, settings.units) / settings.increment) *
      settings.increment,
    settings.units,
  );
  return { exact, rounded, source: rm.id };
}
export function estimateRpe(capture: Session | null): RpeEstimate | null {
  if (
    !capture ||
    capture.demo ||
    capture.interrupted ||
    !capture.calibration ||
    capture.samples.length < 2 ||
    capture.reps.length < 2
  )
    return null;
  if (
    capture.samples.length &&
    capture.samples.filter((s) => s.valid).length / capture.samples.length < 0.9
  )
    return null;
  const speeds = capture.reps.map((r) => r.meanMps);
  if (speeds.some((v) => !Number.isFinite(v) || v <= 0)) return null;
  const fastest = Math.max(...speeds),
    last = speeds.at(-1)!;
  const loss = Math.max(0, Math.min(1, 1 - last / fastest));
  return {
    value: Math.round(Math.max(6, Math.min(10, 6 + 8 * loss)) * 2) / 2,
    upperBound: loss === 0,
    method: "velocity-loss-v1",
    confidence: "low",
    loss,
    fastest,
    last,
    reps: speeds.length,
  };
}
export function setStats(
  set: Pick<SetLog, "actualReps" | "actualWeightKg">,
  capture: Session | null = null,
): SetStats {
  const w = set.actualWeightKg,
    r = set.actualReps;
  return {
    volumeKg: w !== null && r !== null ? w * r : null,
    e1rmKg:
      w !== null && w > 0 && r !== null && r >= 1 && r <= 10
        ? r === 1
          ? w
          : w * (1 + r / 30)
        : null,
    meanVelocity: capture?.reps.length
      ? capture.reps.reduce((s, r) => s + r.meanMps, 0) / capture.reps.length
      : null,
    peakVelocity: capture?.reps.length
      ? Math.max(...capture.reps.map((r) => r.peakMps))
      : null,
    velocityLoss:
      capture?.reps.length && capture.reps.length >= 2
        ? Math.max(
            0,
            1 -
              capture.reps.at(-1)!.meanMps /
                Math.max(...capture.reps.map((r) => r.meanMps)),
          )
        : null,
    estimatedRpe: estimateRpe(capture),
  };
}
export function createWorkout(
  program: Program,
  week: number,
  day: ProgramDay,
  attempts: OneRmAttempt[],
  settings: Settings,
  scheduledDate: string,
  now = new Date(),
): Workout {
  const sets: SetLog[] = [];
  day.blocks.forEach((b, bi) => {
    const rounds = Math.max(...b.exercises.map((e) => e.sets.length));
    for (let round = 0; round < rounds; round++)
      b.exercises.forEach((e, position) => {
        const prescription = e.sets[round];
        if (!prescription) return;
        const exercise = program.document.exercises.find(
          (x) => x.id === e.exerciseId,
        )!;
        const load = resolvedLoad(
          prescription,
          e.exerciseId,
          program.document.units,
          attempts,
          settings,
          dateKey(now),
        );
        const log: SetLog = {
          id: crypto.randomUUID(),
          exercise: structuredClone(exercise),
          block: bi,
          round,
          position,
          superset: b.kind === "superset",
          prescription: structuredClone(prescription),
          targetLoadKg: load.rounded,
          exactLoadKg: load.exact,
          oneRmId: load.source,
          restSeconds:
            b.kind === "superset"
              ? (b.roundRestSeconds ?? settings.defaultRestSeconds)
              : (prescription.restSeconds ?? settings.defaultRestSeconds),
          actualWeightKg: load.rounded,
          actualReps:
            prescription.reps.kind === "fixed" ? prescription.reps.count : null,
          reportedRpe: null,
          status: "pending",
          completedAt: null,
          notes: e.notes ?? "",
          captureIds: [],
          activeCaptureId: null,
          stats: setStats({ actualWeightKg: null, actualReps: null }),
          confirmOneRm: false,
          testSuccessful: true,
        };
        sets.push(log);
      });
  });
  return {
    id: crypto.randomUUID(),
    name: day.name,
    programId: program.id,
    week,
    day: day.day,
    scheduledDate,
    startedAt: now.toISOString(),
    finishedAt: null,
    status: "active",
    units: settings.units,
    sets,
    restDeadline: null,
    restStartedAt: null,
    restLabel: "",
    notes: day.notes ?? "",
  };
}
export function validateActualSet(set: SetLog) {
  const minimum = set.confirmOneRm && !set.testSuccessful ? 0 : 1;
  if (
    set.actualReps === null ||
    !Number.isInteger(set.actualReps) ||
    set.actualReps < minimum ||
    set.actualReps > 1000
  )
    throw new Error("Enter the actual rep count before completing this set.");
  if (
    set.prescription.load.kind !== "bodyweight" &&
    (set.actualWeightKg === null ||
      !Number.isFinite(set.actualWeightKg) ||
      set.actualWeightKg < 0 ||
      set.actualWeightKg > 2000)
  )
    throw new Error(
      "Enter the actual total external weight before completing this set.",
    );
  if (
    set.reportedRpe !== null &&
    (!Number.isFinite(set.reportedRpe) ||
      set.reportedRpe < 1 ||
      set.reportedRpe > 10 ||
      (set.reportedRpe * 2) % 1 !== 0)
  )
    throw new Error("Reported RPE must be 1–10 in half-point steps.");
}
export function tickSet(
  workout: Workout,
  setId: string,
  complete: boolean,
  capture: Session | null,
  now = Date.now(),
): Workout {
  const w = structuredClone(workout),
    s = w.sets.find((x) => x.id === setId);
  if (!s) throw new Error("Set not found.");
  if ((s.status === "completed") === complete) return w;
  if (complete) validateActualSet(s);
  s.status = complete ? "completed" : "pending";
  s.completedAt = complete ? new Date(now).toISOString() : null;
  s.stats = setStats(s, capture);
  if (complete) {
    const round = w.sets.filter(
      (x) => x.block === s.block && x.round === s.round,
    );
    if (!s.superset || round.every((x) => x.status === "completed")) {
      w.restSetId = s.id;
      w.restStartedAt = now;
      w.restDeadline = now + s.restSeconds * 1000;
      w.restLabel = s.superset ? "Superset round" : s.exercise.name;
    }
  } else {
    w.restDeadline = null;
    w.restStartedAt = null;
  }
  return w;
}
export function finishWorkout(workout: Workout, now = new Date()): Workout {
  if (workout.status === "finished") return workout;
  return {
    ...workout,
    status: "finished",
    finishedAt: now.toISOString(),
    restDeadline: null,
    sets: workout.sets.map((s) =>
      s.status === "pending" ? { ...s, status: "skipped" } : s,
    ),
  };
}
export function schedule(program: Program): ScheduleDay[] {
  if (!program.startDate) return [];
  return program.document.weeks
    .flatMap((w) =>
      Array.from({ length: 7 }, (_, i) => {
        const day = i + 1,
          d = w.days.find((d) => d.day === day);
        const key = `${w.week}:${day}`;
        return {
          program,
          week: w.week,
          day,
          name: d?.name ?? "Rest day",
          date:
            program.moves[key] ??
            addDays(program.startDate!, (w.week - 1) * 7 + i),
          rest: !d?.blocks.length,
        };
      }),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}
export function repTarget(p: SetLog["prescription"]) {
  return p.reps.kind === "fixed"
    ? String(p.reps.count)
    : p.reps.kind === "range"
      ? `${p.reps.min}–${p.reps.max}`
      : `AMRAP${p.reps.cap ? ` ≤${p.reps.cap}` : ""}`;
}
export function rpeTarget(p: SetLog["prescription"]) {
  return !p.rpe
    ? "—"
    : p.rpe.min === p.rpe.max
      ? String(p.rpe.min)
      : `${p.rpe.min}–${p.rpe.max}`;
}
export function workoutTotals(w: Workout) {
  const sets = w.sets.filter(
    (s) => s.status === "completed" && s.prescription.kind !== "warmup",
  );
  return {
    sets: sets.length,
    reps: sets.reduce((v, s) => v + (s.actualReps ?? 0), 0),
    volume: sets.reduce((v, s) => v + (s.stats.volumeKg ?? 0), 0),
  };
}
export function programConflicts(exercises: Exercise[], existing: Exercise[]) {
  return exercises.flatMap((e) => {
    const found = existing.find((x) => x.id === e.id);
    return found &&
      found.name.toLowerCase().trim() !== e.name.toLowerCase().trim()
      ? [
          `Exercise ID “${e.id}” already belongs to “${found.name}”. Give this variant a distinct ID.`,
        ]
      : [];
  });
}

export function previousSet(workout: Workout, set: SetLog, history: Workout[]) {
  const prior = history
    .filter(
      (w) =>
        w.id !== workout.id &&
        w.status === "finished" &&
        w.startedAt < workout.startedAt,
    )
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const ordinal = workout.sets
    .filter(
      (s) =>
        s.exercise.id === set.exercise.id &&
        s.prescription.kind === set.prescription.kind,
    )
    .findIndex((s) => s.id === set.id);
  for (const w of prior) {
    const rows = w.sets.filter(
      (s) =>
        s.status === "completed" &&
        s.exercise.id === set.exercise.id &&
        s.prescription.kind === set.prescription.kind,
    );
    if (rows.length) return rows[ordinal] ?? null;
  }
  return null;
}
