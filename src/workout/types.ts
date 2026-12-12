import type { CameraPreset } from "../capture/sensors";
import type { Exercise, Prescription, ProgramDocument, Unit } from "./schema";

export interface Settings {
  language: import("../i18n/index").LanguageChoice;
  units: Unit;
  increment: number;
  defaultRestSeconds: number;
  restSound: boolean;
  videoPolicy: "ask" | "never" | "always";
  cameraPreset: CameraPreset;
}
export const defaultSettings: Settings = {
  language: "auto",
  units: "kg",
  increment: 2.5,
  defaultRestSeconds: 120,
  restSound: true,
  videoPolicy: "ask",
  cameraPreset: "iphone17",
};
export interface Program {
  id: string;
  document: ProgramDocument;
  createdAt: string;
  updatedAt: string;
  startDate: string | null;
  active: boolean;
  moves: Record<string, string>;
  currentWeek?: number;
  weekStartedAt?: string;
}
export interface OneRmAttempt {
  id: string;
  exerciseId: string;
  weightKg: number;
  performedDate: string;
  recordedAt: string;
  successful: boolean;
  sourceSetId?: string;
  sourceWorkoutId?: string;
}
export interface RpeEstimate {
  value: number;
  upperBound: boolean;
  method: "velocity-loss-v1";
  confidence: "low";
  loss: number;
  fastest: number;
  last: number;
  reps: number;
}
export interface SetStats {
  volumeKg: number | null;
  e1rmKg: number | null;
  meanVelocity: number | null;
  peakVelocity: number | null;
  velocityLoss: number | null;
  estimatedRpe: RpeEstimate | null;
}
export interface SetLog {
  id: string;
  exercise: Exercise;
  block: number;
  round: number;
  position: number;
  superset: boolean;
  prescription: Prescription;
  targetLoadKg: number | null;
  exactLoadKg: number | null;
  oneRmId: string | null;
  restSeconds: number;
  actualWeightKg: number | null;
  actualReps: number | null;
  reportedRpe: number | null;
  status: "pending" | "completed" | "skipped";
  completedAt: string | null;
  notes: string;
  captureIds: string[];
  activeCaptureId: string | null;
  stats: SetStats;
  confirmOneRm: boolean;
  testSuccessful: boolean;
}
export interface Workout {
  id: string;
  name: string;
  programId: string;
  week: number;
  day: number;
  scheduledDate: string;
  trainingDate?: string;
  startedAt: string;
  finishedAt: string | null;
  status: "active" | "finished";
  units: Unit;
  sets: SetLog[];
  restDeadline: number | null;
  restStartedAt: number | null;
  restLabel: string;
  restSetId?: string;
  notes: string;
}
export interface Recording {
  id: string;
  workoutId: string;
  setId: string;
  captureId: string;
  createdAt: string;
  mimeType: string;
  status: "recording" | "ready" | "interrupted" | "failed";
  bytes: number;
  chunks: number;
  durationSeconds: number;
  error?: string;
}
export interface VideoChunk {
  recordingId: string;
  sequence: number;
  blob: Blob;
}
export interface ScheduleDay {
  program: Program;
  week: number;
  day: number;
  name: string;
  date: string;
  rest: boolean;
}
