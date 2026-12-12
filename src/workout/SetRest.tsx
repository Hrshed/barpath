import { tr } from "../i18n/index";
import { useEffect, useState, useRef } from "react";
import { beepRest } from "../components/RestTimer";
import { Dialog } from "../components/Dialog";
import { useWorkout } from "./context";
import { mutateWorkout, putSettings, setRest } from "./repository";
import type { SetLog, Workout } from "./types";
export const restText = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
export function SetRest({
  workout,
  set: s,
  index,
}: {
  workout: Workout;
  set: SetLog;
  index: number;
}) {
  const ctx = useWorkout(),
    [now, setNow] = useState(Date.now()),
    [editing, setEditing] = useState(false),
    [value, setValue] = useState("");
  const notified = useRef<number | null>(null);
  const active = !!workout.restDeadline && workout.restSetId === s.id;
  const seconds = active
    ? Math.max(0, Math.ceil((workout.restDeadline! - now) / 1000))
    : s.restSeconds;
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const interval = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active, workout.restDeadline]);
  useEffect(() => {
    if (active && seconds === 0 && notified.current !== workout.restDeadline) {
      notified.current = workout.restDeadline;
      if (ctx.settings.restSound && !document.hidden && s.restSeconds > 0)
        beepRest();
    }
  }, [active, seconds, workout.restDeadline, ctx.settings.restSound]);
  function adjust(delta: number) {
    void ctx.act(() =>
      mutateWorkout(workout.id, (w) => ({
        ...w,
        restDeadline: Math.max(
          Date.now(),
          (w.restDeadline ?? Date.now()) + delta * 1000,
        ),
      })),
    );
  }
  function edit() {
    setValue(String(seconds));
    setEditing(true);
  }
  return (
    <>
      <div
        className={`set-rest ${active ? "counting" : ""}`}
        aria-label={tr("Rest after set {{v0}}", { v0: index + 1 })}
      >
        <div className="rest-line" />
        <div className="rest-actions">
          <button
            className="rest-adjust"
            style={{ visibility: active ? "visible" : "hidden" }}
            aria-label={tr("Reduce rest after set {{v0}} by 15 seconds", {
              v0: index + 1,
            })}
            onClick={() => adjust(-15)}
          >
            −15
          </button>
          <button
            className="rest-clock"
            aria-label={tr("Edit rest after set {{v0}}", { v0: index + 1 })}
            onClick={edit}
          >
            <span role={active ? "timer" : undefined}>
              {active && seconds === 0 ? "\u2713" : restText(seconds)}
            </span>
          </button>
          <button
            className="rest-adjust"
            style={{ visibility: active ? "visible" : "hidden" }}
            aria-label={tr("Increase rest after set {{v0}} by 15 seconds", {
              v0: index + 1,
            })}
            onClick={() => adjust(15)}
          >
            +15
          </button>
        </div>
        <div className="rest-line" />
        {active && (
          <button
            className="rest-skip"
            aria-label={seconds ? tr("Skip rest") : tr("Dismiss rest")}
            onClick={() =>
              void ctx.act(() =>
                mutateWorkout(workout.id, (w) => ({
                  ...w,
                  restDeadline: null,
                })),
              )
            }
          >
            ›
          </button>
        )}
      </div>
      {editing && (
        <Dialog
          title={active ? tr("Rest remaining") : tr("Rest duration")}
          onClose={() => setEditing(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ctx.act(async () => {
                await setRest(workout.id, s.id, Number(value), active);
                setEditing(false);
                return true;
              });
            }}
          >
            <label>
              {tr("Seconds") + " "}
              <input
                autoFocus
                inputMode="numeric"
                type="number"
                min="0"
                max="3600"
                step="1"
                required
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
            <div className="rest-presets">
              {[30, 60, 90, 120, 180].map((n) => (
                <button
                  type="button"
                  key={n}
                  onClick={() => setValue(String(n))}
                >
                  {restText(n)}
                </button>
              ))}
            </div>
            <label className="check-label">
              <input
                type="checkbox"
                checked={ctx.settings.restSound}
                onChange={(e) =>
                  void ctx.act(() =>
                    putSettings({
                      ...ctx.settings,
                      restSound: e.target.checked,
                    }),
                  )
                }
              />{" "}
              {tr("Sound") + " "}
            </label>
            <button className="button primary" type="submit">
              {tr("Save rest")}
            </button>
          </form>
        </Dialog>
      )}
    </>
  );
}
