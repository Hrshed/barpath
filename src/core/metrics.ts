import type { Rep, VelocitySample } from "../types";

export class VelocityEstimator {
  private window: { time: number; y: number }[] = [];
  reset() {
    this.window = [];
  }
  update(time: number, y: number): number | null {
    const last = this.window.at(-1);
    if (last && time <= last.time) return null;
    if (last && time - last.time > 0.15) this.reset();
    this.window.push({ time, y });
    this.window = this.window.filter((p) => time - p.time <= 0.100001);
    if (this.window.length < 3) return null;
    const t = this.window.reduce((s, p) => s + p.time, 0) / this.window.length;
    const yMean = this.window.reduce((s, p) => s + p.y, 0) / this.window.length;
    const variance = this.window.reduce((s, p) => s + (p.time - t) ** 2, 0);
    return variance > 1e-9
      ? this.window.reduce((s, p) => s + (p.time - t) * (p.y - yMean), 0) /
          variance
      : null;
  }
}

/** A rep is completed by descent or 1 s rest; brief sticking points stay in the rep. */
export class RepDetector {
  reps: Rep[] = [];
  private active: {
    start: number;
    startY: number;
    lastUp: number;
    topY: number;
    peak: number;
    end: number;
  } | null = null;
  private previous: VelocitySample | null = null;
  private broken = false;
  update(s: VelocitySample) {
    if (!s.valid || s.yM === null || s.velocityMps === null) {
      this.active = null;
      this.previous = null;
      this.broken = true;
      return;
    }
    const v = s.velocityMps,
      y = s.yM;
    if (this.previous && s.time - this.previous.time > 0.15) this.active = null;
    if (!this.active && v > 0.05)
      this.active = {
        start: this.previous?.time ?? s.time,
        startY: this.previous?.yM ?? y,
        lastUp: s.time,
        topY: y,
        peak: v,
        end: s.time,
      };
    if (this.active) {
      const a = this.active;
      a.peak = Math.max(a.peak, v);
      if (y > a.topY) {
        a.topY = y;
        a.end = s.time;
      }
      if (v > 0.03) a.lastUp = s.time;
      if (v < -0.05 || s.time - a.lastUp >= 1) this.finish();
    }
    this.previous = s;
    this.broken = false;
  }
  finish() {
    const a = this.active;
    this.active = null;
    if (!a || this.broken || a.topY - a.startY < 0.1 || a.end - a.start < 0.15)
      return;
    this.reps.push({
      number: this.reps.length + 1,
      start: a.start,
      end: a.end,
      meanMps: (a.topY - a.startY) / (a.end - a.start),
      peakMps: a.peak,
      travelM: a.topY - a.startY,
    });
  }
}
export function toCsv(samples: VelocitySample[]) {
  const header =
    "time_s,x_m,y_m,vertical_velocity_m_s,valid,confidence,latency_ms,reason";
  const rows = samples.map((s) =>
    [
      s.time,
      s.xM,
      s.yM,
      s.velocityMps,
      s.valid ? 1 : 0,
      s.confidence,
      s.latencyMs,
      s.reason ?? "",
    ]
      .map((v) => (v === null ? "" : `"${String(v).replaceAll('"', '""')}"`))
      .join(","),
  );
  return [header, ...rows].join("\r\n");
}
