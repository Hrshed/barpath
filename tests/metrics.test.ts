import { describe, expect, it } from "vitest";
import { demoSession } from "../src/core/demo";
import { RepDetector, toCsv, VelocityEstimator } from "../src/core/metrics";
import type { VelocitySample } from "../src/types";
describe("timestamped velocity and reps", () => {
  it("uses elapsed timestamps rather than assuming frame rate", () => {
    const estimator = new VelocityEstimator();
    for (const t of [0, 0.017, 0.037, 0.055, 0.083, 0.107, 0.14, 0.159, 0.19]) {
      const v = estimator.update(t, t * 0.63);
      if (t > 0.03) expect(v).toBeCloseTo(0.63, 8);
    }
  });
  it("warms up after dropped frames and refuses reversed timestamps", () => {
    const e = new VelocityEstimator();
    e.update(0, 0);
    e.update(0.02, 0.01);
    expect(e.update(0.04, 0.02)).toBeCloseTo(0.5);
    expect(e.update(0.5, 1)).toBeNull();
    expect(e.update(0.49, 0.1)).toBeNull();
    expect(e.update(0.52, 1.01)).toBeNull();
    expect(e.update(0.54, 1.02)).toBeCloseTo(0.5);
  });
  it("completes four controlled sample reps with declining mean velocity", () => {
    const s = demoSession();
    expect(s.demo).toBe(true);
    expect(s.reps.length).toBe(4);
    expect(s.reps[0].meanMps).toBeGreaterThan(s.reps[3].meanMps);
    s.reps.forEach((r) => expect(r.travelM).toBeCloseTo(0.42, 1));
  });
  it("does not split a brief sticking pause or count stationary jitter", () => {
    const detector = new RepDetector(),
      estimator = new VelocityEstimator();
    for (let i = 0; i < 360; i++) {
      const t = i / 60;
      const y =
        t < 1
          ? t * 0.25
          : t < 1.4
            ? 0.25
            : t < 2.4
              ? 0.25 + (t - 1.4) * 0.25
              : t < 3
                ? 0.5
                : Math.max(0, 0.5 - (t - 3) * 0.4);
      const v = estimator.update(t, y);
      detector.update({
        time: t,
        xM: 0,
        yM: y,
        velocityMps: v,
        valid: v !== null,
        confidence: 1,
        latencyMs: 50,
      });
    }
    detector.finish();
    expect(detector.reps).toHaveLength(1);
    expect(detector.reps[0].travelM).toBeCloseTo(0.5, 1);
  });
  it("invalidates an interrupted rep and leaves an explicit CSV gap", () => {
    const detector = new RepDetector();
    const base: VelocitySample = {
      time: 0,
      xM: 0,
      yM: 0,
      velocityMps: 0.5,
      valid: true,
      confidence: 1,
      latencyMs: 50,
    };
    detector.update(base);
    detector.update({ ...base, time: 0.5, yM: 0.25 });
    detector.update({
      ...base,
      time: 0.6,
      yM: null,
      velocityMps: null,
      valid: false,
      reason: 'Tracking "lost"',
    });
    detector.finish();
    expect(detector.reps).toHaveLength(0);
    expect(
      toCsv([
        { ...base, valid: false, velocityMps: null, reason: 'Tracking "lost"' },
      ]),
    ).toContain(',,"0"');
    expect(toCsv([{ ...base, reason: 'Tracking "lost"' }])).toContain(
      '"Tracking ""lost"""',
    );
  });
});
