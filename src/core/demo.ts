import { RepDetector, VelocityEstimator } from "./metrics";
import type { Session, VelocitySample } from "../types";

/** Explicit synthetic example. Never passed through or saved as camera data. */
export function demoSession(): Session {
  const estimator = new VelocityEstimator(),
    detector = new RepDetector(),
    samples: VelocitySample[] = [];
  for (let i = 0; i <= 60 * 18; i++) {
    const time = i / 60,
      cycle = Math.floor(time / 4.5),
      t = time % 4.5;
    const amplitude = 0.42;
    const ascent = 1.05 + cycle * 0.12;
    let y = 0;
    if (t >= 0.8 && t < 0.8 + ascent)
      y = (amplitude * (1 - Math.cos((Math.PI * (t - 0.8)) / ascent))) / 2;
    else if (t >= 0.8 + ascent && t < 2.7) y = amplitude;
    else if (t >= 2.7 && t < 4.1)
      y = (amplitude * (1 + Math.cos((Math.PI * (t - 2.7)) / 1.4))) / 2;
    const v = estimator.update(time, y);
    const s: VelocitySample = {
      time,
      xM: 0.012 * Math.sin(time),
      yM: y,
      velocityMps: v,
      valid: v !== null,
      confidence: 1,
      latencyMs: 65,
    };
    samples.push(s);
    detector.update(s);
  }
  detector.finish();
  return {
    id: "sample",
    createdAt: new Date().toISOString(),
    lift: "Squat",
    calibration: null,
    samples,
    reps: detector.reps,
    demo: true,
  };
}
