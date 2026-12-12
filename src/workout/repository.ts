import { exerciseCatalog } from "./catalog";
import { database } from "../storage";
import type { Session } from "../types";
import {
  dateKey,
  createWorkout,
  finishWorkout,
  programConflicts,
  setStats,
  tickSet,
  validDateKey,
  validateActualSet,
} from "./logic";
import {
  builtInExercises,
  parseProgram,
  type Exercise,
  type ProgramDocument,
} from "./schema";
import {
  defaultSettings,
  type OneRmAttempt,
  type Program,
  type Recording,
  type SetLog,
  type Settings,
  type Workout,
} from "./types";

export async function readCompanion() {
  const db = await database();
  const [programs, workouts, attempts, exercises, settings, recordings] =
    await Promise.all([
      db.getAll("programs") as Promise<Program[]>,
      db.getAll("workouts") as Promise<Workout[]>,
      db.getAll("oneRmAttempts") as Promise<OneRmAttempt[]>,
      db.getAll("exercises") as Promise<Exercise[]>,
      db.get("settings", "preferences"),
      db.getAll("recordings") as Promise<Recording[]>,
    ]);
  const catalog = [...exerciseCatalog];
  for (const e of exercises) {
    const index = catalog.findIndex((x) => x.id === e.id);
    if (index < 0) catalog.push(e);
    else catalog[index] = e;
  }
  return {
    programs: programs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    workouts: workouts.sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    attempts,
    exercises: catalog,
    settings: { ...defaultSettings, ...settings?.value } as Settings,
    recordings,
  };
}
export async function putSettings(settings: Settings) {
  if (!["auto", "en", "de", "tr", "zh"].includes(settings.language ?? "auto"))
    throw new Error("Choose a supported language.");
  if (
    !Number.isFinite(settings.increment) ||
    settings.increment <= 0 ||
    !Number.isInteger(settings.defaultRestSeconds) ||
    settings.defaultRestSeconds < 0 ||
    settings.defaultRestSeconds > 3600
  )
    throw new Error(
      "Use a positive weight increment and a rest duration from 0 to 3600 seconds.",
    );
  const db = await database();
  await db.put("settings", { key: "preferences", value: settings });
}
export async function putProgram(
  document: ProgramDocument,
  existing?: Program,
) {
  const parsed = parseProgram(document),
    now = new Date().toISOString();
  const p: Program = existing
    ? { ...existing, document: parsed, updatedAt: now }
    : {
        id: crypto.randomUUID(),
        document: parsed,
        createdAt: now,
        updatedAt: now,
        startDate: null,
        active: false,
        moves: {},
      };
  const db = await database();
  const conflicts = programConflicts(parsed.exercises, [
    ...exerciseCatalog,
    ...((await db.getAll("exercises")) as Exercise[]),
  ]);
  if (conflicts.length) throw new Error(conflicts.join("\n"));
  const tx = db.transaction(["programs", "exercises"], "readwrite");
  await tx.objectStore("programs").put(p);
  for (const exercise of parsed.exercises)
    await tx.objectStore("exercises").put(exercise);
  await tx.done;
  return p;
}
export async function activateProgram(id: string, startDate: string) {
  if (!validDateKey(startDate))
    throw new Error("Choose a valid date for week 1, day 1.");
  const db = await database(),
    tx = db.transaction("programs", "readwrite");
  for (const p of (await tx.store.getAll()) as Program[])
    await tx.store.put({
      ...p,
      active: p.id === id,
      startDate: p.id === id ? startDate : p.startDate,
    });
  await tx.done;
}
export async function rescheduleDay(
  programId: string,
  week: number,
  day: number,
  date: string,
) {
  if (!validDateKey(date)) throw new Error("Choose a valid reschedule date.");
  const db = await database(),
    tx = db.transaction("programs", "readwrite");
  const p = (await tx.store.get(programId)) as Program;
  if (!p) throw new Error("Program not found.");
  p.moves[`${week}:${day}`] = date;
  await tx.store.put(p);
  await tx.done;
}
export async function deleteProgram(id: string) {
  const db = await database();
  await db.delete("programs", id);
}
export async function beginWorkout(workout: Workout) {
  const db = await database(),
    tx = db.transaction("workouts", "readwrite");
  if ((await tx.store.index("byStatus").getAll("active")).length)
    throw new Error("Resume, finish, or cancel your active workout first.");
  await tx.store.put(workout);
  await tx.done;
  return workout;
}
export async function mutateWorkout(
  id: string,
  change: (w: Workout) => Workout,
) {
  const db = await database(),
    tx = db.transaction("workouts", "readwrite");
  const current = (await tx.store.get(id)) as Workout | undefined;
  if (!current) throw new Error("This workout no longer exists.");
  const next = change(current);
  await tx.store.put(next);
  await tx.done;
  return next;
}
export async function patchSet(
  workoutId: string,
  setId: string,
  patch: Partial<
    Pick<
      SetLog,
      | "actualWeightKg"
      | "actualReps"
      | "reportedRpe"
      | "notes"
      | "confirmOneRm"
      | "testSuccessful"
    >
  >,
) {
  const db = await database();
  return mutateWorkout(workoutId, (w) => {
    const set = w.sets.find((s) => s.id === setId);
    if (!set) throw new Error("Set not found.");
    Object.assign(set, patch);
    if (set.status === "completed") {
      validateActualSet(set);
      set.stats = {
        ...set.stats,
        ...setStats(set),
        meanVelocity: set.stats.meanVelocity,
        peakVelocity: set.stats.peakVelocity,
        velocityLoss: set.stats.velocityLoss,
        estimatedRpe: set.stats.estimatedRpe,
      };
    }
    return w;
  });
}
export async function completeSet(
  workoutId: string,
  setId: string,
  complete: boolean,
) {
  const db = await database(),
    tx = db.transaction(["workouts", "sessions"], "readwrite");
  const w = (await tx.objectStore("workouts").get(workoutId)) as
    Workout | undefined;
  if (!w || w.status !== "active")
    throw new Error("Resume an active workout first.");
  const s = w.sets.find((s) => s.id === setId);
  if (!s) throw new Error("Set not found.");
  const capture = s.activeCaptureId
    ? ((await tx.objectStore("sessions").get(s.activeCaptureId)) as Session)
    : null;
  const next = tickSet(w, setId, complete, capture ?? null);
  await tx.objectStore("workouts").put(next);
  await tx.done;
  return next;
}
export async function saveCapture(
  workoutId: string,
  setId: string,
  capture: Session,
) {
  const db = await database(),
    tx = db.transaction(["workouts", "sessions"], "readwrite");
  const w = (await tx.objectStore("workouts").get(workoutId)) as
    Workout | undefined;
  if (!w || w.status !== "active") {
    await tx.done;
    return false;
  }
  const s = w.sets.find((s) => s.id === setId);
  if (!s) throw new Error("Set not found.");
  const data = { ...capture, workoutId, setId };
  await tx.objectStore("sessions").put(data);
  if (!s.captureIds.includes(data.id)) s.captureIds.push(data.id);
  s.activeCaptureId = data.id;
  if (!data.interrupted && data.reps.length) s.actualReps = data.reps.length;
  s.stats = setStats(s, data);
  await tx.objectStore("workouts").put(w);
  await tx.done;
  return true;
}
export async function selectCapture(
  workoutId: string,
  setId: string,
  captureId: string,
) {
  const db = await database(),
    capture = (await db.get("sessions", captureId)) as Session | undefined;
  if (!capture || capture.workoutId !== workoutId || capture.setId !== setId)
    throw new Error("Capture does not belong to this set.");
  return mutateWorkout(workoutId, (w) => {
    const s = w.sets.find((s) => s.id === setId)!;
    s.activeCaptureId = captureId;
    s.stats = setStats(s, capture);
    return w;
  });
}
export async function finish(id: string) {
  const db = await database(),
    tx = db.transaction(["workouts", "oneRmAttempts"], "readwrite");
  const original = (await tx.objectStore("workouts").get(id)) as
    Workout | undefined;
  if (!original) throw new Error("Workout not found.");
  if (original.status === "finished") {
    await tx.done;
    return original;
  }
  for (const s of original.sets)
    if (
      s.status === "completed" &&
      s.confirmOneRm &&
      (s.actualWeightKg === null ||
        s.actualWeightKg <= 0 ||
        (s.testSuccessful && s.actualReps !== 1))
    )
      throw new Error(
        "A successful 1RM test must be a single with a positive logged load. Correct the set or clear its 1RM confirmation before finishing.",
      );
  const w = finishWorkout(original);
  for (const s of w.sets)
    if (
      s.status === "completed" &&
      s.confirmOneRm &&
      s.actualWeightKg !== null &&
      s.actualWeightKg > 0 &&
      (s.actualReps === 1 || !s.testSuccessful)
    ) {
      // Stable ID makes Finish idempotent. No estimated metric is read here.
      const record: OneRmAttempt = {
        id: `test-${w.id}-${s.id}`,
        exerciseId: s.exercise.id,
        weightKg: s.actualWeightKg,
        performedDate: dateKey(new Date(s.completedAt ?? w.startedAt)),
        recordedAt: w.finishedAt!,
        successful: s.testSuccessful,
        sourceSetId: s.id,
        sourceWorkoutId: w.id,
      };
      await tx.objectStore("oneRmAttempts").put(record);
    }
  await tx.objectStore("workouts").put(w);
  await tx.done;
  return w;
}
export async function putOneRm(record: OneRmAttempt) {
  if (
    !Number.isFinite(record.weightKg) ||
    record.weightKg <= 0 ||
    record.weightKg > 2000 ||
    !validDateKey(record.performedDate) ||
    record.performedDate > dateKey()
  )
    throw new Error(
      "Enter a positive weight and a valid test date that is not in the future.",
    );
  const db = await database();
  await db.put("oneRmAttempts", record);
}
export async function deleteOneRm(id: string) {
  const db = await database();
  await db.delete("oneRmAttempts", id);
}
export async function cancelWorkout(id: string) {
  const db = await database(),
    tx = db.transaction(
      ["workouts", "sessions", "recordings", "videoChunks"],
      "readwrite",
    );
  const w = (await tx.objectStore("workouts").get(id)) as Workout | undefined;
  if (!w) {
    await tx.done;
    return;
  }
  if (w.status !== "active")
    throw new Error("Only the active workout can be cancelled.");
  for (const key of await tx
    .objectStore("sessions")
    .index("byWorkout")
    .getAllKeys(id))
    await tx.objectStore("sessions").delete(key);
  for (const r of (await tx
    .objectStore("recordings")
    .index("byWorkout")
    .getAll(id)) as Recording[]) {
    for (const key of await tx
      .objectStore("videoChunks")
      .index("byRecording")
      .getAllKeys(r.id))
      await tx.objectStore("videoChunks").delete(key);
    await tx.objectStore("recordings").delete(r.id);
  }
  await tx.objectStore("workouts").delete(id);
  await tx.done;
}
export async function createRecording(recording: Recording) {
  const db = await database(),
    tx = db.transaction(["workouts", "recordings"], "readwrite");
  const w = (await tx.objectStore("workouts").get(recording.workoutId)) as
    Workout | undefined;
  if (!w || w.status !== "active") throw new Error("Workout no longer active.");
  await tx.objectStore("recordings").put(recording);
  await tx.done;
}
export async function appendVideo(
  recordingId: string,
  sequence: number,
  blob: Blob,
) {
  const db = await database(),
    tx = db.transaction(["workouts", "recordings", "videoChunks"], "readwrite");
  const r = (await tx.objectStore("recordings").get(recordingId)) as
    Recording | undefined;
  if (!r || !(await tx.objectStore("workouts").get(r.workoutId))) {
    await tx.done;
    return;
  }
  await tx.objectStore("videoChunks").put({ recordingId, sequence, blob });
  r.bytes += blob.size;
  r.chunks = Math.max(r.chunks, sequence + 1);
  await tx.objectStore("recordings").put(r);
  await tx.done;
}
export async function finalizeVideo(id: string, patch: Partial<Recording>) {
  const db = await database(),
    tx = db.transaction("recordings", "readwrite");
  const r = (await tx.store.get(id)) as Recording | undefined;
  if (r) await tx.store.put({ ...r, ...patch });
  await tx.done;
  return r ? { ...r, ...patch } : null;
}
export async function recordingBlob(id: string) {
  const db = await database(),
    r = (await db.get("recordings", id)) as Recording | undefined;
  if (!r) throw new Error("Video has been deleted.");
  const chunks = await db.getAllFromIndex("videoChunks", "byRecording", id);
  return new Blob(
    chunks.sort((a, b) => a.sequence - b.sequence).map((c) => c.blob),
    { type: r.mimeType },
  );
}
export async function deleteRecording(id: string) {
  const db = await database(),
    tx = db.transaction(["recordings", "videoChunks"], "readwrite");
  for (const key of await tx
    .objectStore("videoChunks")
    .index("byRecording")
    .getAllKeys(id))
    await tx.objectStore("videoChunks").delete(key);
  await tx.objectStore("recordings").delete(id);
  await tx.done;
}
export async function recoverRecordings() {
  const db = await database(),
    tx = db.transaction("recordings", "readwrite");
  for (const r of (await tx.store.getAll()) as Recording[])
    if (r.status === "recording")
      await tx.store.put({
        ...r,
        status: "interrupted",
        error:
          "Recording was interrupted before it could finish. Saved chunks are retained.",
      });
  await tx.done;
}
export async function getCapture(id: string): Promise<Session | undefined> {
  return (await database()).get("sessions", id);
}

export async function setRest(
  workoutId: string,
  setId: string,
  seconds: number,
  remaining = false,
) {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 3600)
    throw new Error("Rest must be 0–3600 seconds.");
  return mutateWorkout(workoutId, (w) => {
    if (w.status !== "active") throw new Error("Workout is no longer active.");
    const set = w.sets.find((s) => s.id === setId);
    if (!set) throw new Error("Set not found.");
    if (remaining) {
      if (w.restSetId === setId && w.restDeadline !== null) {
        w.restStartedAt = Date.now();
        w.restDeadline = Date.now() + seconds * 1000;
      }
    } else
      for (const s of w.sets)
        if (s.id === setId || (set.superset && s.block === set.block))
          s.restSeconds = seconds;
    return w;
  });
}

export async function appendSet(workoutId: string, sourceId: string) {
  return mutateWorkout(workoutId, (w) => {
    if (w.status !== "active") throw new Error("Workout is no longer active.");
    const source = w.sets.find((s) => s.id === sourceId);
    if (!source) throw new Error("Set not found.");
    const block = w.sets.filter((s) => s.block === source.block);
    const templates = source.superset
      ? Array.from(new Set(block.map((s) => s.exercise.id))).map((id) =>
          block.filter((s) => s.exercise.id === id).at(-1)!,
        )
      : [source];
    const round = Math.max(...block.map((s) => s.round)) + 1;
    const added = templates.map((s) => ({
      ...structuredClone(s),
      id: crypto.randomUUID(),
      round,
      status: "pending" as const,
      completedAt: null,
      notes: "",
      reportedRpe: null,
      captureIds: [],
      activeCaptureId: null,
      confirmOneRm: false,
      testSuccessful: true,
      stats: setStats({ actualWeightKg: null, actualReps: null }),
    }));
    const at = w.sets.map((s) => s.block).lastIndexOf(source.block) + 1;
    w.sets.splice(at, 0, ...added);
    return w;
  });
}
export async function appendExercise(
  workoutId: string,
  exercise: Exercise,
  count: number,
  reps: number,
  weight: number | null,
  bodyweight: boolean,
) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 30 ||
    !Number.isInteger(reps) ||
    reps < 1 ||
    reps > 1000 ||
    (weight !== null &&
      (!Number.isFinite(weight) || weight < 0 || weight > 2000))
  )
    throw new Error("Enter 1–30 sets, 1–1000 reps, and a valid load.");
  const prefs = (await readCompanion()).settings;
  return mutateWorkout(workoutId, (w) => {
    if (w.status !== "active") throw new Error("Workout is no longer active.");
    const document: ProgramDocument = {
      schemaVersion: 1,
      name: w.name,
      units: w.units,
      exercises: [exercise],
      weeks: [
        {
          week: 1,
          days: [
            {
              day: 1,
              name: w.name,
              blocks: [
                {
                  kind: "straight",
                  exercises: [
                    {
                      exerciseId: exercise.id,
                      sets: Array.from({ length: count }, () => ({
                        kind: "work",
                        reps: { kind: "fixed", count: reps },
                        rpe: null,
                        load:
                          weight !== null
                            ? { kind: "fixed", weight }
                            : bodyweight
                              ? { kind: "bodyweight" }
                              : { kind: "unspecified" },
                        restSeconds: prefs.defaultRestSeconds,
                      })),
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const p: Program = {
      id: w.programId,
      document,
      createdAt: w.startedAt,
      updatedAt: w.startedAt,
      startDate: null,
      active: false,
      moves: {},
    };
    const block = Math.max(-1, ...w.sets.map((s) => s.block)) + 1;
    const added = createWorkout(
      p,
      1,
      document.weeks[0].days[0],
      [],
      prefs,
      w.scheduledDate,
    ).sets.map((s) => ({ ...s, block }));
    w.sets.push(...added);
    return w;
  });
}
export async function startQuickWorkout(name = "Workout") {
  return beginWorkout({
    id: crypto.randomUUID(),
    name,
    programId: "ad-hoc",
    week: 1,
    day: 1,
    scheduledDate: dateKey(),
    trainingDate: dateKey(),
    startedAt: new Date().toISOString(),
    finishedAt: null,
    status: "active",
    units: (await readCompanion()).settings.units,
    sets: [],
    restDeadline: null,
    restStartedAt: null,
    restLabel: "",
    notes: "",
  });
}
