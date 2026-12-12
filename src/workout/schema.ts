import { z } from "zod";
import { focusName } from "./rotation.ts";

const note = z.string().max(8000).optional();
const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const exerciseSchema = z.strictObject({
  id,
  name: z.string().trim().min(1).max(160),
  velocityLift: z
    .enum(["Squat", "Bench press", "Deadlift"])
    .nullable()
    .optional(),
  notes: note,
});
export const repsSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("fixed"),
    count: z.number().int().min(1).max(1000),
  }),
  z.strictObject({
    kind: z.literal("range"),
    min: z.number().int().min(1).max(1000),
    max: z.number().int().min(1).max(1000),
  }),
  z.strictObject({
    kind: z.literal("amrap"),
    cap: z.number().int().min(1).max(1000).nullable().optional(),
  }),
]);
export const loadSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("fixed"),
    weight: z.number().min(0).max(2000),
  }),
  z.strictObject({
    kind: z.literal("percent1rm"),
    percent: z.number().positive().max(150),
    referenceExerciseId: id.optional(),
  }),
  z.strictObject({ kind: z.literal("bodyweight") }),
  z.strictObject({ kind: z.literal("unspecified") }),
]);
export const prescriptionSchema = z.strictObject({
  kind: z.enum(["warmup", "work", "test"]),
  reps: repsSchema,
  rpe: z
    .strictObject({
      min: z.number().min(1).max(10).multipleOf(0.5),
      max: z.number().min(1).max(10).multipleOf(0.5),
    })
    .nullable(),
  load: loadSchema,
  restSeconds: z.number().int().min(0).max(3600).nullable(),
  notes: note,
});
export const blockSchema = z.strictObject({
  kind: z.enum(["straight", "superset"]),
  name: z.string().max(160).optional(),
  roundRestSeconds: z.number().int().min(0).max(3600).nullable().optional(),
  exercises: z
    .array(
      z.strictObject({
        exerciseId: id,
        sets: z.array(prescriptionSchema).min(1).max(100),
        notes: note,
      }),
    )
    .min(1)
    .max(20),
  notes: note,
});
export const daySchema = z.strictObject({
  focus: z.string().trim().max(80).optional(),
  emphasis: z.string().trim().max(160).optional(),
  day: z.number().int().min(1).max(7),
  name: z.string().trim().min(1).max(160),
  blocks: z.array(blockSchema).max(40),
  notes: note,
});
export const programSchema = z.strictObject({
  schemaVersion: z.literal(1),
  trainingStyle: z.string().trim().max(160).optional(),
  name: z.string().trim().min(1).max(160),
  units: z.enum(["kg", "lb"]),
  exercises: z.array(exerciseSchema).min(1).max(200),
  weeks: z
    .array(
      z.strictObject({
        week: z.number().int().min(1).max(104),
        quota: z
          .array(
            z.strictObject({
              focus: z.string().trim().min(1).max(80),
              sessions: z.number().int().min(1).max(7),
            }),
          )
          .max(7)
          .optional(),
        restDays: z.number().int().min(0).max(7).optional(),
        days: z.array(daySchema).min(1).max(7),
        notes: note,
      }),
    )
    .min(1)
    .max(104),
  notes: note,
  source: z.string().max(2000).optional(),
});
export type ProgramDocument = z.infer<typeof programSchema>;
export type Exercise = z.infer<typeof exerciseSchema>;
export type Prescription = z.infer<typeof prescriptionSchema>;
export type ProgramDay = z.infer<typeof daySchema>;
export type ProgramBlock = z.infer<typeof blockSchema>;
export type Unit = ProgramDocument["units"];

export class ProgramError extends Error {
  issues: string[];
  constructor(issues: string[]) {
    super(issues.join("\n"));
    this.issues = issues;
  }
}
export function parseProgram(value: unknown): ProgramDocument {
  const result = programSchema.safeParse(value);
  if (!result.success)
    throw new ProgramError(
      result.error.issues.map(
        (i) => `${i.path.join(".") || "program"}: ${i.message}`,
      ),
    );
  const p = result.data,
    errors: string[] = [],
    ids = new Set<string>(),
    weeks = new Set<number>();
  p.exercises.forEach((e, i) => {
    if (ids.has(e.id))
      errors.push(`exercises.${i}.id: duplicate exercise ID ${e.id}`);
    ids.add(e.id);
  });
  p.weeks.forEach((w, wi) => {
    if (weeks.has(w.week))
      errors.push(`weeks.${wi}.week: duplicate week ${w.week}`);
    weeks.add(w.week);
    if (w.quota) {
      const counts = new Map<string, number>();
      for (const day of w.days.filter((d) => d.blocks.length))
        counts.set(focusName(day), (counts.get(focusName(day)) ?? 0) + 1);
      const seen = new Set<string>();
      for (const q of w.quota) {
        const key = q.focus.trim().toLowerCase();
        if (seen.has(key) || counts.get(key) !== q.sessions)
          errors.push(
            `weeks.${wi}.quota: each focus quota must match its training session slots`,
          );
        seen.add(key);
      }
      if (Array.from(counts.keys()).some((key) => !seen.has(key)))
        errors.push(`weeks.${wi}.quota: include every training focus`);
    }
    const days = new Set<number>();
    w.days.forEach((d, di) => {
      const prefix = `weeks.${wi}.days.${di}`;
      if (days.has(d.day)) errors.push(`${prefix}.day: duplicate day ${d.day}`);
      days.add(d.day);
      d.blocks.forEach((b, bi) => {
        const bp = `${prefix}.blocks.${bi}`;
        if (
          (b.kind === "straight" && b.exercises.length !== 1) ||
          (b.kind === "superset" && b.exercises.length < 2)
        )
          errors.push(
            `${bp}: straight blocks need one exercise; supersets need at least two`,
          );
        b.exercises.forEach((e, ei) => {
          if (!ids.has(e.exerciseId))
            errors.push(
              `${bp}.exercises.${ei}.exerciseId: undefined exercise ${e.exerciseId}`,
            );
          e.sets.forEach((s, si) => {
            const sp = `${bp}.exercises.${ei}.sets.${si}`;
            if (s.reps.kind === "range" && s.reps.min > s.reps.max)
              errors.push(`${sp}.reps: min exceeds max`);
            if (s.rpe && s.rpe.min > s.rpe.max)
              errors.push(`${sp}.rpe: min exceeds max`);
            if (
              s.load.kind === "percent1rm" &&
              s.load.referenceExerciseId &&
              !ids.has(s.load.referenceExerciseId)
            )
              errors.push(`${sp}.load.referenceExerciseId: undefined exercise`);
          });
        });
      });
    });
  });
  if (errors.length) throw new ProgramError(errors);
  return p;
}
export const builtInExercises: Exercise[] = [
  {
    id: "barbell-back-squat",
    name: "Barbell back squat",
    velocityLift: "Squat",
  },
  {
    id: "barbell-bench-press",
    name: "Barbell bench press",
    velocityLift: "Bench press",
  },
  {
    id: "barbell-deadlift",
    name: "Barbell deadlift",
    velocityLift: "Deadlift",
  },
  {
    id: "barbell-overhead-press",
    name: "Barbell overhead press",
    velocityLift: null,
  },
];
export const defaultSet = (): Prescription => ({
  kind: "work",
  reps: { kind: "fixed", count: 5 },
  rpe: { min: 8, max: 8 },
  load: { kind: "unspecified" },
  restSeconds: 120,
});
export function blankProgram(units: Unit = "kg"): ProgramDocument {
  return {
    schemaVersion: 1,
    name: "My training block",
    units,
    exercises: structuredClone(builtInExercises),
    weeks: [
      {
        week: 1,
        days: [
          {
            day: 1,
            name: "Strength A",
            blocks: [
              {
                kind: "straight",
                exercises: [
                  {
                    exerciseId: builtInExercises[0].id,
                    sets: [defaultSet(), defaultSet(), defaultSet()],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}
export const exampleProgram: ProgramDocument = {
  schemaVersion: 1,
  name: "Example strength block",
  units: "kg",
  source: "Illustrative import example, not a prescribed program",
  exercises: [
    ...builtInExercises,
    { id: "dumbbell-row", name: "Dumbbell row", velocityLift: null },
    { id: "push-up", name: "Push-up", velocityLift: null },
  ],
  weeks: [1, 2].map((week) => ({
    week,
    days: [
      {
        day: 1,
        name: "Lower strength",
        blocks: [
          {
            kind: "straight" as const,
            exercises: [
              {
                exerciseId: "barbell-back-squat",
                sets: Array.from({ length: 3 }, () => ({
                  ...defaultSet(),
                  load: {
                    kind: "percent1rm" as const,
                    percent: week === 1 ? 75 : 77.5,
                  },
                })),
              },
            ],
          },
        ],
      },
      {
        day: 3,
        name: "Upper strength",
        blocks: [
          {
            kind: "straight" as const,
            exercises: [
              {
                exerciseId: "barbell-bench-press",
                sets: [
                  {
                    ...defaultSet(),
                    load: { kind: "fixed" as const, weight: 40 },
                  },
                ],
              },
            ],
          },
          {
            kind: "superset" as const,
            name: "Accessories",
            roundRestSeconds: 90,
            exercises: [
              {
                exerciseId: "dumbbell-row",
                sets: [1, 2].map(() => ({
                  ...defaultSet(),
                  reps: { kind: "range" as const, min: 8, max: 12 },
                  load: { kind: "fixed" as const, weight: 20 },
                  restSeconds: 0,
                })),
              },
              {
                exerciseId: "push-up",
                sets: [1, 2].map(() => ({
                  ...defaultSet(),
                  reps: { kind: "amrap" as const },
                  load: { kind: "bodyweight" as const },
                  restSeconds: 0,
                })),
              },
            ],
          },
        ],
      },
      {
        day: 5,
        name: "Pull strength",
        blocks: [
          {
            kind: "straight" as const,
            exercises: [
              {
                exerciseId: "barbell-deadlift",
                sets: [
                  {
                    ...defaultSet(),
                    load: { kind: "percent1rm" as const, percent: 75 },
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  })),
};
