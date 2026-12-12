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
          <p className="eyebrow">YOUR PHONE. YOUR TRAINING.</p>
          <h1>Settings</h1>
          <p>Local preferences and storage.</p>
        </div>
      </div>
      <section className="card">
        <h2>Training preferences</h2>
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
              Display units
              <select
                value={form.units}
                onChange={(e) =>
                  change({
                    units: e.target.value as Preferences["units"],
                    increment: e.target.value === "kg" ? 2.5 : 5,
                  })
                }
              >
                <option value="kg">kg</option>
                <option value="lb">lb</option>
              </select>
            </label>
            <label>
              Percentage load increment ({form.units})
              <input
                type="number"
                min="0.01"
                step="any"
                value={form.increment}
                onChange={(e) => change({ increment: Number(e.target.value) })}
              />
            </label>
            <label>
              Default rest (seconds)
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
              Video recording
              <select
                value={form.videoPolicy}
                onChange={(e) =>
                  change({
                    videoPolicy: e.target.value as Preferences["videoPolicy"],
                  })
                }
              >
                <option value="ask">Ask before each camera set</option>
                <option value="never">Metrics only by default</option>
                <option value="always">Save video with camera sets</option>
              </select>
            </label>
            <label>
              Camera profile
              <select
                value={form.cameraPreset}
                onChange={(e) =>
                  change({
                    cameraPreset: e.target.value as Preferences["cameraPreset"],
                  })
                }
              >
                <option value="iphone17">iPhone 17 main camera (26 mm)</option>
                <option value="iphone17pro">
                  iPhone 17 Pro main camera (24 mm)
                </option>
                <option value="auto">Other / browser estimate</option>
              </select>
            </label>
          </div>
          <label className="check-label">
            <input
              type="checkbox"
              checked={form.restSound}
              onChange={(e) => change({ restSound: e.target.checked })}
            />{" "}
            Rest timer sound
          </label>
          <p className="muted">
            Rest timers use the clock and survive reopening the app. iPhone
            background sound is best effort; the timer catches up when you
            return.
          </p>
          <div className="action-row">
            <button className="button primary" type="submit">
              Save preferences
            </button>
            {saved && <span role="status">Preferences saved ✓</span>}
          </div>
        </form>
      </section>
      <section className="card">
        <h2>On-device storage</h2>
        <p>
          Workouts, captures, and videos stay in this browser on this phone.
          Clearing website data removes them. Download videos you want to keep.
        </p>
        {storage && (
          <p className="muted">
            {((storage.usage ?? 0) / 1048576).toFixed(1)} MB used ·{" "}
            {((storage.quota ?? 0) / 1073741824).toFixed(1)} GB browser
            allowance
            {persistent !== null
              ? ` · ${persistent ? "persistent storage granted" : "storage managed by browser"}`
              : ""}
          </p>
        )}
        <div className="action-row">
          <button
            className="button small"
            onClick={() => void ctx.act(exportData)}
          >
            Export all metrics & plans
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
            Request persistent storage
          </button>
        </div>
        <p className="muted small-copy">
          Metrics backup excludes video bytes. Download videos individually
          below or in History. Keep the app installed for the best offline
          experience.
        </p>
        <details>
          <summary>Manage saved videos ({ctx.recordings.length})</summary>
          {ctx.recordings.map((r) => (
            <details className="card" key={r.id}>
              <summary>
                {new Date(r.createdAt).toLocaleString()} ·{" "}
                {(r.bytes / 1048576).toFixed(1)} MB
              </summary>
              <RecordingPlayer recording={r} />
            </details>
          ))}
        </details>
      </section>
      <section className="card">
        <h2>Velocity & program tools</h2>
        <p>
          The current estimator uses camera tracking and motion sensors. It
          needs real-device validation. Estimated RPE is a rough velocity-loss
          heuristic and is stored with its method, inputs, and confidence.
        </p>
        <div className="action-row">
          <Link className="inline-link" to="/measure">
            Velocity & calibration lab ↗
          </Link>
          <Link className="inline-link" to="/progress/1rm">
            Tested 1RMs ↗
          </Link>
          <a className="inline-link" href={appUrl("rule.md")} download>
            Program conversion rules ↗
          </a>
          <a className="inline-link" href={repositoryUrl}>
            Source & attribution ↗
          </a>
        </div>
      </section>
    </>
  );
}
