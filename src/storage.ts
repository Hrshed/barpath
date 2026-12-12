import { openDB } from "idb";
import type { Session, ValidationTrial } from "./types";

let connection: ReturnType<typeof openDB> | null = null;
const database = () =>
  (connection ??= openDB("barpath", 1, {
    upgrade(db) {
      db.createObjectStore("sessions", { keyPath: "id" });
      db.createObjectStore("validation", { keyPath: "id" });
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
  return (await db.getAll("sessions")).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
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
