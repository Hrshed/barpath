import { exerciseLabel, tr } from "../i18n/index";
import { ExercisePicker } from "./ExercisePicker";
import { useState } from "react";
import {
  useFieldArray,
  useForm,
  type FieldPath,
  type UseFormReturn,
} from "react-hook-form";
import {
  blankProgram,
  defaultSet,
  parseProgram,
  type ProgramDocument,
  type Prescription,
  type Unit,
} from "./schema";
import { focusName } from "./rotation";
import { fromKg, toKg } from "./logic";
import type { Program } from "./types";
import { useWorkout } from "./context";
import { putProgram } from "./repository";
type Form = UseFormReturn<ProgramDocument>;
function SetEditor({
  form,
  path,
  index,
  onRemove,
}: {
  form: Form;
  path: string;
  index: number;
  onRemove: () => void;
}) {
  const { watch } = form;
  // RHF's path recursion stops before these deeply nested set fields.
  const register = (
    name: string,
    options?: {
      valueAsNumber?: boolean;
    },
  ) => form.register(name as FieldPath<ProgramDocument>, options);
  const setValue = (name: string, value: unknown) =>
    form.setValue(name as FieldPath<ProgramDocument>, value as never);
  // Paths are assembled from validated array positions; the schema validates the submitted document.
  const p =
    path as `weeks.${number}.days.${number}.blocks.${number}.exercises.${number}.sets.${number}`;
  const s = watch(p) as Prescription;
  return (
    <div className="prescription-editor">
      <div className="row-between">
        <strong>{tr("Set {{v0}}", { v0: index + 1 })}</strong>
        <button
          type="button"
          className="text-button danger-text"
          onClick={onRemove}
        >
          {tr("Remove set")}
        </button>
      </div>
      <div className="form-grid">
        <label>
          {tr("Set type") + " "}
          <select {...register(`${p}.kind`)}>
            <option value="work">{tr("Work")}</option>
            <option value="warmup">{tr("Warm-up")}</option>
            <option value="test">{tr("1RM test")}</option>
          </select>
        </label>
        <label>
          {tr("Rep target") + " "}
          <select
            value={s.reps.kind}
            onChange={(e) =>
              setValue(
                `${p}.reps`,
                e.target.value === "fixed"
                  ? { kind: "fixed", count: 5 }
                  : e.target.value === "range"
                    ? { kind: "range", min: 8, max: 12 }
                    : { kind: "amrap" },
              )
            }
          >
            <option value="fixed">{tr("Fixed")}</option>
            <option value="range">{tr("Range")}</option>
            <option value="amrap">{tr("AMRAP")}</option>
          </select>
        </label>
        {s.reps.kind === "fixed" && (
          <label>
            {tr("Reps") + " "}
            <input
              type="number"
              min="1"
              max="1000"
              {...register(`${p}.reps.count`, { valueAsNumber: true })}
            />
          </label>
        )}
        {s.reps.kind === "range" && (
          <>
            <label>
              {tr("Minimum reps") + " "}
              <input
                type="number"
                min="1"
                {...register(`${p}.reps.min`, { valueAsNumber: true })}
              />
            </label>
            <label>
              {tr("Maximum reps") + " "}
              <input
                type="number"
                min="1"
                {...register(`${p}.reps.max`, { valueAsNumber: true })}
              />
            </label>
          </>
        )}
        {s.reps.kind === "amrap" && (
          <label>
            {tr("AMRAP cap (optional)") + " "}
            <input
              type="number"
              min="1"
              value={s.reps.cap ?? ""}
              onChange={(e) =>
                setValue(`${p}.reps`, {
                  kind: "amrap",
                  cap: e.target.value ? Number(e.target.value) : null,
                })
              }
            />
          </label>
        )}
        <label>
          {tr("Load target") + " "}
          <select
            value={s.load.kind}
            onChange={(e) =>
              setValue(
                `${p}.load`,
                e.target.value === "fixed"
                  ? { kind: "fixed", weight: 0 }
                  : e.target.value === "percent1rm"
                    ? { kind: "percent1rm", percent: 75 }
                    : e.target.value === "bodyweight"
                      ? { kind: "bodyweight" }
                      : { kind: "unspecified" },
              )
            }
          >
            <option value="unspecified">{tr("Enter during workout")}</option>
            <option value="fixed">{tr("Fixed weight")}</option>
            <option value="percent1rm">{tr("% of tested 1RM")}</option>
            <option value="bodyweight">{tr("Bodyweight")}</option>
          </select>
        </label>
        {s.load.kind === "fixed" && (
          <label>
            {tr("Total external weight (")}
            {watch("units")})
            <input
              type="number"
              min="0"
              step="any"
              {...register(`${p}.load.weight`, { valueAsNumber: true })}
            />
          </label>
        )}
        {s.load.kind === "percent1rm" && (
          <>
            <label>
              {tr("Percent of 1RM") + " "}
              <input
                type="number"
                min="0.1"
                max="150"
                step="any"
                {...register(`${p}.load.percent`, { valueAsNumber: true })}
              />
            </label>
            <label>
              {tr("1RM reference") + " "}
              <select
                value={s.load.referenceExerciseId ?? ""}
                onChange={(e) =>
                  setValue(`${p}.load`, {
                    ...(s.load as Extract<
                      Prescription["load"],
                      {
                        kind: "percent1rm";
                      }
                    >),
                    referenceExerciseId: e.target.value || undefined,
                  })
                }
              >
                <option value="">{tr("This exercise")}</option>
                {watch("exercises").map((e) => (
                  <option key={e.id} value={e.id}>
                    {exerciseLabel(e)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label>
          {tr("RPE target") + " "}
          <select
            value={s.rpe ? "yes" : "no"}
            onChange={(e) =>
              setValue(
                `${p}.rpe`,
                e.target.value === "yes" ? { min: 8, max: 8 } : null,
              )
            }
          >
            <option value="no">{tr("None")}</option>
            <option value="yes">{tr("Set a target")}</option>
          </select>
        </label>
        {s.rpe && (
          <>
            <label>
              {tr("RPE minimum") + " "}
              <input
                type="number"
                min="1"
                max="10"
                step="0.5"
                {...register(`${p}.rpe.min`, { valueAsNumber: true })}
              />
            </label>
            <label>
              {tr("RPE maximum") + " "}
              <input
                type="number"
                min="1"
                max="10"
                step="0.5"
                {...register(`${p}.rpe.max`, { valueAsNumber: true })}
              />
            </label>
          </>
        )}
        <label>
          {tr("Rest seconds (blank = default)") + " "}
          <input
            type="number"
            min="0"
            max="3600"
            value={s.restSeconds ?? ""}
            onChange={(e) =>
              setValue(
                `${p}.restSeconds`,
                e.target.value === "" ? null : Number(e.target.value),
              )
            }
          />
        </label>
      </div>
      <label>
        {tr("Set notes") + " "}
        <input {...register(`${p}.notes`)} />
      </label>
    </div>
  );
}
function DayEditor({ form, wi, di }: { form: Form; wi: number; di: number }) {
  const { register, watch, setValue } = form;
  const p = `weeks.${wi}.days.${di}` as const,
    d = watch(p),
    catalog = watch("exercises");
  const changeBlocks = (blocks: typeof d.blocks) =>
    setValue(`${p}.blocks`, blocks);
  const moveBlock = (bi: number, delta: number) => {
    const blocks = structuredClone(d.blocks);
    [blocks[bi], blocks[bi + delta]] = [blocks[bi + delta], blocks[bi]];
    changeBlocks(blocks);
  };
  return (
    <section className="editor-day">
      <label>
        {tr("Emphasis (optional)")}
        <input {...register(`${p}.emphasis`)} />
      </label>
      <label>
        {tr("Session group (optional)") + " "}
        <input
          {...register(`${p}.focus`)}
          placeholder={tr("No automatic grouping")}
        />
      </label>
      <div className="form-grid">
        <label>
          {tr("Program day") + " "}
          <select {...register(`${p}.day`, { valueAsNumber: true })}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {tr("Day {{v0}}", { v0: n })}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr("Workout name") + " "}
          <input {...register(`${p}.name`)} />
        </label>
      </div>
      <label>
        {tr("Day notes") + " "}
        <input {...register(`${p}.notes`)} />
      </label>
      {!d.blocks.length && (
        <p className="muted">
          {tr("Rest day. Add an exercise to make this a training day.")}
        </p>
      )}
      {d.blocks.map((b, bi) => {
        const bp = `${p}.blocks.${bi}` as const;
        return (
          <div className="editor-block" key={bi}>
            <div className="row-between">
              <h3>
                {tr("{{v0}} {{v1}}", {
                  v0: b.kind === "superset" ? tr("Superset") : tr("Exercise"),
                  v1: bi + 1,
                })}
              </h3>
              <div className="action-row">
                <button
                  type="button"
                  className="text-button"
                  disabled={!bi}
                  onClick={() => moveBlock(bi, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={bi === d.blocks.length - 1}
                  onClick={() => moveBlock(bi, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="text-button danger-text"
                  onClick={() =>
                    changeBlocks(d.blocks.filter((_, i) => i !== bi))
                  }
                >
                  {tr("Remove block")}
                </button>
              </div>
            </div>
            {b.kind === "superset" && (
              <>
                <label>
                  {tr("Superset name") + " "}
                  <input {...register(`${bp}.name`)} />
                </label>
                <label>
                  {tr("Rest after each round (seconds)") + " "}
                  <input
                    type="number"
                    min="0"
                    max="3600"
                    value={b.roundRestSeconds ?? ""}
                    onChange={(e) =>
                      setValue(
                        `${bp}.roundRestSeconds`,
                        e.target.value === "" ? null : Number(e.target.value),
                      )
                    }
                  />
                </label>
                <p className="muted">
                  {tr(
                    "Sets alternate between exercises. Rest starts when the round is complete.",
                  )}
                </p>
              </>
            )}
            {b.exercises.map((e, ei) => {
              const ep = `${bp}.exercises.${ei}` as const;
              return (
                <div className="editor-exercise" key={ei}>
                  <label>
                    {tr("Exercise") + " "}
                    <select {...register(`${ep}.exerciseId`)}>
                      {catalog.map((x) => (
                        <option key={x.id} value={x.id}>
                          {exerciseLabel(x)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tr("Exercise notes") + " "}
                    <input {...register(`${ep}.notes`)} />
                  </label>
                  {e.sets.map((_, si) => (
                    <SetEditor
                      key={si}
                      form={form}
                      path={`${ep}.sets.${si}`}
                      index={si}
                      onRemove={() =>
                        setValue(
                          `${ep}.sets`,
                          e.sets.filter((_, i) => i !== si),
                        )
                      }
                    />
                  ))}
                  <div className="action-row">
                    <button
                      type="button"
                      className="button small"
                      onClick={() =>
                        setValue(`${ep}.sets`, [
                          ...e.sets,
                          structuredClone(e.sets.at(-1) ?? defaultSet()),
                        ])
                      }
                    >
                      {tr("+ Set")}
                    </button>
                    {b.kind === "superset" && b.exercises.length > 2 && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          setValue(
                            `${bp}.exercises`,
                            b.exercises.filter((_, i) => i !== ei),
                          )
                        }
                      >
                        {tr("Remove exercise")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {b.kind === "superset" && (
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  setValue(`${bp}.exercises`, [
                    ...b.exercises,
                    { exerciseId: catalog[0].id, sets: [defaultSet()] },
                  ])
                }
              >
                {tr("+ Exercise in superset")}
              </button>
            )}
            <label>
              {tr("Block notes") + " "}
              <input {...register(`${bp}.notes`)} />
            </label>
          </div>
        );
      })}
      <div className="action-row">
        <button
          type="button"
          className="button small"
          onClick={() =>
            changeBlocks([
              ...d.blocks,
              {
                kind: "straight",
                exercises: [
                  { exerciseId: catalog[0].id, sets: [defaultSet()] },
                ],
              },
            ])
          }
        >
          {tr("+ Exercise")}
        </button>
        <button
          type="button"
          className="button small"
          onClick={() =>
            changeBlocks([
              ...d.blocks,
              {
                kind: "superset",
                roundRestSeconds: 90,
                exercises: [
                  { exerciseId: catalog[0].id, sets: [defaultSet()] },
                  {
                    exerciseId: catalog[1]?.id ?? catalog[0].id,
                    sets: [defaultSet()],
                  },
                ],
              },
            ])
          }
        >
          {tr("+ Superset")}
        </button>
      </div>
    </section>
  );
}
export function ProgramEditor({
  program,
  initial,
  onDone,
}: {
  program?: Program;
  initial?: ProgramDocument;
  onDone: () => void;
}) {
  const { settings, exercises, act } = useWorkout();
  const form = useForm<ProgramDocument>({
    defaultValues: structuredClone(
      program?.document ?? initial ?? blankProgram(settings.units),
    ),
  });
  const { register, watch, setValue, control } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "weeks" });
  const [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [custom, setCustom] = useState(""),
    [picking, setPicking] = useState(false),
    [variant, setVariant] = useState("");
  function addExercise() {
    const name = custom.trim(),
      id =
        variant.trim() ||
        name
          .toLowerCase()
          .normalize("NFKD")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
    if (!name || !id || watch("exercises").some((e) => e.id === id)) {
      setError("Enter a name and a unique exercise ID.");
      return;
    }
    const previous = exercises.find((e) => e.id === id);
    if (previous && previous.name !== name) {
      setError(
        `The ID ${id} is already used by ${previous.name}. Use a distinct ID for this variant.`,
      );
      return;
    }
    setValue("exercises", [
      ...watch("exercises"),
      { id, name, velocityLift: null },
    ]);
    setCustom("");
    setVariant("");
    setError("");
  }
  async function save(value: ProgramDocument) {
    setError("");
    setSaving(true);
    try {
      const normalized = structuredClone(value);
      for (const w of normalized.weeks)
        if (w.quota)
          w.quota = Array.from(
            new Set(w.days.filter((d) => d.blocks.length).map(focusName)),
          ).map((focus) => ({
            focus:
              w.days
                .find((d) => d.blocks.length && focusName(d) === focus)
                ?.focus?.trim() ||
              w.days.find((d) => d.blocks.length && focusName(d) === focus)!
                .name,
            sessions: w.days.filter(
              (d) => d.blocks.length && focusName(d) === focus,
            ).length,
          }));
      const parsed = parseProgram(normalized);
      const saved = await act(() => putProgram(parsed, program));
      if (saved) onDone();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="program-editor" onSubmit={form.handleSubmit(save)}>
      <div className="form-grid">
        <label>
          {tr("Program name") + " "}
          <input {...register("name")} required maxLength={160} />
        </label>
        <label>
          {tr("Program units") + " "}
          <select
            value={watch("units")}
            onChange={(e) => {
              const old = watch("units"),
                unit = e.target.value as Unit;
              const weeks = structuredClone(watch("weeks"));
              for (const w of weeks)
                for (const d of w.days)
                  for (const b of d.blocks)
                    for (const x of b.exercises)
                      for (const s of x.sets)
                        if (s.load.kind === "fixed")
                          s.load.weight = Number(
                            fromKg(toKg(s.load.weight, old), unit).toFixed(4),
                          );
              setValue("weeks", weeks);
              setValue("units", unit);
            }}
          >
            <option value="kg">{tr("kg")}</option>
            <option value="lb">{tr("lb")}</option>
          </select>
        </label>
      </div>
      <label>
        {tr("Program structure (optional)")}
        <input {...register("trainingStyle")} />
      </label>
      <label>
        {tr("Program notes") + " "}
        <textarea {...register("notes")} />
      </label>
      <details className="card">
        <summary>{tr("Exercise catalog \u00B7 add a variant")}</summary>
        <button
          type="button"
          className="button small"
          onClick={() => setPicking(true)}
        >
          {tr("Browse exercise library")}
        </button>
        {picking && (
          <ExercisePicker
            onClose={() => setPicking(false)}
            onChoose={(e) => {
              if (!watch("exercises").some((x) => x.id === e.id))
                setValue("exercises", [...watch("exercises"), e]);
              setPicking(false);
            }}
          />
        )}
        <p className="muted">
          {tr(
            "Keep separate IDs for each movement variant. Additional exercises use manual logging or video only.",
          )}
        </p>
        <div className="form-grid">
          <label>
            {tr("Exercise name") + " "}
            <input value={custom} onChange={(e) => setCustom(e.target.value)} />
          </label>
          <label>
            {tr("Stable ID (optional)") + " "}
            <input
              value={variant}
              onChange={(e) => setVariant(e.target.value)}
              placeholder={tr("e.g. paused-back-squat")}
            />
          </label>
        </div>
        <button type="button" className="button small" onClick={addExercise}>
          {tr("Add to catalog")}
        </button>
      </details>
      <p className="muted">
        {tr(
          "Day 1 is your program start date, not necessarily Monday. Empty or omitted days are rest days. Fixed weights are total external load. Rest is in seconds.",
        )}
      </p>
      {fields.map((field, wi) => {
        const w = watch(`weeks.${wi}`);
        return (
          <details className="card editor-week" key={field.id} open={wi === 0}>
            <summary>
              {tr("Week {{v0}} \u00B7 {{v1}} planned days", {
                v0: w.week,
                v1: w.days.length,
              })}
            </summary>
            <div className="action-row">
              <label>
                {tr("Week number") + " "}
                <input
                  type="number"
                  min="1"
                  max="104"
                  {...register(`weeks.${wi}.week`, { valueAsNumber: true })}
                />
              </label>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  append({
                    ...structuredClone(w),
                    week: Math.max(...watch("weeks").map((x) => x.week)) + 1,
                  })
                }
              >
                {tr("Duplicate week")}
              </button>
              <button
                type="button"
                className="text-button danger-text"
                disabled={fields.length === 1}
                onClick={() => remove(wi)}
              >
                {tr("Remove week")}
              </button>
            </div>
            {w.days.map((_, di) => (
              <details key={di} className="day-detail" open={di === 0}>
                <summary>
                  {tr("Day {{v0}} \u00B7 {{v1}}", {
                    v0: w.days[di].day,
                    v1: w.days[di].name,
                  })}
                </summary>
                <DayEditor form={form} wi={wi} di={di} />
                <button
                  type="button"
                  className="text-button danger-text"
                  onClick={() =>
                    setValue(
                      `weeks.${wi}.days`,
                      w.days.filter((_, i) => i !== di),
                    )
                  }
                >
                  {tr("Remove day")}
                </button>
              </details>
            ))}
            <button
              type="button"
              className="button small"
              disabled={w.days.length >= 7}
              onClick={() => {
                const day = [1, 2, 3, 4, 5, 6, 7].find(
                  (n) => !w.days.some((d) => d.day === n),
                );
                if (day)
                  setValue(`weeks.${wi}.days`, [
                    ...w.days,
                    { day, name: "Training day", blocks: [] },
                  ]);
              }}
            >
              {tr("+ Day")}
            </button>
            <label>
              {tr("Week notes") + " "}
              <input {...register(`weeks.${wi}.notes`)} />
            </label>
          </details>
        );
      })}
      <button
        type="button"
        className="button small"
        onClick={() =>
          append({
            week: Math.max(...watch("weeks").map((w) => w.week)) + 1,
            days: [{ day: 1, name: "Rest day", blocks: [] }],
          })
        }
      >
        {tr("+ Week")}
      </button>
      {error && (
        <p className="form-error" role="alert">
          {tr(error)}
        </p>
      )}
      <div className="editor-save action-row">
        <button className="button primary" disabled={saving} type="submit">
          {saving ? tr("Saving\u2026") : tr("Save program")}
        </button>
        <button className="text-button" type="button" onClick={onDone}>
          {tr("Close editor")}
        </button>
      </div>
    </form>
  );
}
