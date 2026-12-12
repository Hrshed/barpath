import { useState } from "react";
import { useWorkout } from "./context";
import { ProgramEditor } from "./ProgramEditor";
import { exampleProgram, parseProgram, type ProgramDocument } from "./schema";
import type { Program } from "./types";
import { activateProgram, deleteProgram, putProgram } from "./repository";
import {
  dateKey,
  fromKg,
  numberText,
  programConflicts,
  repTarget,
  resolvedLoad,
  rpeTarget,
} from "./logic";
import { Dialog } from "../components/Dialog";
import { download } from "../storage";
import { appUrl } from "../urls";

export function Plans() {
  const { programs, attempts, settings, exercises, act } = useWorkout();
  const [edit, setEdit] = useState<Program | "new" | null>(null),
    [preview, setPreview] = useState<ProgramDocument | null>(null),
    [view, setView] = useState<Program | null>(null),
    [activate, setActivate] = useState<Program | null>(null),
    [start, setStart] = useState(dateKey()),
    [remove, setRemove] = useState<Program | null>(null),
    [error, setError] = useState("");
  async function importFile(file?: File) {
    if (!file) return;
    try {
      if (file.size > 1_000_000)
        throw new Error("Programs must be smaller than 1 MB.");
      const parsed = parseProgram(JSON.parse(await file.text()));
      const conflicts = programConflicts(parsed.exercises, exercises);
      if (conflicts.length) throw new Error(conflicts.join("\n"));
      setError("");
      setPreview(parsed);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">MAKE ROOM FOR PROGRESS</p>
          <h1>Plans</h1>
          <p>Build a training block. Bring it to the gym.</p>
        </div>
        <button className="button primary" onClick={() => setEdit("new")}>
          + New program
        </button>
      </div>
      <section className="card import-card">
        <div>
          <h2>Bring your own program</h2>
          <p>
            Import a validated JSON file. Your existing workouts and tested 1RMs
            stay in place.
          </p>
          <div className="action-row">
            <a className="inline-link" href={appUrl("rule.md")} download>
              LLM conversion rules ↗
            </a>
            <a
              className="inline-link"
              href={appUrl("program.schema.json")}
              download
            >
              JSON schema ↗
            </a>
            <a
              className="inline-link"
              href={appUrl("program.example.json")}
              download
            >
              Example JSON ↗
            </a>
          </div>
        </div>
        <div className="action-row">
          <label className="button small file-button">
            Import JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                void importFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <button
            className="text-button"
            onClick={() => setPreview(structuredClone(exampleProgram))}
          >
            Preview example
          </button>
        </div>
      </section>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!programs.length && (
        <div className="empty-state">
          <h2>Your next block starts here.</h2>
          <p>Create a plan or import one using the format above.</p>
        </div>
      )}
      <div className="card-grid">
        {programs.map((p) => (
          <article className="card" key={p.id}>
            <p className="eyebrow">
              {p.active ? "ACTIVE PROGRAM" : "SAVED PROGRAM"} ·{" "}
              {p.document.units}
            </p>
            <h2>{p.document.name}</h2>
            <p>
              {p.document.weeks.length} weeks ·{" "}
              {p.document.weeks.reduce(
                (n, w) => n + w.days.filter((d) => d.blocks.length).length,
                0,
              )}{" "}
              training days
            </p>
            {p.startDate && (
              <p className="muted">Week 1, day 1: {p.startDate}</p>
            )}
            <div className="action-row">
              <button className="button small" onClick={() => setView(p)}>
                View targets
              </button>
              <button className="text-button" onClick={() => setEdit(p)}>
                Edit
              </button>
              <button
                className="text-button"
                onClick={() => {
                  setStart(p.startDate ?? dateKey());
                  setActivate(p);
                }}
              >
                {p.active ? "Change start" : "Activate"}
              </button>
            </div>
            <div className="action-row">
              <button
                className="text-button"
                onClick={() =>
                  void act(() =>
                    putProgram({
                      ...p.document,
                      name: p.document.name + " copy",
                    }),
                  )
                }
              >
                Duplicate
              </button>
              <button
                className="text-button"
                onClick={() =>
                  download(
                    "barpath-program.json",
                    JSON.stringify(p.document, null, 2),
                    "application/json",
                  )
                }
              >
                Export JSON
              </button>
              <button
                className="text-button danger-text"
                onClick={() => setRemove(p)}
              >
                Delete
              </button>
            </div>
          </article>
        ))}
      </div>
      {edit && (
        <Dialog
          title={edit === "new" ? "New program" : "Edit program"}
          wide
          onClose={() => setEdit(null)}
        >
          <ProgramEditor
            program={edit === "new" ? undefined : edit}
            onDone={() => setEdit(null)}
          />
        </Dialog>
      )}
      {preview && (
        <Dialog title="Import preview" wide onClose={() => setPreview(null)}>
          <ProgramPreview document={preview} />
          <p className="muted">
            Save as a new program. Activate it separately to choose its start
            date.
          </p>
          <button
            className="button primary"
            onClick={() =>
              void act(async () => {
                const saved = await putProgram(preview);
                setPreview(null);
                return saved;
              })
            }
          >
            Save new copy
          </button>
        </Dialog>
      )}
      {view && (
        <Dialog title={view.document.name} wide onClose={() => setView(null)}>
          <ProgramPreview document={view.document} />
        </Dialog>
      )}
      {activate && (
        <Dialog title="Activate program" onClose={() => setActivate(null)}>
          <p>
            Choose the date for week 1, day 1. This creates a fixed calendar;
            missed workouts can be started later or rescheduled. Your active
            workout keeps its existing targets.
          </p>
          <label>
            Start date
            <input
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <button
            className="button primary"
            onClick={() =>
              void act(async () => {
                await activateProgram(activate.id, start);
                setActivate(null);
                return true;
              })
            }
          >
            Activate {activate.document.name}
          </button>
        </Dialog>
      )}
      {remove && (
        <Dialog title="Delete program?" onClose={() => setRemove(null)}>
          <p>
            Remove {remove.document.name} from Plans? Saved workouts and tested
            1RMs will remain.
          </p>
          <div className="action-row">
            <button
              className="button danger"
              onClick={() =>
                void act(async () => {
                  await deleteProgram(remove.id);
                  setRemove(null);
                  return true;
                })
              }
            >
              Delete program
            </button>
            <button className="button small" onClick={() => setRemove(null)}>
              Keep program
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
function ProgramPreview({ document: p }: { document: ProgramDocument }) {
  const { attempts, settings } = useWorkout();
  return (
    <div className="program-preview">
      <h3>{p.name}</h3>
      <p>
        {p.units} · {p.weeks.length} weeks
      </p>
      {p.notes && <p className="preserve-lines">{p.notes}</p>}
      {p.source && <p className="muted">Source: {p.source}</p>}
      {p.weeks.map((w) => (
        <details key={w.week} className="preview-week">
          <summary>
            Week {w.week} · {w.days.filter((d) => d.blocks.length).length}{" "}
            sessions
          </summary>
          <h3>Week {w.week}</h3>
          {w.notes && <p>{w.notes}</p>}
          {w.days.map((d) => (
            <div key={d.day} className="preview-day">
              <h4>
                Day {d.day} · {d.name}
              </h4>
              {!d.blocks.length && <p>Rest day</p>}
              {d.notes && <p>{d.notes}</p>}
              {d.blocks.map((b, bi) => (
                <div key={bi}>
                  <p className="eyebrow">
                    {b.kind === "superset"
                      ? `SUPERSET · ${b.roundRestSeconds ?? settings.defaultRestSeconds}s ROUND REST`
                      : "STRAIGHT SETS"}{" "}
                    {b.name}
                  </p>
                  {b.exercises.map((e, ei) => (
                    <div key={ei}>
                      <strong>
                        {p.exercises.find((x) => x.id === e.exerciseId)?.name}
                      </strong>
                      {e.notes && <p>{e.notes}</p>}
                      {e.sets.map((s, si) => {
                        const load = resolvedLoad(
                          s,
                          e.exerciseId,
                          p.units,
                          attempts,
                          settings,
                        );
                        return (
                          <p className="muted" key={si}>
                            Set {si + 1} · {s.kind} · {repTarget(s)} reps ·{" "}
                            {s.load.kind === "percent1rm"
                              ? `${s.load.percent}% → `
                              : ""}
                            {s.load.kind === "bodyweight"
                              ? "bodyweight"
                              : load.rounded !== null
                                ? `${numberText(fromKg(load.rounded, settings.units))} ${settings.units}`
                                : s.load.kind === "percent1rm"
                                  ? "needs tested 1RM"
                                  : "enter load"}{" "}
                            · RPE {rpeTarget(s)} ·{" "}
                            {s.restSeconds ?? settings.defaultRestSeconds}s rest
                            {s.notes ? ` · ${s.notes}` : ""}
                          </p>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}
