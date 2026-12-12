import cvModule from "@techstark/opencv-js";
import {
  add,
  contains,
  mul,
  planeCoordinates,
  project,
  rigidMotion,
} from "../core/geometry";
import type {
  Calibration,
  PlateSelection,
  Point,
  TrackingResult,
} from "../types";

// OpenCV's generated WASM binding has a runtime Promise and Mat overloads
// that its declaration package does not describe accurately.
let cv: any;
let previous: any = null;
let points: Point[] = [];
let background: Point[] = [];
let selection: PlateSelection | null = null;
let calibration: Calibration | null = null;
let frame = 0;
let lost = false;
let backgroundTravel: Point = [0, 0];

function dispose() {
  previous?.delete();
  previous = null;
  points = [];
  background = [];
  frame = 0;
  lost = false;
  backgroundTravel = [0, 0];
}
function asMat(p: Point[]) {
  return cv.matFromArray(p.length, 1, cv.CV_32FC2, p.flat());
}
function corners(gray: any, outline: Point[], invert = false): Point[] {
  const mask = cv.Mat.zeros(gray.rows, gray.cols, cv.CV_8UC1);
  const polygon = cv.matFromArray(
    outline.length,
    1,
    cv.CV_32SC2,
    outline.flat().map(Math.round),
  );
  const vector = new cv.MatVector();
  vector.push_back(polygon);
  cv.fillPoly(mask, vector, new cv.Scalar(255));
  const kernel = cv.Mat.ones(invert ? 21 : 5, invert ? 21 : 5, cv.CV_8U);
  if (invert) {
    cv.dilate(mask, mask, kernel);
    cv.bitwise_not(mask, mask);
  } else {
    cv.erode(mask, mask, kernel);
    if (selection)
      cv.circle(mask, new cv.Point(...selection.hub), 12, new cv.Scalar(0), -1);
  }
  const out = new cv.Mat();
  try {
    cv.goodFeaturesToTrack(
      gray,
      out,
      invert ? 100 : 140,
      0.008,
      5,
      mask,
      3,
      false,
      0.04,
    );
    const data = out.data32F;
    return Array.from(
      { length: out.rows },
      (_, i) => [data[2 * i], data[2 * i + 1]] as Point,
    );
  } finally {
    mask.delete();
    polygon.delete();
    vector.delete();
    kernel.delete();
    out.delete();
  }
}
function flow(gray: any, p: Point[]): { from: Point[]; to: Point[] } {
  if (p.length === 0) return { from: [], to: [] };
  const a = asMat(p),
    b = new cv.Mat(),
    status = new cv.Mat(),
    err = new cv.Mat();
  const back = new cv.Mat(),
    backStatus = new cv.Mat(),
    backErr = new cv.Mat();
  try {
    const size = new cv.Size(21, 21),
      criteria = new cv.TermCriteria(
        cv.TermCriteria_COUNT + cv.TermCriteria_EPS,
        20,
        0.01,
      );
    cv.calcOpticalFlowPyrLK(
      previous,
      gray,
      a,
      b,
      status,
      err,
      size,
      3,
      criteria,
    );
    cv.calcOpticalFlowPyrLK(
      gray,
      previous,
      b,
      back,
      backStatus,
      backErr,
      size,
      3,
      criteria,
    );
    const from: Point[] = [],
      to: Point[] = [];
    for (let i = 0; i < p.length; i++) {
      const x = b.data32F[2 * i],
        y = b.data32F[2 * i + 1];
      if (
        status.data[i] &&
        backStatus.data[i] &&
        err.data32F[i] < 35 &&
        Math.hypot(
          p[i][0] - back.data32F[2 * i],
          p[i][1] - back.data32F[2 * i + 1],
        ) <= 1 &&
        x >= 0 &&
        y >= 0 &&
        x < gray.cols &&
        y < gray.rows
      ) {
        from.push(p[i]);
        to.push([x, y]);
      }
    }
    return { from, to };
  } finally {
    [a, b, status, err, back, backStatus, backErr].forEach((m) => m.delete());
  }
}
function warp(
  p: Point[],
  from: Point[],
  to: Point[],
): { points: Point[]; inliers: number } | null {
  if (from.length < 8) return null;
  const a = asMat(from),
    b = asMat(to),
    mask = new cv.Mat();
  let h: any = null;
  try {
    h = cv.findHomography(a, b, cv.RANSAC, 2, mask);
    if (h.empty()) return null;
    const m = h.data64F;
    const result = p.map(([x, y]) => {
      const z = m[6] * x + m[7] * y + m[8];
      return [
        (m[0] * x + m[1] * y + m[2]) / z,
        (m[3] * x + m[4] * y + m[5]) / z,
      ] as Point;
    });
    if (result.some((p) => !p.every(Number.isFinite))) return null;
    const inliers = Array.from(mask.data as Uint8Array).filter(Boolean).length;
    return inliers >= 8 && inliers / from.length >= 0.6
      ? { points: result, inliers }
      : null;
  } finally {
    a.delete();
    b.delete();
    mask.delete();
    h?.delete();
  }
}
const median = (values: number[]) => {
  const a = values.sort((a, b) => a - b);
  return a[Math.floor(a.length / 2)] ?? 0;
};

function track(t: number, grayData: Uint8Array, width: number, height: number) {
  if (!selection) return;
  const start = performance.now();
  const gray = cv.matFromArray(height, width, cv.CV_8UC1, grayData);
  let valid = !lost,
    confidence = 0,
    reason: string | undefined;
  try {
    if (previous && !lost) {
      const f = flow(gray, points);
      const bg = flow(gray, background);
      let transformed: Point[] | null = null;
      if (calibration) {
        const from: Point[] = [],
          to: Point[] = [];
        f.from.forEach((p, i) => {
          const a = planeCoordinates(p, calibration!),
            b = planeCoordinates(f.to[i], calibration!);
          if (a && b) {
            from.push(a);
            to.push(b);
          }
        });
        const motion = rigidMotion(from, to);
        if (motion) {
          transformed = [...selection.outline, selection.hub].map((pixel) => {
            const old = planeCoordinates(pixel, calibration!);
            if (!old) return [NaN, NaN];
            const pos = motion.transform(old);
            const world = add(
              calibration!.plane.origin,
              add(
                mul(calibration!.plane.right, pos[0]),
                mul(calibration!.plane.up, pos[1]),
              ),
            );
            return (
              project(world, calibration!.camera, calibration!.intrinsics) ?? [
                NaN,
                NaN,
              ]
            );
          });
          confidence = motion.inliers / Math.max(points.length, 1);
        }
      } else {
        const h = warp([...selection.outline, selection.hub], f.from, f.to);
        if (h) {
          transformed = h.points;
          confidence = h.inliers / Math.max(points.length, 1);
        }
      }
      if (transformed && transformed.every((p) => p.every(Number.isFinite))) {
        selection = {
          outline: transformed.slice(0, -1),
          hub: transformed.at(-1)!,
        };
        points = f.to.filter((p) => contains(p, selection!.outline));
      } else {
        lost = true;
        valid = false;
        reason = "Plate tracking lost. Select the plate and scan again.";
      }
      const bgIndices = bg.to.flatMap((p, i) =>
        contains(p, selection!.outline) ? [] : [i],
      );
      if (bgIndices.length >= 12) {
        backgroundTravel[0] += median(
          bgIndices.map((i) => bg.to[i][0] - bg.from[i][0]),
        );
        backgroundTravel[1] += median(
          bgIndices.map((i) => bg.to[i][1] - bg.from[i][1]),
        );
      } else if (calibration) {
        valid = false;
        reason =
          "Not enough stationary background features. Reframe and scan again.";
      }
      background = bgIndices.map((i) => bg.to[i]);
      if (calibration && Math.hypot(...backgroundTravel) > 2.5) {
        valid = false;
        lost = true;
        reason = "Camera moved. A fresh scan is required.";
      }
    }
    if (!previous || (!lost && (frame % 8 === 0 || points.length < 35)))
      points = corners(gray, selection.outline);
    if (!previous || background.length < 35 || frame % 15 === 0)
      background = corners(gray, selection.outline, true);
    if (points.length < 8) {
      valid = false;
      reason = "Too few plate features. Include lettering or a textured face.";
    }
    previous?.delete();
    previous = gray.clone();
    frame++;
    const result: TrackingResult = {
      type: "track",
      t,
      outline: selection.outline,
      hub: selection.hub,
      points,
      valid,
      confidence,
      backgroundPx: Math.hypot(...backgroundTravel),
      ms: performance.now() - start,
      reason,
    };
    self.postMessage(result);
  } finally {
    gray.delete();
  }
}

self.onmessage = async (event: MessageEvent) => {
  const m = event.data;
  try {
    if (m.type === "init") {
      // OpenCV 4.x is an Emscripten thenable that resolves to itself.
      // Awaiting it recursively assimilates that thenable and never finishes.
      cv = cvModule;
      if (!cv.Mat)
        await new Promise<void>((resolve) => {
          cv.onRuntimeInitialized = resolve;
        });
      if (!cv.calcOpticalFlowPyrLK || !cv.findHomography)
        throw new Error(
          "The OpenCV build is missing optical flow or homography.",
        );
      self.postMessage({ type: "ready" });
    } else if (m.type === "selection") {
      dispose();
      selection = m.selection;
      calibration = null;
      self.postMessage({ type: "selected" });
    } else if (m.type === "calibration") {
      dispose();
      selection = m.calibration.selection;
      calibration = m.calibration;
      self.postMessage({ type: "calibrated" });
    } else if (m.type === "frame")
      track(m.t, new Uint8Array(m.gray), m.width, m.height);
    else if (m.type === "stop") {
      dispose();
      selection = null;
      calibration = null;
    }
  } catch (error) {
    self.postMessage({ type: "error", message: String(error) });
  }
};
