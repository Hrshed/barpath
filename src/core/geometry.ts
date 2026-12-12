import { Matrix, SingularValueDecomposition } from "ml-matrix";
import type {
  Calibration,
  Intrinsics,
  Plane,
  Point,
  Pose,
  Vec3,
} from "../types";

export const add = (a: Vec3, b: Vec3): Vec3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const sub = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const mul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: Vec3) => Math.hypot(...a);
export const unit = (a: Vec3) => mul(a, 1 / Math.max(norm(a), 1e-12));
export const cameraPosition = (pose: Pose): Vec3 => [pose[4], pose[5], pose[6]];
export function rotate(q: number[], v: Vec3): Vec3 {
  const t = mul(cross([q[1], q[2], q[3]], v), 2);
  return add(v, add(mul(t, q[0]), cross([q[1], q[2], q[3]], t)));
}
export function project(p: Vec3, camera: Pose, k: Intrinsics): Point | null {
  const local = rotate(
    [camera[0], -camera[1], -camera[2], -camera[3]],
    sub(p, cameraPosition(camera)),
  );
  return local[2] > 0
    ? [(k.fx * local[0]) / local[2] + k.cx, (k.fy * local[1]) / local[2] + k.cy]
    : null;
}
export function contains(point: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}
export function polygonArea(p: Point[]) {
  return (
    Math.abs(
      p.reduce((s, a, i) => {
        const b = p[(i + 1) % p.length];
        return s + a[0] * b[1] - b[0] * a[1];
      }, 0),
    ) / 2
  );
}
export function simplePolygon(p: Point[]) {
  const turn = (a: Point, b: Point, c: Point) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < p.length; i++)
    for (let j = i + 1; j < p.length; j++) {
      if (j === i + 1 || (i === 0 && j === p.length - 1)) continue;
      const a = p[i],
        b = p[(i + 1) % p.length],
        c = p[j],
        d = p[(j + 1) % p.length];
      if (
        turn(a, b, c) * turn(a, b, d) <= 0 &&
        turn(c, d, a) * turn(c, d, b) <= 0
      )
        return false;
    }
  return p.length >= 3 && polygonArea(p) > 100;
}
export function intersect(
  pixel: Point,
  camera: Pose,
  k: Intrinsics,
  plane: Plane,
): Vec3 | null {
  const ray = rotate(camera, [
    (pixel[0] - k.cx) / k.fx,
    (pixel[1] - k.cy) / k.fy,
    1,
  ]);
  const denominator = dot(ray, plane.normal);
  if (Math.abs(denominator) < 1e-5) return null;
  const distance =
    dot(sub(plane.origin, cameraPosition(camera)), plane.normal) / denominator;
  return distance > 0 ? add(cameraPosition(camera), mul(ray, distance)) : null;
}
export function planeCoordinates(
  pixel: Point,
  c: Pick<Calibration, "camera" | "intrinsics" | "plane">,
): Point | null {
  const p = intersect(pixel, c.camera, c.intrinsics, c.plane);
  if (!p) return null;
  const d = sub(p, c.plane.origin);
  return [dot(d, c.plane.right), dot(d, c.plane.up)];
}
/** Deterministic RANSAC, then SVD refit. No assumed plate dimensions. */
export function fitPlane(points: Vec3[], threshold = 0.008): Plane | null {
  if (points.length < 12) return null;
  let best: Vec3[] = [];
  let seed = 42;
  const index = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % points.length;
  };
  for (let i = 0; i < 100; i++) {
    const a = points[index()],
      b = points[index()],
      c = points[index()];
    const n = cross(sub(b, a), sub(c, a));
    if (norm(n) < 1e-6) continue;
    const normal = unit(n),
      inliers = points.filter(
        (p) => Math.abs(dot(sub(p, a), normal)) < threshold,
      );
    if (inliers.length > best.length) best = inliers;
  }
  if (best.length < 12 || best.length < points.length * 0.65) return null;
  const origin = mul(
    best.reduce((s, p) => add(s, p), [0, 0, 0] as Vec3),
    1 / best.length,
  );
  const svd = new SingularValueDecomposition(
    new Matrix(best.map((p) => sub(p, origin))),
  );
  const normal = unit(svd.rightSingularVectors.getColumn(2) as Vec3);
  // A line of points cannot establish a face plane.
  if (svd.diagonal[1] < 0.02 || svd.diagonal[1] / svd.diagonal[0] < 0.12)
    return null;
  if (Math.abs(dot(normal, [0, 0, 1])) > 0.35) return null;
  const up = unit(sub([0, 0, 1], mul(normal, dot(normal, [0, 0, 1]))));
  const right = unit(cross(up, normal));
  const residualM = Math.sqrt(
    best.reduce((s, p) => s + dot(sub(p, origin), normal) ** 2, 0) /
      best.length,
  );
  return { origin, normal, right, up, residualM, inliers: best.length };
}
export function faceLandmarks(
  data: Float32Array,
  camera: Pose,
  k: Intrinsics,
  outline: Point[],
  hub: Point,
): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < data.length; i += 3) {
    const p = [data[i], data[i + 1], data[i + 2]] as Vec3,
      pixel = project(p, camera, k);
    if (
      pixel &&
      contains(pixel, outline) &&
      Math.hypot(pixel[0] - hub[0], pixel[1] - hub[1]) > 12
    )
      points.push(p);
  }
  return points;
}
export function dimensions(
  outline: Point[],
  camera: Pose,
  k: Intrinsics,
  plane: Plane,
) {
  const coords = outline.map((p) =>
    planeCoordinates(p, { camera, intrinsics: k, plane }),
  );
  if (coords.some((p) => !p)) return null;
  const p = coords as Point[];
  const width =
    Math.max(...p.map((a) => a[0])) - Math.min(...p.map((a) => a[0]));
  const height =
    Math.max(...p.map((a) => a[1])) - Math.min(...p.map((a) => a[1]));
  return width > 0.03 && width < 1.2 && height > 0.03 && height < 1.2
    ? { width, height }
    : null;
}
/** Robust, unit-scale 2D rigid motion. Rotation of the plate cannot move its hub. */
export function rigidMotion(
  from: Point[],
  to: Point[],
  threshold = 0.006,
): { transform: (p: Point) => Point; inliers: number } | null {
  if (from.length < 8 || from.length !== to.length) return null;
  const solve = (indices: number[]) => {
    const mean = (p: Point[]) =>
      indices.reduce(
        (s, i) =>
          [
            s[0] + p[i][0] / indices.length,
            s[1] + p[i][1] / indices.length,
          ] as Point,
        [0, 0] as Point,
      );
    const a = mean(from),
      b = mean(to);
    let c = 0,
      s = 0;
    for (const i of indices) {
      const x = from[i][0] - a[0],
        y = from[i][1] - a[1],
        u = to[i][0] - b[0],
        v = to[i][1] - b[1];
      c += x * u + y * v;
      s += x * v - y * u;
    }
    const angle = Math.atan2(s, c),
      co = Math.cos(angle),
      si = Math.sin(angle);
    return (p: Point): Point => [
      co * (p[0] - a[0]) - si * (p[1] - a[1]) + b[0],
      si * (p[0] - a[0]) + co * (p[1] - a[1]) + b[1],
    ];
  };
  let best: number[] = [];
  for (let i = 0; i < Math.min(from.length, 40); i++) {
    const j = (i * 7 + 3) % from.length;
    if (
      i === j ||
      Math.hypot(from[i][0] - from[j][0], from[i][1] - from[j][1]) < 0.02
    )
      continue;
    const tr = solve([i, j]);
    const inliers = from.flatMap((p, k) => {
      const t = tr(p);
      return Math.hypot(t[0] - to[k][0], t[1] - to[k][1]) < threshold
        ? [k]
        : [];
    });
    if (inliers.length > best.length) best = inliers;
  }
  if (best.length < 8 || best.length < from.length * 0.6) return null;
  return { transform: solve(best), inliers: best.length };
}
