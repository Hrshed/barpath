import { expect, it } from "vitest";
import { ScanEstimator } from "../src/core/calibration";
import { project } from "../src/core/geometry";
import type {
  Calibration,
  Pose,
  TrackingResult,
  Vec3,
  VioResult,
} from "../src/types";
const k = { fx: 600, fy: 600, cx: 180, cy: 240 };
const points: Vec3[] = Array.from({ length: 36 }, (_, i) => [
  (i % 6) * 0.055 - 0.1375,
  0,
  Math.floor(i / 6) * 0.055 + 0.5625,
]);
const outline: Vec3[] = [
  [-0.2, 0, 0.5],
  [0.2, 0, 0.5],
  [0.2, 0, 0.9],
  [-0.2, 0, 0.9],
];
function input(
  time: number,
  x: number,
  landmarks = true,
  status = "track",
  resets = 0,
): [VioResult, TrackingResult] {
  const camera: Pose = [Math.SQRT1_2, -Math.SQRT1_2, 0, 0, x, -2, 0.7];
  return [
    {
      type: "result",
      t: time * 1e9,
      camera: new Float64Array(camera),
      landmarks: landmarks ? new Float32Array(points.flat()) : undefined,
      status,
      resets,
      connected: 30,
      ms: 10,
    },
    {
      type: "track",
      t: time * 1e9,
      outline: outline.map((p) => project(p, camera, k)!),
      hub: project([0, 0, 0.7], camera, k)!,
      points: [],
      valid: true,
      confidence: 1,
      backgroundPx: 0,
      ms: 5,
    },
  ];
}
it("requires translation even when tracking and plate landmarks look good", () => {
  const e = new ScanEstimator(k, 360, 480, {});
  for (let i = 0; i < 40; i++)
    expect(e.update(...input(i * 0.1, 0))).toBeNull();
  expect(e.baseline).toBe(0);
});
it("accepts stable arbitrary-size geometry after a scan and preserves it between point-cloud updates", () => {
  const e = new ScanEstimator(k, 360, 480, {});
  let result: Calibration | null = null;
  for (let i = 0; i < 35; i++)
    result = e.update(...input(i * 0.1, Math.sin(i * 0.2) * 0.25));
  expect(result).not.toBeNull();
  expect(result!.widthM).toBeCloseTo(0.4, 5);
  const held = e.update(...input(3.5, 0, false));
  expect(held).not.toBeNull();
  expect(held!.camera[4]).toBe(0);
  expect(e.update(...input(5, 0, false))).toBeNull();
});
it("rejects resets, coasting poses, and lost plate tracking", () => {
  const e = new ScanEstimator(k, 360, 480, {});
  for (let i = 0; i < 35; i++)
    e.update(...input(i * 0.1, Math.sin(i * 0.2) * 0.25));
  expect(e.update(...input(3.5, 0, true, "reset:speed", 1))).toBeNull();
  expect(e.update(...input(3.6, 0, true, "coast", 1))).toBeNull();
  const [v, t] = input(3.7, 0);
  t.valid = false;
  expect(e.update(v, t)).toBeNull();
});
