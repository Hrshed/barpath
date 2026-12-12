import { openDB } from "idb";
import type { Session, ValidationTrial } from "./types";

let connection: ReturnType<typeof openDB> | null = null;
export const database = () =>
  (connection ??= openDB("barpath", 2, {
    upgrade(db, oldVersion, _new, tx) {
      if (oldVersion < 1) {
        db.createObjectStore("sessions", { keyPath: "id" });
        db.createObjectStore("validation", { keyPath: "id" });
      }
      if (oldVersion < 2) {
        tx.objectStore("sessions").createIndex("byWorkout", "workoutId");
        db.createObjectStore("programs", { keyPath: "id" });
        db.createObjectStore("exercises", { keyPath: "id" });
        db.createObjectStore("oneRmAttempts", { keyPath: "id" });
        const workouts = db.createObjectStore("workouts", { keyPath: "id" });
        workouts.createIndex("byStatus", "status");
        db.createObjectStore("settings", { keyPath: "key" });
        const recordings = db.createObjectStore("recordings", {
          keyPath: "id",
        });
        recordings.createIndex("byWorkout", "workoutId");
        const chunks = db.createObjectStore("videoChunks", {
          keyPath: ["recordingId", "sequence"],
        });
        chunks.createIndex("byRecording", "recordingId");
      }
    },
    blocked() {
      if (typeof window !== "undefined")
        window.dispatchEvent(new Event("barpath-storage-blocked"));
    },
    blocking() {
      void connection?.then((db) => db.close());
      connection = null;
    },
    terminated() {
      connection = null;
    },
  }).catch((error) => {
    connection = null;
    throw error;
  }));
export async function saveSession(session: Session) {
  const db = await database();
  await db.put("sessions", session);
}
export async function listSessions(): Promise<Session[]> {
  const db = await database();
  return (await db.getAll("sessions"))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((s) => !s.workoutId);
}
export async function removeSession(id: string) {
  const db = await database();
  await db.delete("sessions", id);
}
export async function saveTrial(trial: ValidationTrial) {
  const db = await database();
  await db.put("validation", trial);
}
export async function listTrials(): Promise<ValidationTrial[]> {
  const db = await database();
  return db.getAll("validation");
}
export function download(name: string, content: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
