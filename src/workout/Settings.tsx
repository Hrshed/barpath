import { locale, tr } from "../i18n/index";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useWorkout } from "./context";
import { putSettings } from "./repository";
import type { Settings as Preferences } from "./types";
import { appUrl, repositoryUrl } from "../urls";
import { database, download } from "../storage";
import { RecordingPlayer } from "../components/RecordingPlayer";
export function Settings() {
  const ctx = useWorkout(),
    [form, setForm] = useState(ctx.settings),
    [saved, setSaved] = useState(false),
    [storage, setStorage] = useState<StorageEstimate | null>(null),
    [persistent, setPersistent] = useState<boolean | null>(null);
  const change = (patch: Partial<Preferences>) => {
    setForm({ ...form, ...patch });
    setSaved(false);
  };
  useEffect(() => {
    void navigator.storage
      ?.estimate()
      .then(setStorage)
      .catch(() => {});
    void navigator.storage
      ?.persisted?.()
      .then(setPersistent)
      .catch(() => {});
  }, [ctx.recordings.length]);
  async function exportData() {
    const db = await database();
    const sessions = await db.getAll("sessions"),
      validation = await db.getAll("validation");
    download(
      "barpath-metrics-backup.json",
      JSON.stringify(
        {
          schemaVersion: 1,
          exportedAt: new Date().toISOString(),
          programs: ctx.programs,
          workouts: ctx.workouts,
          attempts: ctx.attempts,
          exercises: ctx.exercises,
          settings: ctx.settings,
          recordings: ctx.recordings,
          sessions,
          validation,
        },
        null,
        2,
      ),
      "application/json",
    );
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{tr("YOUR PHONE. YOUR TRAINING.")}</p>
          <h1>{tr("Settings")}</h1>
          <p>{tr("Local preferences and storage.")}</p>
        </div>
      </div>
      <section className="card">
        <h2>{tr("Training preferences")}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ctx.act(async () => {
              await putSettings(form);
              setSaved(true);
              return true;
            });
          }}
        >
          <div className="form-grid">
            <label>
              {tr("Language")}
              <select
                aria-label={tr("Language")}
                value={form.language ?? "auto"}
                onChange={(e) => {
                  const language = e.target.value as Preferences["language"];
                  const next = { ...ctx.settings, language };
                  setForm((f) => ({ ...f, language }));
                  void ctx.act(() => putSettings(next));
                }}
              >
                <option value="auto">{tr("Device default")}</option>
                <option value="en">English</option>
                <option value="de">Deutsch</option>
                <option value="tr">Türkçe</option>
                <option value="zh">中文</option>
              </select>
            </label>
            <label>
              {tr("Display units") + " "}
              <select
                value={form.units}
                onChange={(e) =>
                  change({
                    units: e.target.value as Preferences["units"],
                    increment: e.target.value === "kg" ? 2.5 : 5,
                  })
                }
              >
                <option value="kg">{tr("kg")}</option>
                <option value="lb">{tr("lb")}</option>
              </select>
            </label>
            <label>
              {tr("Percentage load increment (")}
              {form.units})
              <input
                type="number"
                min="0.01"
                step="any"
                value={form.increment}
                onChange={(e) => change({ increment: Number(e.target.value) })}
              />
            </label>
            <label>
              {tr("Default rest (seconds)") + " "}
              <input
                type="number"
                min="0"
                max="3600"
                value={form.defaultRestSeconds}
                onChange={(e) =>
                  change({ defaultRestSeconds: Number(e.target.value) })
                }
              />
            </label>
            <label>
              {tr("Video recording") + " "}
              <select
                value={form.videoPolicy}
                onChange={(e) =>
                  change({
                    videoPolicy: e.target.value as Preferences["videoPolicy"],
                  })
                }
              >
                <option value="ask">{tr("Ask before each camera set")}</option>
                <option value="never">{tr("Metrics only by default")}</option>
                <option value="always">
                  {tr("Save video with camera sets")}
                </option>
              </select>
            </label>
            <label>
              {tr("Camera profile") + " "}
              <select
                value={form.cameraPreset}
                onChange={(e) =>
                  change({
                    cameraPreset: e.target.value as Preferences["cameraPreset"],
                  })
                }
              >
                <option value="iphone17">
                  {tr("iPhone 17 main camera (26 mm)")}
                </option>
                <option value="iphone17pro">
                  {tr("iPhone 17 Pro main camera (24 mm)")}
                </option>
                <option value="auto">{tr("Other / browser estimate")}</option>
              </select>
            </label>
          </div>
          <label className="check-label">
            <input
              type="checkbox"
              checked={form.restSound}
              onChange={(e) => change({ restSound: e.target.checked })}
            />{" "}
            {tr("Rest timer sound") + " "}
          </label>
          <p className="muted">
            {tr(
              "Rest timers use the clock and survive reopening the app. iPhone background sound is best effort; the timer catches up when you return.",
            )}
          </p>
          <div className="action-row">
            <button className="button primary" type="submit">
              {tr("Save preferences")}
            </button>
            {saved && (
              <span role="status">{tr("Preferences saved \u2713")}</span>
            )}
          </div>
        </form>
      </section>
      <section className="card">
        <h2>{tr("On-device storage")}</h2>
        <p>
          {tr(
            "Workouts, captures, and videos stay in this browser on this phone. Clearing website data removes them. Download videos you want to keep.",
          )}
        </p>
        {storage && (
          <p className="muted">
            {tr("{{v0}} MB used \u00B7 {{v1}} GB browser allowance {{v2}}", {
              v0: ((storage.usage ?? 0) / 1048576).toFixed(1),
              v1: ((storage.quota ?? 0) / 1073741824).toFixed(1),
              v2:
                persistent !== null
                  ? tr(" \u00B7 {{v0}}", {
                      v0: persistent
                        ? "persistent storage granted"
                        : "storage managed by browser",
                    })
                  : "",
            })}
          </p>
        )}
        <div className="action-row">
          <button
            className="button small"
            onClick={() => void ctx.act(exportData)}
          >
            {tr("Export all metrics & plans")}
          </button>
          <button
            className="text-button"
            onClick={() =>
              void navigator.storage
                ?.persist?.()
                .then(async (granted) => {
                  setPersistent(granted);
                  if (!granted)
                    ctx.setError(
                      "The browser did not grant persistent storage. You can still use the app and download backups.",
                    );
                })
                .catch((e) => ctx.setError(String(e)))
            }
          >
            {tr("Request persistent storage")}
          </button>
        </div>
        <p className="muted small-copy">
          {tr(
            "Metrics backup excludes video bytes. Download videos individually below or in History. Keep the app installed for the best offline experience.",
          )}
        </p>
        <details>
          <summary>
            {tr("Manage saved videos ({{v0}})", { v0: ctx.recordings.length })}
          </summary>
          {ctx.recordings.map((r) => (
            <details className="card" key={r.id}>
              <summary>
                {tr("{{v0}} \u00B7 {{v1}} MB", {
                  v0: new Date(r.createdAt).toLocaleString(locale()),
                  v1: (r.bytes / 1048576).toFixed(1),
                })}
              </summary>
              <RecordingPlayer recording={r} />
            </details>
          ))}
        </details>
      </section>
      <section className="card">
        <h2>{tr("Velocity & program tools")}</h2>
        <p>
          {tr(
            "The current estimator uses camera tracking and motion sensors. It needs real-device validation. Estimated RPE is a rough velocity-loss heuristic and is stored with its method, inputs, and confidence.",
          )}
        </p>
        <div className="action-row">
          <Link className="inline-link" to="/measure">
            {tr("Velocity & calibration lab \u2197")}
          </Link>
          <Link className="inline-link" to="/progress/1rm">
            {tr("Tested 1RMs \u2197")}
          </Link>
          <a className="inline-link" href={appUrl("rule.md")} download>
            {tr("Program conversion rules \u2197")}
          </a>
          <a className="inline-link" href={repositoryUrl}>
            {tr("Source & attribution \u2197")}
          </a>
        </div>
      </section>
    </>
  );
}
