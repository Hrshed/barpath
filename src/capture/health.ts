export async function checkEngines(): Promise<string> {
  const tracker = new Worker(
    new URL("../workers/tracker.ts", import.meta.url),
    { type: "module" },
  );
  const vio = new Worker(appUrl("vendor/vio/worker.js"), { type: "module" });
  const check = (worker: Worker, name: string) =>
    new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`${name} timed out`)),
        30000,
      );
      worker.onerror = (e) => {
        clearTimeout(timer);
        reject(new Error(`${name}: ${e.message}`));
      };
      worker.onmessage = (e) => {
        if (e.data.type === "ready") {
          clearTimeout(timer);
          resolve(
            name === "VIO"
              ? `${e.data.threads} WASM thread${e.data.threads === 1 ? "" : "s"}`
              : "OpenCV ready",
          );
        }
        if (e.data.type === "error") {
          clearTimeout(timer);
          reject(new Error(`${name}: ${e.data.message}`));
        }
      };
      worker.postMessage({ type: "init", threads: crossOriginIsolated });
    });
  try {
    return (
      await Promise.all([check(tracker, "OpenCV"), check(vio, "VIO")])
    ).join(" · ");
  } finally {
    tracker.terminate();
    vio.terminate();
  }
}
import { appUrl } from "../urls";
