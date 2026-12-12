import { describe, expect, it } from "vitest";
import {
  contains,
  dimensions,
  fitPlane,
  planeCoordinates,
  project,
  rigidMotion,
  simplePolygon,
} from "../src/core/geometry";
import type { Plane, Point, Pose, Vec3 } from "../src/types";
const k = { fx: 600, fy: 600, cx: 180, cy: 240 };
const camera: Pose = [Math.SQRT1_2, -Math.SQRT1_2, 0, 0, 0, -2, 0.7];
const plane: Plane = {
  origin: [0, 0, 0.7],
  normal: [0, -1, 0],
  right: [1, 0, 0],
  up: [0, 0, 1],
  residualM: 0,
  inliers: 20,
};

describe("metric plate geometry", () => {
  it("round-trips perspective pixels to a gravity-aligned metric plane", () => {
    const pixel = project([0.12, 0, 0.9], camera, k)!;
    const coordinates = planeCoordinates(pixel, {
      camera,
      intrinsics: k,
      plane,
    })!;
    expect(coordinates[0]).toBeCloseTo(0.12, 8);
    expect(coordinates[1]).toBeCloseTo(0.2, 8);
  });
  it("recovers arbitrary face dimensions without a standard diameter", () => {
    const outline = [
      [-0.1875, 0, 0.5125],
      [0.1875, 0, 0.5125],
      [0.1875, 0, 0.8875],
      [-0.1875, 0, 0.8875],
    ].map((p) => project(p as Vec3, camera, k)!);
    const result = dimensions(outline, camera, k, plane)!;
    expect(result.width).toBeCloseTo(0.375);
    expect(result.height).toBeCloseTo(0.375);
  });
  it("robustly fits a face despite background outliers", () => {
    const points: Vec3[] = [];
    for (let x = 0; x < 6; x++)
      for (let z = 0; z < 6; z++)
        points.push([
          x * 0.06 - 0.15,
          Math.sin(x * 3 + z) * 0.001,
          z * 0.06 + 0.55,
        ]);
    points.push([0.1, 0.5, 0.9], [-0.1, 0.4, 0.8], [0, -0.3, 0.7]);
    const fit = fitPlane(points)!;
    expect(fit).not.toBeNull();
    expect(fit.inliers).toBe(36);
    expect(fit.residualM).toBeLessThan(0.002);
  });
  it("rejects insufficient, collinear, and horizontal plane landmarks", () => {
    expect(fitPlane([[0, 0, 0]])).toBeNull();
    expect(
      fitPlane(Array.from({ length: 20 }, (_, i) => [i * 0.02, 0, 0] as Vec3)),
    ).toBeNull();
    expect(
      fitPlane(
        Array.from(
          { length: 25 },
          (_, i) => [(i % 5) * 0.03, Math.floor(i / 5) * 0.03, 0] as Vec3,
        ),
      ),
    ).toBeNull();
  });
  it("does not turn plate rotation into hub translation", () => {
    const hub: Point = [0.1, 0.3],
      angle = 0.18;
    const points = Array.from(
      { length: 30 },
      (_, i) =>
        [hub[0] + 0.15 * Math.cos(i), hub[1] + 0.15 * Math.sin(i)] as Point,
    );
    const targets = points.map(
      ([x, y]) =>
        [
          hub[0] +
            Math.cos(angle) * (x - hub[0]) -
            Math.sin(angle) * (y - hub[1]),
          hub[1] +
            Math.sin(angle) * (x - hub[0]) +
            Math.cos(angle) * (y - hub[1]),
        ] as Point,
    );
    targets[0] = [3, 4];
    targets[1] = [-3, -4];
    const motion = rigidMotion(points, targets)!;
    expect(motion.inliers).toBe(28);
    expect(motion.transform(hub)[0]).toBeCloseTo(hub[0], 8);
    expect(motion.transform(hub)[1]).toBeCloseTo(hub[1], 8);
  });
  it("recovers translation with rotation and rejects unrelated motion", () => {
    const p = Array.from(
      { length: 30 },
      (_, i) => [0.1 * Math.cos(i), 0.1 * Math.sin(i)] as Point,
    );
    const result = rigidMotion(
      p,
      p.map(([x, y]) => [x + 0.015, y + 0.025]),
    )!;
    expect(result.transform([0, 0])[1]).toBeCloseTo(0.025);
    expect(
      rigidMotion(
        p,
        p.map(([x, y], i) => [x + i, y - i]),
      ),
    ).toBeNull();
  });
  it("rejects crossing outlines and tests the sleeve against the polygon", () => {
    expect(
      simplePolygon([
        [0, 0],
        [40, 40],
        [40, 0],
        [0, 40],
      ]),
    ).toBe(false);
    expect(
      simplePolygon([
        [0, 0],
        [40, 0],
        [40, 40],
        [0, 40],
      ]),
    ).toBe(true);
    expect(
      contains(
        [20, 20],
        [
          [0, 0],
          [40, 0],
          [40, 40],
          [0, 40],
        ],
      ),
    ).toBe(true);
  });
});
