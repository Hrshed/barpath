import {
  cameraPosition,
  dimensions,
  faceLandmarks,
  fitPlane,
  norm,
  sub,
  dot,
} from "./geometry";
import type {
  Calibration,
  Intrinsics,
  Plane,
  Pose,
  TrackingResult,
  VioResult,
} from "../types";

export class ScanEstimator {
  private positions: Pose[] = [];
  private candidates: {
    time: number;
    width: number;
    height: number;
    plane: Plane;
  }[] = [];
  private resets = 0;
  private lastPlaneAt = -Infinity;
  baseline = 0;
  stability = 0;
  count = 0;
  residual: number | null = null;
  message =
    "Hold still briefly, then sweep sideways around the stationary plate.";
  candidate: Calibration | null = null;
  constructor(
    private k: Intrinsics,
    private width: number,
    private height: number,
    private settings: MediaTrackSettings,
  ) {}
  update(vio: VioResult, track: TrackingResult): Calibration | null {
    if (vio.resets !== this.resets || vio.status.startsWith("reset")) {
      this.candidate = null;
      this.positions = [];
      this.candidates = [];
      this.baseline = 0;
      this.stability = 0;
      this.resets = vio.resets;
      this.message =
        "Scan restarted. Keep the plate stationary and begin a fresh sideways sweep.";
      return null;
    }
    if (vio.status !== "track" || !track.valid) {
      this.candidate = null;
      this.candidates = [];
      this.stability = 0;
      this.message =
        track.reason ??
        "Finding scene features. Hold still, then move sideways slowly.";
      return null;
    }
    const camera = Array.from(vio.camera) as Pose;
    const position = cameraPosition(camera);
    if (this.positions.length < 600) this.positions.push(camera);
    this.baseline = Math.max(
      this.baseline,
      ...this.positions.map((p) => norm(sub(cameraPosition(p), position))),
    );
    if (!vio.landmarks) {
      if (this.candidate && vio.t / 1e9 - this.lastPlaneAt < 0.8) {
        this.candidate = {
          ...this.candidate,
          camera,
          selection: { outline: track.outline, hub: track.hub },
        };
        return this.candidate;
      }
      this.candidate = null;
      return null;
    }
    this.candidate = null;
    const points = faceLandmarks(
      vio.landmarks,
      camera,
      this.k,
      track.outline,
      track.hub,
    );
    this.count = points.length;
    const plane = fitPlane(points);
    if (!plane) {
      this.candidates = [];
      this.stability = 0;
      this.message =
        "Need more well-spread landmarks on the plate face. Move closer or include lettering.";
      return null;
    }
    this.residual = plane.residualM;
    const size = dimensions(track.outline, camera, this.k, plane);
    if (!size) {
      this.message =
        "Plate geometry is inconsistent. Try a slower, wider sweep.";
      return null;
    }
    const now = vio.t / 1e9;
    this.candidates.push({
      time: now,
      width: size.width,
      height: size.height,
      plane,
    });
    this.candidates = this.candidates.filter((c) => now - c.time < 2.5);
    const widths = this.candidates.map((c) => c.width),
      heights = this.candidates.map((c) => c.height);
    const spread = (a: number[]) => {
      const mean = a.reduce((s, v) => s + v, 0) / a.length;
      return (Math.max(...a) - Math.min(...a)) / mean;
    };
    const range = Math.max(spread(widths), spread(heights));
    const duration = now - this.candidates[0].time;
    const normalsAgree = this.candidates.every(
      (c) => Math.abs(dot(c.plane.normal, plane.normal)) > 0.995,
    );
    this.stability =
      Math.min(1, duration / 1.5) * Math.max(0, 1 - range / 0.08);
    if (this.baseline < 0.2) {
      this.message =
        "Move the phone sideways farther; rotation alone cannot establish scale.";
      return null;
    }
    if (
      this.candidates.length < 5 ||
      duration < 1.5 ||
      range > 0.04 ||
      !normalsAgree
    ) {
      this.message =
        "Keep scanning slowly until the plate dimensions stabilize.";
      return null;
    }
    this.message =
      "Geometry stable. Set the phone on its support, then finish the scan.";
    this.lastPlaneAt = now;
    this.candidate = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      intrinsics: this.k,
      camera,
      plane,
      selection: { outline: track.outline, hub: track.hub },
      width: this.width,
      height: this.height,
      widthM: size.width,
      heightM: size.height,
      baselineM: this.baseline,
      stability: 1 - range,
      cameraSettings: this.settings,
    };
    return this.candidate;
  }
}
