import { useState } from "react";
import { Dialog } from "../components/Dialog";
import { useWorkout } from "./context";
import { catalogEntries, exerciseSearch } from "./catalog";
import { exerciseSchema, type Exercise } from "./schema";
import { database } from "../storage";
export function ExercisePicker({
  onChoose,
  onClose,
  title = "Add exercises",
}: {
  onChoose: (exercise: Exercise) => void;
  onClose: () => void;
  title?: string;
}) {
  const ctx = useWorkout(),
    [query, setQuery] = useState(""),
    [equipment, setEquipment] = useState("all"),
    [limit, setLimit] = useState(50),
    [custom, setCustom] = useState(false),
    [name, setName] = useState("");
  const matches = exerciseSearch(ctx.exercises, query, equipment);
  return (
    <Dialog title={title} onClose={onClose} wide>
      <div className="picker-search">
        <input
          autoFocus
          type="search"
          aria-label="Search exercises"
          placeholder="Search exercise or muscle"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(50);
          }}
        />
        <select
          aria-label="Equipment"
          value={equipment}
          onChange={(e) => {
            setEquipment(e.target.value);
            setLimit(50);
          }}
        >
          <option value="all">All equipment</option>
          {Array.from(new Set(catalogEntries.map((r) => r.equipment)))
            .sort()
            .map((eq) => (
              <option key={eq} value={eq}>
                {eq}
              </option>
            ))}
        </select>
      </div>
      <p className="muted small-copy">
        {matches.length} exercises · available offline
      </p>
      <div className="exercise-results">
        {matches.slice(0, limit).map((e) => (
          <button key={e.id} onClick={() => onChoose(e)}>
            <strong>{e.name}</strong>
            <span>＋</span>
          </button>
        ))}
      </div>
      {matches.length > limit && (
        <button
          className="button small"
          onClick={() => setLimit((n) => n + 50)}
        >
          Show more
        </button>
      )}
      <button
        className="text-button"
        onClick={() => {
          setCustom(!custom);
          setName(query);
        }}
      >
        ＋ Custom exercise
      </button>
      {custom && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ctx.act(async () => {
              const id =
                "custom-" +
                name
                  .toLowerCase()
                  .normalize("NFKD")
                  .replace(/[^a-z0-9]+/g, "-")
                  .replace(/^-|-$/g, "");
              const found = ctx.exercises.find((x) => x.id === id);
              const entry = exerciseSchema.parse({
                id,
                name: name.trim(),
                velocityLift: null,
              });
              if (found && found.name !== entry.name)
                throw new Error(
                  "Use a different name for this exercise variant.",
                );
              await (await database()).put("exercises", entry);
              onChoose(entry);
              return entry;
            });
          }}
        >
          <label>
            Exercise name
            <input
              required
              maxLength={160}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button className="button primary">Add custom exercise</button>
        </form>
      )}
    </Dialog>
  );
}
