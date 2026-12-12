/** Sensor conventions and clock smoothing adapted from visloc-rs, MIT/Apache-2.0.
 * See THIRD_PARTY_NOTICES.md and the pinned original in public/vendor/vio/source.
 */
type PermissionConstructor = { requestPermission?: () => Promise<string> };
export type CameraPreset = "iphone17" | "iphone17pro" | "auto";
export interface DeviceProfile {
  key: string;
  label: string;
  focal35: number;
  cameraOffset: number[];
  platform: string;
  browser?: string;
}
export interface SensorCalibration {
  focal35: number;
  timeOffsetMs: number;
  noiseScale: number;
  cameraOffset: number[];
  accelSign: number | null;
  gyroAxes: "webkit" | "w3c";
}
interface Profiles {
  detectDevice: () => Promise<DeviceProfile>;
  loadCalibration: (device: DeviceProfile) => SensorCalibration;
  saveCalibration: (device: DeviceProfile, c: SensorCalibration) => void;
  intrinsics: (
    width: number,
    height: number,
    f: number,
  ) => { fx: number; fy: number; cx: number; cy: number };
  IMU_DEFAULT: {
    accelNoise: number;
    gyroNoise: number;
    accelBiasWalk: number;
    gyroBiasWalk: number;
  };
}
const DEG = Math.PI / 180;
export function requestSensors() {
  const asks: Promise<string>[] = [];
  for (const ctor of [
    (globalThis as unknown as { DeviceMotionEvent?: PermissionConstructor })
      .DeviceMotionEvent,
    (
      globalThis as unknown as {
        DeviceOrientationEvent?: PermissionConstructor;
      }
    ).DeviceOrientationEvent,
  ]) {
    if (ctor?.requestPermission) asks.push(ctor.requestPermission());
  }
  return Promise.all(asks).then((answers) => {
    if (answers.some((a) => a !== "granted"))
      throw new Error(
        "Motion access was denied. Allow Motion & Orientation Access in Safari site settings, then try again.",
      );
  });
}
export class Sensors {
  profiles!: Profiles;
  device!: DeviceProfile;
  calibration!: SensorCalibration;
  history: number[][] = [];
  rate = 0;
  lastReceivedAt = 0;
  stillSince = performance.now();
  onSample: ((sample: number[]) => void) | null = null;
  onBump: (() => void) | null = null;
  private last: { t: number; raw: number } | null = null;
  private period = 16.667;
  private clock: "event" | "receipt" | null = null;
  private accel = [0, 9.81, 0];
  private orientation: { beta: number; gamma: number } | null = null;
  private sign = 1;
  private times: number[] = [];
  async initialize(preset: CameraPreset = "iphone17") {
    const path = appUrl("vendor/vio/profiles.js");
    this.profiles = (await import(/* @vite-ignore */ path)) as Profiles;
    this.device = await this.profiles.detectDevice();
    if (this.device.platform === "ios" && preset !== "auto") {
      // Safari hides the hardware model. In particular, the base 17 and
      // 16/17 Pro share a screen size but NOT their 35 mm-equivalent lens.
      this.device = {
        ...this.device,
        key: `${this.device.key}:${preset}`,
        label:
          preset === "iphone17"
            ? "iPhone 17 · main 1×"
            : "iPhone 17 Pro · main 1×",
        focal35: preset === "iphone17" ? 26 : 24,
      };
    }
    this.calibration = this.profiles.loadCalibration(this.device);
    window.addEventListener("devicemotion", this.motion);
    window.addEventListener("deviceorientation", this.orient);
  }
  private orient = (e: DeviceOrientationEvent) => {
    if (e.beta !== null && e.gamma !== null)
      this.orientation = { beta: e.beta, gamma: e.gamma };
  };
  private motion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity,
      r = e.rotationRate,
      now = performance.now();
    if (
      !a ||
      !r ||
      a.x === null ||
      a.y === null ||
      a.z === null ||
      r.alpha === null ||
      r.beta === null ||
      r.gamma === null
    )
      return;
    this.lastReceivedAt = now;
    if (this.clock === null) {
      this.clock = Math.abs(e.timeStamp - now) < 1000 ? "event" : "receipt";
      this.period =
        e.interval > 0
          ? e.interval < 1
            ? e.interval * 1000
            : e.interval
          : 16.667;
    }
    const raw = this.clock === "event" ? e.timeStamp : now;
    let t = raw;
    if (this.last) {
      const gap = raw - this.last.raw;
      if (gap > 0 && gap < 200) this.period += 0.02 * (gap - this.period);
      const model = this.last.t + this.period;
      t = model + 0.1 * (raw - model);
      if (Math.abs(t - raw) > 40) t = raw;
      t = Math.max(t, this.last.t + 0.25 * this.period);
    }
    this.last = { t, raw };
    const g = (
      this.calibration.gyroAxes === "webkit"
        ? [r.alpha, r.beta, r.gamma]
        : [r.beta, r.gamma, r.alpha]
    ).map((v) => v * DEG);
    const newAccel = [a.x, a.y, a.z];
    const delta = Math.hypot(...newAccel.map((v, i) => v - this.accel[i]));
    if (Math.hypot(...g) > 0.035 || delta > 0.25) this.stillSince = now;
    if (Math.hypot(...g) > 0.12 || delta > 0.65) this.onBump?.();
    this.accel = newAccel;
    const sample = [
      Math.round(t * 1e6),
      ...g,
      ...newAccel.map((v) => v * this.sign),
    ];
    this.history.push(sample);
    this.history = this.history.filter((s) => t - s[0] / 1e6 < 650);
    this.times.push(now);
    this.times = this.times.filter((t) => now - t < 1000);
    this.rate = this.times.length;
    this.onSample?.(sample);
  };
  buildRig(width: number, height: number) {
    const a = this.accel;
    const b = (this.orientation?.beta ?? 90) * DEG,
      g = (this.orientation?.gamma ?? 0) * DEG;
    const up = [
      -Math.cos(b) * Math.sin(g),
      Math.sin(b),
      Math.cos(b) * Math.cos(g),
    ];
    const newSign =
      this.calibration.accelSign ??
      (a.reduce((s, v, i) => s + v * up[i], 0) >= 0 ? 1 : -1);
    if (newSign !== this.sign) {
      this.history = this.history.map((s) => [
        ...s.slice(0, 4),
        ...s.slice(4).map((v) => (v * newSign) / this.sign),
      ]);
      this.sign = newSign;
    }
    return {
      width,
      height,
      ...this.profiles.intrinsics(width, height, this.calibration.focal35),
      distortion: [0, 0, 0, 0],
      // Portrait rear camera: 180 degrees about the device's x axis.
      imuFromCamera: [0, 1, 0, 0, ...this.calibration.cameraOffset],
      imuRateHz: Math.max(20, Math.round(1000 / this.period)),
      ...Object.fromEntries(
        Object.entries(this.profiles.IMU_DEFAULT).map(([key, value]) => [
          key,
          value * this.calibration.noiseScale,
        ]),
      ),
      frameRateHz: 30,
    };
  }
  save() {
    try {
      this.profiles.saveCalibration(this.device, this.calibration);
    } catch {
      /* Private browsing may refuse storage. */
    }
  }
  correctAxes(sync: {
    correlation: number;
    axisSpread: number;
    intervals: number;
    rotationErrorDeg: number;
    imuFromCamera: Float64Array;
  }) {
    if (!(
      sync.correlation > 0.9 &&
      sync.axisSpread >= 0.3 &&
      sync.intervals >= 200 &&
      sync.rotationErrorDeg > 45
    ))
      return false;
    const matrix = ([w, x, y, z]: number[]) => [
      [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
      [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
      [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
    ];
    const multiply = (a: number[][], b: number[][]) =>
      a.map((row) =>
        [0, 1, 2].map(
          (j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j],
        ),
      );
    const transpose = (a: number[][]) =>
      [0, 1, 2].map((i) => [a[0][i], a[1][i], a[2][i]]);
    const axes = {
      webkit: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      w3c: [
        [0, 1, 0],
        [0, 0, 1],
        [1, 0, 0],
      ],
    };
    const old = this.calibration.gyroAxes,
      next = old === "webkit" ? "w3c" : "webkit";
    const mapping = multiply(axes[next], transpose(axes[old]));
    const measured = multiply(mapping, matrix(Array.from(sync.imuFromCamera)));
    const difference = multiply(transpose(matrix([0, 1, 0, 0])), measured);
    const angle =
      Math.acos(
        Math.max(
          -1,
          Math.min(
            1,
            (difference[0][0] + difference[1][1] + difference[2][2] - 1) / 2,
          ),
        ),
      ) / DEG;
    if (angle > 30) return false;
    this.calibration.gyroAxes = next;
    this.history = this.history.map((s) => [
      s[0],
      ...mapping.map((row) => row[0] * s[1] + row[1] * s[2] + row[2] * s[3]),
      ...s.slice(4),
    ]);
    this.save();
    return true;
  }
  stop() {
    window.removeEventListener("devicemotion", this.motion);
    window.removeEventListener("deviceorientation", this.orient);
    this.onSample = null;
    this.onBump = null;
  }
}
import { appUrl } from "../urls";
