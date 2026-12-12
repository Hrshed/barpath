import { tr } from "../i18n/index";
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
      if (file.size > 1000000)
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
          <p className="eyebrow">{tr("MAKE ROOM FOR PROGRESS")}</p>
          <h1>{tr("Plans")}</h1>
          <p>{tr("Build a training block. Bring it to the gym.")}</p>
        </div>
        <button className="button primary" onClick={() => setEdit("new")}>
          {tr("+ New program")}
        </button>
      </div>
      <section className="card import-card">
        <div>
          <h2>{tr("Bring your own program")}</h2>
          <p>
            {tr(
              "Import a validated JSON file. Your existing workouts and tested 1RMs stay in place.",
            )}
          </p>
          <div className="action-row">
            <a className="inline-link" href={appUrl("rule.md")} download>
              {tr("LLM conversion rules \u2197")}
            </a>
            <a
              className="inline-link"
              href={appUrl("program.schema.json")}
              download
            >
              {tr("JSON schema \u2197")}
            </a>
            <a
              className="inline-link"
              href={appUrl("program.example.json")}
              download
            >
              {tr("Example JSON \u2197")}
            </a>
          </div>
        </div>
        <div className="action-row">
          <label className="button small file-button">
            {tr("Import JSON") + " "}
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
            {tr("Preview example")}
          </button>
        </div>
      </section>
      {error && (
        <p className="form-error" role="alert">
          {tr(error)}
        </p>
      )}
      {!programs.length && (
        <div className="empty-state">
          <h2>{tr("Your next block starts here.")}</h2>
          <p>{tr("Create a plan or import one using the format above.")}</p>
        </div>
      )}
      <div className="card-grid">
        {programs.map((p) => (
          <article className="card" key={p.id}>
            <p className="eyebrow">
              {tr("{{v0}} \u00B7 {{v1}}", {
                v0: p.active ? tr("ACTIVE PROGRAM") : tr("SAVED PROGRAM"),
                v1: p.document.units,
              })}
            </p>
            <h2>{p.document.name}</h2>
            <p>
              {tr("{{v0}} weeks \u00B7 {{v1}} training days", {
                v0: p.document.weeks.length,
                v1: p.document.weeks.reduce(
                  (n, w) => n + w.days.filter((d) => d.blocks.length).length,
                  0,
                ),
              })}
            </p>
            {p.startDate && (
              <p className="muted">
                {tr("Week 1, day 1: {{v0}}", { v0: p.startDate })}
              </p>
            )}
            <div className="action-row">
              <button className="button small" onClick={() => setView(p)}>
                {tr("View targets")}
              </button>
              <button className="text-button" onClick={() => setEdit(p)}>
                {tr("Edit")}
              </button>
              <button
                className="text-button"
                onClick={() => {
                  setStart(p.startDate ?? dateKey());
                  setActivate(p);
                }}
              >
                {p.active ? tr("Change start") : tr("Activate")}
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
                {tr("Duplicate")}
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
                {tr("Export JSON")}
              </button>
              <button
                className="text-button danger-text"
                onClick={() => setRemove(p)}
              >
                {tr("Delete")}
              </button>
            </div>
          </article>
        ))}
      </div>
      {edit && (
        <Dialog
          title={edit === "new" ? tr("New program") : tr("Edit program")}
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
        <Dialog
          title={tr("Import preview")}
          wide
          onClose={() => setPreview(null)}
        >
          <ProgramPreview document={preview} />
          <p className="muted">
            {tr(
              "Save as a new program. Activate it separately to choose its start date.",
            )}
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
            {tr("Save new copy")}
          </button>
        </Dialog>
      )}
      {view && (
        <Dialog title={view.document.name} wide onClose={() => setView(null)}>
          <ProgramPreview document={view.document} />
        </Dialog>
      )}
      {activate && (
        <Dialog
          title={tr("Activate program")}
          onClose={() => setActivate(null)}
        >
          <p>
            {tr(
              "Choose the date for week 1, day 1. This creates a fixed calendar; missed workouts can be started later or rescheduled. Your active workout keeps its existing targets.",
            )}
          </p>
          <label>
            {tr("Start date") + " "}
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
            {tr("Activate {{v0}}", { v0: activate.document.name })}
          </button>
        </Dialog>
      )}
      {remove && (
        <Dialog title={tr("Delete program?")} onClose={() => setRemove(null)}>
          <p>
            {tr(
              "Remove {{v0}} from Plans? Saved workouts and tested 1RMs will remain.",
              { v0: remove.document.name },
            )}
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
              {tr("Delete program")}
            </button>
            <button className="button small" onClick={() => setRemove(null)}>
              {tr("Keep program")}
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
        {tr("{{v0}} \u00B7 {{v1}} weeks", { v0: p.units, v1: p.weeks.length })}
      </p>
      {p.notes && <p className="preserve-lines">{p.notes}</p>}
      {p.source && (
        <p className="muted">{tr("Source: {{v0}}", { v0: p.source })}</p>
      )}
      {p.weeks.map((w) => (
        <details key={w.week} className="preview-week">
          <summary>
            {tr("Week {{v0}} \u00B7 {{v1}} sessions", {
              v0: w.week,
              v1: w.days.filter((d) => d.blocks.length).length,
            })}
          </summary>
          <h3>{tr("Week {{v0}}", { v0: w.week })}</h3>
          {w.notes && <p>{w.notes}</p>}
          {w.days.map((d) => (
            <div key={d.day} className="preview-day">
              <h4>
                {tr("Day {{v0}} \u00B7 {{v1}}", { v0: d.day, v1: d.name })}
              </h4>
              {!d.blocks.length && <p>{tr("Rest day")}</p>}
              {d.notes && <p>{d.notes}</p>}
              {d.blocks.map((b, bi) => (
                <div key={bi}>
                  <p className="eyebrow">
                    {tr("{{v0}} {{v1}}", {
                      v0:
                        b.kind === "superset"
                          ? tr("SUPERSET \u00B7 {{v0}}s ROUND REST", {
                              v0:
                                b.roundRestSeconds ??
                                settings.defaultRestSeconds,
                            })
                          : tr("STRAIGHT SETS"),
                      v1: b.name,
                    })}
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
                            {tr(
                              "Set {{v0}} \u00B7 {{v1}} \u00B7 {{v2}} reps \u00B7 {{v3}}{{v4}} \u00B7 RPE {{v5}} \u00B7 {{v6}}s rest {{v7}}",
                              {
                                v0: si + 1,
                                v1: s.kind,
                                v2: repTarget(s),
                                v3:
                                  s.load.kind === "percent1rm"
                                    ? tr("{{v0}}% \u2192 ", {
                                        v0: s.load.percent,
                                      })
                                    : "",
                                v4:
                                  s.load.kind === "bodyweight"
                                    ? tr("bodyweight")
                                    : load.rounded !== null
                                      ? tr("{{v0}} {{v1}}", {
                                          v0: numberText(
                                            fromKg(
                                              load.rounded,
                                              settings.units,
                                            ),
                                          ),
                                          v1: settings.units,
                                        })
                                      : s.load.kind === "percent1rm"
                                        ? tr("needs tested 1RM")
                                        : tr("enter load"),
                                v5: rpeTarget(s),
                                v6:
                                  s.restSeconds ?? settings.defaultRestSeconds,
                                v7: s.notes
                                  ? tr(" \u00B7 {{v0}}", { v0: s.notes })
                                  : "",
                              },
                            )}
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
