import { exerciseLabel, tr } from "../i18n/index";
import { useState } from "react";
import { ExercisePicker } from "./ExercisePicker";
import { Dialog } from "../components/Dialog";
import { useWorkout } from "./context";
import { appendExercise } from "./repository";
import { bodyweightExercise } from "./catalog";
import type { Exercise } from "./schema";
import type { Workout } from "./types";
export function AddExercise({
  workout,
  onClose,
}: {
  workout: Workout;
  onClose: () => void;
}) {
  const ctx = useWorkout(),
    [exercise, setExercise] = useState<Exercise | null>(null),
    [count, setCount] = useState("3"),
    [reps, setReps] = useState("8"),
    [weight, setWeight] = useState(""),
    [bodyweight, setBodyweight] = useState(false);
  if (!exercise)
    return (
      <ExercisePicker
        onClose={onClose}
        onChoose={(e) => {
          setExercise(e);
          setBodyweight(bodyweightExercise(e.id));
        }}
      />
    );
  return (
    <Dialog title={exerciseLabel(exercise)} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ctx.act(async () => {
            const saved = await appendExercise(
              workout.id,
              exercise,
              Number(count),
              Number(reps),
              weight === "" ? null : Number(weight),
              bodyweight,
            );
            onClose();
            return saved;
          });
        }}
      >
        <div className="form-grid">
          <label>
            {tr("Sets") + " "}
            <input
              required
              min="1"
              max="30"
              type="number"
              inputMode="numeric"
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </label>
          <label>
            {tr("Reps") + " "}
            <input
              required
              min="1"
              max="1000"
              type="number"
              inputMode="numeric"
              value={reps}
              onChange={(e) => setReps(e.target.value)}
            />
          </label>
          <label>
            {tr("Load (")}
            {workout.units})
            <input
              min="0"
              step="any"
              type="number"
              inputMode="decimal"
              value={weight}
              placeholder={tr("Enter during set")}
              onChange={(e) => setWeight(e.target.value)}
            />
          </label>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={bodyweight}
            onChange={(e) => setBodyweight(e.target.checked)}
          />{" "}
          {tr("Bodyweight") + " "}
        </label>
        <p className="muted small-copy">
          {tr(
            "Total external load; for a pair of dumbbells, log the combined weight.",
          )}
        </p>
        <div className="action-row">
          <button className="button primary">{tr("Add exercise")}</button>
          <button
            type="button"
            className="text-button"
            onClick={() => setExercise(null)}
          >
            {tr("Choose another")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
