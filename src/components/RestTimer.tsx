import { tr } from "../i18n/index";
import { useEffect, useRef, useState } from "react";
import type { Workout } from "../workout/types";
let audio: AudioContext | null = null;
export function primeRestAudio() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    /* Sound is optional. */
  }
}
export function beepRest() {
  try {
    if (!audio || audio.state !== "running") return;
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.12, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.4);
    osc.start();
    osc.stop(audio.currentTime + 0.4);
  } catch {}
}
export function RestTimer({
  workout,
  sound,
  onChange,
  onToggleSound,
}: {
  workout: Workout;
  sound: boolean;
  onChange: (deadline: number | null) => void;
  onToggleSound: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  const notified = useRef<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const deadline = workout.restDeadline,
    seconds = deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
  useEffect(() => {
    if (deadline && seconds === 0 && notified.current !== deadline) {
      notified.current = deadline;
      if (sound && !document.hidden) beepRest();
    }
  }, [deadline, seconds, sound]);
  if (!deadline) return null;
  return (
    <section className="rest-timer" aria-label={tr("Rest timer")}>
      <div>
        <p className="eyebrow">
          {seconds
            ? tr("REST · {{label}}", { label: workout.restLabel })
            : tr("REST COMPLETE")}
        </p>
        <strong role="timer">
          {tr("{{v0}}:{{v1}}", {
            v0: Math.floor(seconds / 60),
            v1: String(seconds % 60).padStart(2, "0"),
          })}
        </strong>
      </div>
      <div className="timer-controls">
        <button
          className="text-button"
          onClick={() => onChange(Math.max(Date.now(), deadline) + 30000)}
        >
          {tr("+30 sec")}
        </button>
        <button className="text-button" onClick={onToggleSound}>
          {sound ? tr("Mute") : tr("Unmute")}
        </button>
        <button className="button small" onClick={() => onChange(null)}>
          {seconds ? tr("Skip rest") : tr("Dismiss")}
        </button>
      </div>
    </section>
  );
}
