import "fake-indexeddb/auto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { database, listSessions, listTrials } from "../src/storage";
import {
  previousSet,
  addDays,
  createWorkout,
  dayDifference,
  estimateRpe,
  finishWorkout,
  latestOneRm,
  resolvedLoad,
  schedule,
  setStats,
  tickSet,
  validDateKey,
} from "../src/workout/logic";
import {
  blankProgram,
  defaultSet,
  exampleProgram,
  parseProgram,
  ProgramError,
} from "../src/workout/schema";
import {
  appendSet,
  appendExercise,
  startQuickWorkout,
  activateProgram,
  appendVideo,
  beginWorkout,
  cancelWorkout,
  completeSet,
  createRecording,
  finalizeVideo,
  finish,
  patchSet,
  putOneRm,
  putProgram,
  readCompanion,
  recordingBlob,
  recoverRecordings,
  rescheduleDay,
  saveCapture,
  selectCapture,
  setRest,
} from "../src/workout/repository";
import {
  defaultSettings,
  type OneRmAttempt,
  type Program,
  type Recording,
} from "../src/workout/types";
import type { Calibration, Session } from "../src/types";
import schema from "../program.schema.json";
import example from "../program.example.json";

const iso = "2026-01-10T12:00:00.000Z";
const testRm = (
  weightKg: number,
  performedDate = "2026-01-01",
  extra: Partial<OneRmAttempt> = {},
): OneRmAttempt => ({
  id: crypto.randomUUID(),
  exerciseId: "barbell-back-squat",
  weightKg,
  performedDate,
  recordedAt: iso,
  successful: true,
  ...extra,
});
const program = (): Program => ({
  id: "program",
  document: blankProgram(),
  createdAt: iso,
  updatedAt: iso,
  startDate: "2026-03-23",
  active: true,
  moves: {},
});
const workout = () => {
  const p = program();
  return createWorkout(
    p,
    1,
    p.document.weeks[0].days[0],
    [],
    defaultSettings,
    "2026-01-10",
    new Date(iso),
  );
};
const capture = (id = "take"): Session => ({
  id,
  createdAt: iso,
  lift: "Squat",
  calibration: { id: "calibration" } as Calibration,
  demo: false,
  reps: [
    { number: 1, start: 0, end: 1, meanMps: 0.5, peakMps: 0.7, travelM: 0.4 },
    { number: 2, start: 2, end: 3, meanMps: 0.4, peakMps: 0.6, travelM: 0.4 },
  ],
  samples: Array.from({ length: 20 }, (_, time) => ({
    time,
    valid: true,
    confidence: 1,
    latencyMs: 50,
    xM: 0,
    yM: 0.1,
    velocityMps: 0.4,
  })),
});

beforeAll(async () => {
  // Begin with the actual old schema, including both legacy stores.
  const old = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("barpath", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("sessions", { keyPath: "id" });
      req.result.createObjectStore("validation", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = old.transaction(["sessions", "validation"], "readwrite");
    tx.objectStore("sessions").put({
      ...capture("legacy"),
      workoutId: undefined,
    });
    tx.objectStore("validation").put({
      id: "legacy-trial",
      createdAt: iso,
      calibrationId: "old",
      estimatedM: 0.4,
      measuredM: 0.4,
      errorPercent: 0,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  old.close();
});
beforeEach(async () => {
  const db = await database();
  for (const name of [
    "programs",
    "exercises",
    "workouts",
    "oneRmAttempts",
    "settings",
    "recordings",
    "videoChunks",
  ])
    await db.clear(name);
  for (const s of await db.getAll("sessions"))
    if (s.id !== "legacy") await db.delete("sessions", s.id);
});

it("upgrades v1 in place without losing captures or independent scale validations", async () => {
  expect((await database()).version).toBe(2);
  expect((await listSessions()).map((s) => s.id)).toEqual(["legacy"]);
  expect((await listTrials())[0].id).toBe("legacy-trial");
});
describe("prescriptions and load targets", () => {
  it("uses the latest successful explicit test, never the highest or a workout e1RM", () => {
    const records = [
      testRm(200, "2026-01-01"),
      testRm(180, "2026-01-05"),
      testRm(250, "2026-01-06", { successful: false }),
      testRm(300, "2027-01-01"),
    ];
    const p = program(),
      s = p.document.weeks[0].days[0].blocks[0].exercises[0].sets[0];
    s.load = { kind: "percent1rm", percent: 75 };
    expect(setStats({ actualWeightKg: 165, actualReps: 10 }).e1rmKg).toBe(220);
    expect(
      latestOneRm(records, "barbell-back-squat", "2026-01-10")?.weightKg,
    ).toBe(180);
    expect(
      resolvedLoad(
        s,
        "barbell-back-squat",
        "kg",
        records,
        defaultSettings,
        "2026-01-10",
      ).rounded,
    ).toBe(135);
    const w = createWorkout(
      p,
      1,
      p.document.weeks[0].days[0],
      records,
      defaultSettings,
      "2026-01-10",
      new Date(iso),
    );
    expect(w.sets[0].targetLoadKg).toBe(135);
    records.push(testRm(240, "2026-01-09"));
    p.document.weeks[0].days[0].blocks[0].exercises[0].sets[0].load = {
      kind: "fixed",
      weight: 50,
    };
    expect(w.sets[0].targetLoadKg).toBe(135);
    expect(w.sets[0].prescription.load).toEqual({
      kind: "percent1rm",
      percent: 75,
    });
    expect(w.sets[0].reportedRpe).toBeNull();
  });
  it("leaves missing percentages unresolved, rounds in display units, and supports explicit references", () => {
    const s = {
      ...defaultSet(),
      load: {
        kind: "percent1rm" as const,
        percent: 77,
        referenceExerciseId: "barbell-back-squat",
      },
    };
    expect(
      resolvedLoad(s, "front-squat", "kg", [], defaultSettings).rounded,
    ).toBeNull();
    const result = resolvedLoad(s, "front-squat", "kg", [testRm(100)], {
      ...defaultSettings,
      units: "lb",
      increment: 5,
    });
    expect(result.exact).toBe(77);
    expect(result.rounded).toBeCloseTo(170 * 0.45359237, 8);
  });
  it("orders supersets by round and starts rest only when the round is complete", () => {
    const p = program();
    p.document.weeks[0].days[0].blocks = [
      {
        kind: "superset",
        roundRestSeconds: 90,
        exercises: [
          {
            exerciseId: "barbell-back-squat",
            sets: [defaultSet(), defaultSet()],
          },
          { exerciseId: "barbell-bench-press", sets: [defaultSet()] },
        ],
      },
    ];
    let w = createWorkout(
      p,
      1,
      p.document.weeks[0].days[0],
      [],
      defaultSettings,
      "2026-01-10",
      new Date(iso),
    );
    w.sets.forEach((s) => (s.actualWeightKg = 50));
    expect(w.sets.map((s) => s.exercise.id)).toEqual([
      "barbell-back-squat",
      "barbell-bench-press",
      "barbell-back-squat",
    ]);
    w = tickSet(w, w.sets[0].id, true, null, 1000);
    expect(w.restDeadline).toBeNull();
    w = tickSet(w, w.sets[1].id, true, null, 2000);
    expect(w.restDeadline).toBe(92000);
    w = tickSet(w, w.sets[2].id, true, null, 3000);
    expect(w.restDeadline).toBe(93000);
    expect(tickSet(w, w.sets[2].id, true, null, 9000).restDeadline).toBe(93000);
    expect(tickSet(w, w.sets[2].id, false, null).restDeadline).toBeNull();
  });
  it("handles local calendar dates across DST and explicit moves without shifting the plan", () => {
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(dayDifference("2026-03-30", "2026-03-28")).toBe(2);
    expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
    expect(validDateKey("2026-02-30")).toBe(false);
    const p = program();
    p.moves["1:1"] = "2026-03-25";
    expect(schedule(p).find((d) => d.day === 1)?.date).toBe("2026-03-25");
    expect(schedule(p).find((d) => d.day === 2)?.date).toBe("2026-03-24");
  });
  it("validates the generated import and rejects ambiguous or internally inconsistent data", () => {
    expect(parseProgram(example)).toEqual(exampleProgram);
    expect(schema.additionalProperties).toBe(false);
    const p = blankProgram();
    p.weeks[0].days[0].blocks[0].exercises[0].sets[0].reps = {
      kind: "range",
      min: 12,
      max: 8,
    };
    expect(() => parseProgram(p)).toThrow(ProgramError);
    const duplicate = blankProgram();
    duplicate.weeks.push(structuredClone(duplicate.weeks[0]));
    expect(() => parseProgram(duplicate)).toThrow("duplicate week");
    const missing = blankProgram();
    missing.weeks[0].days[0].blocks[0].exercises[0].exerciseId = "unknown";
    expect(() => parseProgram(missing)).toThrow("undefined exercise");
    expect(() => parseProgram({ ...blankProgram(), attempts: [] })).toThrow();
  });
});
describe("velocity estimates", () => {
  it("stores method, loss inputs, confidence, and a bounded half-step estimate", () => {
    const result = estimateRpe(capture());
    expect(result).toMatchObject({
      value: 7.5,
      method: "velocity-loss-v1",
      confidence: "low",
      fastest: 0.5,
      last: 0.4,
      reps: 2,
    });
    expect(result?.loss).toBeCloseTo(0.2);
    const c = capture();
    c.reps[1].meanMps = 0.5;
    expect(estimateRpe(c)).toMatchObject({ value: 6, upperBound: true });
  });
  it("withholds estimates for single reps, demo data, interruption, poor tracking or missing calibration", () => {
    const c = capture();
    expect(estimateRpe({ ...c, reps: [c.reps[0]] })).toBeNull();
    expect(estimateRpe({ ...c, demo: true })).toBeNull();
    expect(estimateRpe({ ...c, interrupted: "camera moved" })).toBeNull();
    expect(estimateRpe({ ...c, calibration: null })).toBeNull();
    expect(estimateRpe({ ...c, samples: [] })).toBeNull();
    c.samples.forEach((s, i) => (s.valid = i > 5));
    expect(estimateRpe(c)).toBeNull();
  });
  it("keeps bodyweight volume unknown, bounds Epley to 1–10 reps, and uses singles directly", () => {
    expect(
      setStats({ actualReps: 10, actualWeightKg: null }).volumeKg,
    ).toBeNull();
    expect(setStats({ actualReps: 1, actualWeightKg: 100 }).e1rmKg).toBe(100);
    expect(setStats({ actualReps: 11, actualWeightKg: 100 }).e1rmKg).toBeNull();
    expect(setStats({ actualReps: 0, actualWeightKg: 100 }).e1rmKg).toBeNull();
  });
});
describe("durable workout lifecycle", () => {
  it("autosaves edits and selected takes; prevents a second active workout", async () => {
    const w = workout();
    await beginWorkout(w);
    await expect(beginWorkout(workout())).rejects.toThrow("active workout");
    await patchSet(w.id, w.sets[0].id, {
      actualWeightKg: 50,
      actualReps: 8,
      reportedRpe: 8.5,
    });
    await saveCapture(w.id, w.sets[0].id, capture("a"));
    const second = capture("b");
    second.reps[1].meanMps = 0.3;
    await saveCapture(w.id, w.sets[0].id, second);
    await selectCapture(w.id, w.sets[0].id, "a");
    await completeSet(w.id, w.sets[0].id, true);
    const stored = (await readCompanion()).workouts[0];
    expect(stored.sets[0]).toMatchObject({
      actualWeightKg: 50,
      actualReps: 2,
      reportedRpe: 8.5,
      activeCaptureId: "a",
      status: "completed",
      captureIds: ["a", "b"],
    });
    expect(stored.sets[0].stats.estimatedRpe?.value).toBe(7.5);
    expect(stored.restDeadline).toBeGreaterThan(Date.now());
    expect((await listSessions()).map((s) => s.id)).toEqual(["legacy"]);
  });
  it("finishes partially, promotes only confirmed successful singles, and is idempotent", async () => {
    const w = workout();
    await beginWorkout(w);
    await patchSet(w.id, w.sets[0].id, {
      actualWeightKg: 180,
      actualReps: 1,
      confirmOneRm: true,
    });
    await completeSet(w.id, w.sets[0].id, true);
    expect((await readCompanion()).attempts).toHaveLength(0);
    const saved = await finish(w.id);
    expect(saved.sets.map((s) => s.status)).toEqual([
      "completed",
      "skipped",
      "skipped",
    ]);
    expect((await readCompanion()).attempts).toHaveLength(1);
    expect(await finish(w.id)).toEqual(saved);
    expect((await readCompanion()).attempts[0].weightKg).toBe(180);
  });
  it("logs failed zero-rep attempts without establishing a baseline; rejects false successful tests", async () => {
    const w = workout();
    await beginWorkout(w);
    await patchSet(w.id, w.sets[0].id, {
      actualWeightKg: 200,
      actualReps: 0,
      confirmOneRm: true,
      testSuccessful: false,
    });
    await completeSet(w.id, w.sets[0].id, true);
    await finish(w.id);
    expect(
      latestOneRm((await readCompanion()).attempts, "barbell-back-squat"),
    ).toBeNull();
    const other = workout();
    await beginWorkout(other);
    await patchSet(other.id, other.sets[0].id, {
      actualWeightKg: 50,
      actualReps: 5,
      confirmOneRm: true,
    });
    await completeSet(other.id, other.sets[0].id, true);
    await expect(finish(other.id)).rejects.toThrow("single");
  });
  it("cancels only the draft and its media; late encoders cannot resurrect deleted data", async () => {
    const prior = workout();
    await beginWorkout(prior);
    await finish(prior.id);
    const rm = testRm(100);
    await putOneRm(rm);
    await putProgram(blankProgram());
    const w = workout(),
      sid = w.sets[0].id;
    await beginWorkout(w);
    await saveCapture(w.id, sid, capture("draft"));
    const r: Recording = {
      id: "video",
      workoutId: w.id,
      setId: sid,
      captureId: "draft",
      createdAt: iso,
      mimeType: "video/mp4",
      status: "recording",
      bytes: 0,
      chunks: 0,
      durationSeconds: 0,
    };
    await createRecording(r);
    await appendVideo(r.id, 0, new Blob(["one"]));
    await appendVideo(r.id, 1, new Blob(["two"]));
    expect(await (await recordingBlob(r.id)).text()).toBe("onetwo");
    await cancelWorkout(w.id);
    await appendVideo(r.id, 2, new Blob(["late"]));
    expect(await finalizeVideo(r.id, { status: "ready" })).toBeNull();
    expect(await saveCapture(w.id, sid, capture("late"))).toBe(false);
    const state = await readCompanion();
    expect(state.workouts.map((x) => x.id)).toEqual([prior.id]);
    expect(state.attempts.map((x) => x.id)).toEqual([rm.id]);
    expect(state.programs).toHaveLength(1);
    expect(state.recordings).toHaveLength(0);
    expect(await (await database()).getAll("videoChunks")).toHaveLength(0);
    expect((await listSessions())[0].id).toBe("legacy");
    await expect(cancelWorkout(prior.id)).rejects.toThrow("active");
  });
  it("recovers interrupted recordings while retaining chunks and metadata", async () => {
    const w = workout();
    await beginWorkout(w);
    await createRecording({
      id: "interrupted",
      workoutId: w.id,
      setId: w.sets[0].id,
      captureId: "unclosed",
      createdAt: iso,
      mimeType: "video/mp4",
      status: "recording",
      bytes: 0,
      chunks: 0,
      durationSeconds: 0,
    });
    await appendVideo("interrupted", 0, new Blob(["partial"]));
    await recoverRecordings();
    expect((await readCompanion()).recordings[0]).toMatchObject({
      status: "interrupted",
      bytes: 7,
    });
    expect(await (await recordingBlob("interrupted")).text()).toBe("partial");
  });
  it("validates date edits and exercise identity at the repository boundary", async () => {
    const p = await putProgram(blankProgram());
    await activateProgram(p.id, "2026-03-23");
    await rescheduleDay(p.id, 1, 1, "2026-03-25");
    expect((await readCompanion()).programs[0].moves["1:1"]).toBe("2026-03-25");
    await expect(rescheduleDay(p.id, 1, 1, "")).rejects.toThrow("valid");
    await expect(putOneRm(testRm(100, "2026-02-30"))).rejects.toThrow("valid");
    const conflicting = blankProgram();
    conflicting.exercises[0].name = "Front squat";
    await expect(putProgram(conflicting)).rejects.toThrow("distinct ID");
  });
});

it("recognizes focus quotas and rejects targets without corresponding sessions", () => {
  const p = blankProgram();
  const day = p.weeks[0].days[0];
  day.name = "Push A";
  day.focus = "Push";
  p.weeks[0].quota = [{ focus: "push", sessions: 1 }];
  expect(parseProgram(p).weeks[0].quota?.[0].sessions).toBe(1);
  p.weeks[0].quota[0].sessions = 2;
  expect(() => parseProgram(p)).toThrow("session slots");
});

it("edits rest before starting and adjusts remaining rest without changing set results", async () => {
  const w = workout();
  await beginWorkout(w);
  await setRest(w.id, w.sets[0].id, 75);
  let saved = (await readCompanion()).workouts[0];
  expect(saved.restDeadline).toBeNull();
  expect(saved.sets[0].restSeconds).toBe(75);
  await patchSet(w.id, w.sets[0].id, { actualWeightKg: 50 });
  await completeSet(w.id, w.sets[0].id, true);
  saved = (await readCompanion()).workouts[0];
  expect(saved.restDeadline! - Date.now()).toBeGreaterThan(74000);
  await setRest(w.id, w.sets[0].id, 20, true);
  saved = (await readCompanion()).workouts[0];
  expect(saved.restDeadline! - Date.now()).toBeLessThanOrEqual(20000);
  expect(saved.sets[0].restSeconds).toBe(75);
  expect(saved.sets[0].status).toBe("completed");
  await expect(setRest(w.id, w.sets[0].id, -1)).rejects.toThrow("0–3600");
});

it("keeps an offline searchable catalog with unique stable IDs and four canonical lifts", async () => {
  const { exerciseCatalog, exerciseSearch, bigFour } =
    await import("../src/workout/catalog");
  expect(exerciseCatalog.length).toBeGreaterThan(870);
  expect(new Set(exerciseCatalog.map((e) => e.id)).size).toBe(
    exerciseCatalog.length,
  );
  expect(bigFour).toHaveLength(4);
  expect(exerciseSearch(exerciseCatalog, "ohp")[0].id).toBe(
    "barbell-overhead-press",
  );
  expect(
    exerciseSearch(exerciseCatalog, "back squat", "barbell").some(
      (e) => e.id === "barbell-back-squat",
    ),
  ).toBe(true);
});
it("adds exercises and sets to an active snapshot without changing the saved program or copying captures", async () => {
  const p = await putProgram(blankProgram()),
    w = workout();
  await beginWorkout(w);
  await patchSet(w.id, w.sets[0].id, { actualWeightKg: 50, reportedRpe: 8.5 });
  await saveCapture(w.id, w.sets[0].id, capture("old"));
  await completeSet(w.id, w.sets[0].id, true);
  const exercise = { id: "test-row", name: "Test row", velocityLift: null };
  await Promise.all([
    appendSet(w.id, w.sets[0].id),
    appendExercise(w.id, exercise, 2, 8, 20, false),
  ]);
  const saved = (await readCompanion()).workouts.find((x) => x.id === w.id)!;
  expect(saved.sets).toHaveLength(6);
  const added = saved.sets.find(
    (s) =>
      !w.sets.some((old) => old.id === s.id) &&
      s.exercise.id === "barbell-back-squat",
  )!;
  expect(added).toMatchObject({
    reportedRpe: null,
    status: "pending",
    captureIds: [],
    activeCaptureId: null,
    confirmOneRm: false,
  });
  expect(
    saved.sets
      .filter((s) => s.exercise.id === "test-row")
      .every((s) => s.targetLoadKg === 20 && s.actualReps === 8),
  ).toBe(true);
  expect(
    (await readCompanion()).programs.find((x) => x.id === p.id)?.document,
  ).toEqual(p.document);
  await finish(w.id);
  await expect(appendSet(w.id, w.sets[0].id)).rejects.toThrow(
    "no longer active",
  );
});
it("quick workouts persist without a program and previous performance matches exercise, kind and ordinal", async () => {
  const w = await startQuickWorkout();
  expect(w.programId).toBe("ad-hoc");
  expect(w.sets).toHaveLength(0);
  expect((await readCompanion()).programs).toHaveLength(0);
  const prior = workout();
  prior.status = "finished";
  prior.finishedAt = iso;
  prior.startedAt = "2025-01-01T12:00:00Z";
  prior.sets[0].status = "completed";
  prior.sets[0].actualWeightKg = 50;
  prior.sets[0].actualReps = 5;
  prior.sets[1].status = "completed";
  prior.sets[1].actualWeightKg = 55;
  const current = workout();
  expect(previousSet(current, current.sets[1], [prior])?.actualWeightKg).toBe(
    55,
  );
  current.sets[1].prescription.kind = "warmup";
  expect(previousSet(current, current.sets[1], [prior])).toBeNull();
});
