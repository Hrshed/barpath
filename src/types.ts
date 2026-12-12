export type Point = [number, number];
export type Vec3 = [number, number, number];
/** Camera-to-world, scalar-first quaternion followed by translation. */
export type Pose = [number, number, number, number, number, number, number];
export interface Intrinsics {
  fx: number;
  fy: number;
  cx: number;
  cy: number;
}
export interface PlateSelection {
  outline: Point[];
  hub: Point;
}
export interface Plane {
  origin: Vec3;
  normal: Vec3;
  right: Vec3;
  up: Vec3;
  residualM: number;
  inliers: number;
}
export interface Calibration {
  id: string;
  createdAt: string;
  intrinsics: Intrinsics;
  camera: Pose;
  plane: Plane;
  selection: PlateSelection;
  width: number;
  height: number;
  widthM: number;
  heightM: number;
  baselineM: number;
  stability: number;
  cameraSettings: MediaTrackSettings;
}
export type Lift = "Squat" | "Bench press" | "Deadlift";
export interface VelocitySample {
  time: number;
  xM: number | null;
  yM: number | null;
  velocityMps: number | null;
  valid: boolean;
  confidence: number;
  latencyMs: number;
  reason?: string;
}
export interface Rep {
  number: number;
  start: number;
  end: number;
  meanMps: number;
  peakMps: number;
  travelM: number;
}
export interface Session {
  id: string;
  createdAt: string;
  lift: string;
  calibration: Calibration | null;
  samples: VelocitySample[];
  reps: Rep[];
  demo: boolean;
  interrupted?: string;
  workoutId?: string;
  setId?: string;
  recordingId?: string;
}
export interface ValidationTrial {
  id: string;
  createdAt: string;
  calibrationId: string;
  estimatedM: number;
  measuredM: number;
  errorPercent: number;
}
export interface TrackingResult {
  type: "track";
  t: number;
  outline: Point[];
  hub: Point;
  points: Point[];
  valid: boolean;
  confidence: number;
  backgroundPx: number;
  ms: number;
  reason?: string;
}
export interface VioResult {
  type: "result";
  t: number;
  camera: Float64Array;
  landmarks?: Float32Array;
  status: string;
  resets: number;
  connected: number;
  ms: number;
  sync?: {
    offsetMs: number;
    correlation: number;
    intervals: number;
    rateRadS: number;
    axisSpread: number;
    rotationErrorDeg: number;
    imuFromCamera: Float64Array;
  };
}
export type Phase =
  | "idle"
  | "starting"
  | "outline"
  | "hub"
  | "scan"
  | "ready"
  | "lifting"
  | "review";
export interface Diagnostics {
  fps: number;
  latencyMs: number;
  points: number;
  imuHz: number;
  backend: string;
  scanStatus: string;
  baselineM: number;
  landmarks: number;
  residualMm: number | null;
  stability: number;
  elapsed: number;
  warnings: string[];
}
