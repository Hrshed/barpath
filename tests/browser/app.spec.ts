import { test, expect } from "@playwright/test";
import { readdirSync } from "node:fs";
import type { Page } from "@playwright/test";

async function openApp(page: Page) {
  await page.goto("./");
  if (process.env.PAGES_TEST === "1") {
    await expect
      .poll(() => page.evaluate(() => crossOriginIsolated).catch(() => false), {
        timeout: 30000,
      })
      .toBe(true);
  }
  await page.goto("./#/measure");
}

test("sample session, export, empty history, and mobile layout", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openApp(page);
  await expect(
    page.getByRole("heading", { name: "Every rep tells a story." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Explore a sample" }).click();
  await expect(page.getByText("SAMPLE SESSION", { exact: true })).toBeVisible();
  await expect(page.locator(".rep-table tbody tr")).toHaveCount(4);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toBe("barpath-sample.csv");
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your first set starts here." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Measure", exact: true }).click();
  await page.setViewportSize({ width: 402, height: 874 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  const drawn = () =>
    page
      .locator(".velocity-chart canvas")
      .evaluate((element: HTMLCanvasElement) => {
        const pixels = element
          .getContext("2d")!
          .getImageData(0, 0, element.width, element.height).data;
        let visible = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) visible++;
        return visible;
      });
  await expect.poll(drawn).toBeGreaterThan(1000);
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 960 });
  await expect.poll(drawn).toBeGreaterThan(1000);
  await page.screenshot({ path: "test-results/desktop.png", fullPage: true });
  expect(errors).toEqual([]);
});

test("loads the actual OpenCV and multithreaded VIO binaries", async ({
  page,
}) => {
  await openApp(page);
  await page
    .getByRole("button", { name: "Calibration lab", exact: true })
    .click();
  await page.getByRole("button", { name: "Check vision engines" }).click();
  await expect(page.getByRole("status")).toContainText("OpenCV ready", {
    timeout: 40000,
  });
  await expect(page.getByRole("status")).toContainText("WASM thread");
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
});

test("VIO processes a camera frame with IMU data using the shipped CPU build", async ({
  page,
}) => {
  await openApp(page);
  const result = await page.evaluate(
    () =>
      new Promise<{ status: string; camera: number[] }>((resolve, reject) => {
        const w = new Worker(new URL("vendor/vio/worker.js", location.href), {
          type: "module",
        });
        const timer = setTimeout(() => {
          w.terminate();
          reject(new Error("VIO frame timed out"));
        }, 30000);
        const finish = () => {
          clearTimeout(timer);
          w.terminate();
        };
        w.onmessage = (e) => {
          const m = e.data;
          if (m.type === "error") {
            finish();
            reject(new Error(m.message));
          }
          if (m.type === "ready")
            w.postMessage({
              type: "start",
              rig: {
                width: 120,
                height: 160,
                fx: 120,
                fy: 120,
                cx: 60,
                cy: 80,
                distortion: [0, 0, 0, 0],
                imuFromCamera: [0, 1, 0, 0, 0.02, 0.06, -0.005],
                imuRateHz: 60,
                accelNoise: 0.0144,
                gyroNoise: 0.0072,
                accelBiasWalk: 2.1e-5,
                gyroBiasWalk: 5.1e-6,
                frameRateHz: 30,
              },
              gpu: false,
              watchdog: { enabled: true, stillStart: false },
            });
          if (m.type === "started") {
            const imu = new Float64Array(
              Array.from({ length: 80 }, (_, i) => [
                Math.round((i / 60) * 1e9),
                0,
                0,
                0,
                0,
                9.81,
                0,
              ]).flat(),
            );
            w.postMessage({ type: "imu", samples: imu.buffer }, [imu.buffer]);
            const gray = new Uint8Array(120 * 160);
            for (let y = 0; y < 160; y++)
              for (let x = 0; x < 120; x++)
                gray[y * 120 + x] =
                  ((Math.floor(x / 8) + Math.floor(y / 8)) % 2) * 200 + 30;
            w.postMessage(
              {
                type: "frame",
                t: 1e9,
                gray: gray.buffer,
                width: 120,
                height: 160,
              },
              [gray.buffer],
            );
          }
          if (m.type === "result") {
            finish();
            resolve({ status: m.status, camera: Array.from(m.camera) });
          }
        };
        w.onerror = (e) => {
          finish();
          reject(new Error(e.message));
        };
        w.postMessage({ type: "init", threads: false });
      }),
  );
  expect(["init", "track", "wait"]).toContain(result.status);
  expect(result.camera).toHaveLength(7);
  expect(result.camera.every(Number.isFinite)).toBe(true);
});

test("actual optical flow tracks the hub through a translated textured plate", async ({
  page,
}) => {
  await openApp(page);
  const asset = readdirSync("dist/assets").find(
    (p) => p.startsWith("tracker-") && p.endsWith(".js"),
  )!;
  const result = await page.evaluate(
    (url) =>
      new Promise<{
        valid: boolean;
        hub: number[];
        backgroundPx: number;
        reason?: string;
      }>((resolve, reject) => {
        const w = new Worker(url, { type: "module" });
        const timeout = setTimeout(() => {
          w.terminate();
          reject(new Error("Optical-flow fixture timed out"));
        }, 15000);
        let frames = 0;
        function frame(step: number) {
          const gray = new Uint8Array(240 * 320),
            dy = -4 * step;
          for (let y = 0; y < 320; y++)
            for (let x = 0; x < 240; x++) {
              const plate =
                x >= 70 && x <= 170 && y >= 110 + dy && y <= 210 + dy;
              const xx = x + (plate ? 17 : 113),
                yy = y - (plate ? dy : 0) + (plate ? 43 : 131);
              gray[y * 240 + x] =
                40 +
                (((Math.imul(xx, 73856093) ^ Math.imul(yy, 19349663)) >>> 0) %
                  160);
            }
          w.postMessage(
            {
              type: "frame",
              t: step * 33e6,
              gray: gray.buffer,
              width: 240,
              height: 320,
            },
            [gray.buffer],
          );
        }
        w.onmessage = (e) => {
          const m = e.data;
          if (m.type === "error") {
            clearTimeout(timeout);
            w.terminate();
            reject(new Error(m.message));
          }
          if (m.type === "ready")
            w.postMessage({
              type: "calibration",
              calibration: {
                id: "fixture",
                createdAt: "",
                width: 240,
                height: 320,
                widthM: 2 / 3,
                heightM: 2 / 3,
                baselineM: 0.4,
                stability: 1,
                cameraSettings: {},
                camera: [Math.SQRT1_2, -Math.SQRT1_2, 0, 0, 0, -2, 0],
                intrinsics: { fx: 300, fy: 300, cx: 120, cy: 160 },
                plane: {
                  origin: [0, 0, 0],
                  normal: [0, -1, 0],
                  right: [1, 0, 0],
                  up: [0, 0, 1],
                  residualM: 0,
                  inliers: 30,
                },
                selection: {
                  outline: [
                    [70, 110],
                    [170, 110],
                    [170, 210],
                    [70, 210],
                  ],
                  hub: [120, 160],
                },
              },
            });
          if (m.type === "calibrated") frame(0);
          if (m.type === "track") {
            if (frames++ === 0) frame(1);
            else {
              clearTimeout(timeout);
              w.terminate();
              resolve(m);
            }
          }
        };
        w.onerror = (e) => {
          clearTimeout(timeout);
          w.terminate();
          reject(new Error(e.message));
        };
        w.postMessage({ type: "init" });
      }),
    `${process.env.BASE_PATH || "/"}assets/${asset}`,
  );
  expect(result.valid, result.reason).toBe(true);
  expect(result.hub[0]).toBeCloseTo(120, 0);
  expect(Math.abs(result.hub[1] - 156)).toBeLessThan(0.5);
  expect(result.backgroundPx).toBeLessThan(0.5);
});

test("denied motion permission releases the acquired camera stream", async ({
  page,
}) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await page.addInitScript(() => {
    Object.defineProperty(DeviceMotionEvent, "requestPermission", {
      value: () => Promise.resolve("denied"),
      configurable: true,
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 480;
        const stream = canvas.captureStream(30);
        const track = stream.getVideoTracks()[0];
        const stop = track.stop.bind(track);
        track.stop = () => {
          (window as unknown as { cameraStopped: boolean }).cameraStopped =
            true;
          stop();
        };
        return stream;
      },
      configurable: true,
    });
  });
  await openApp(page);
  await page.getByRole("button", { name: /^Start camera/ }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Motion access was denied",
  );
  expect(
    await page.evaluate(
      () => (window as unknown as { cameraStopped: boolean }).cameraStopped,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: /^Start camera/ }),
  ).toBeVisible();
});

test("cancelling a pending camera request releases its eventual stream", async ({
  page,
}) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: () =>
        new Promise<MediaStream>((resolve) => {
          (window as unknown as { releaseCamera: () => void }).releaseCamera =
            () => {
              const canvas = document.createElement("canvas");
              const stream = canvas.captureStream(30),
                track = stream.getVideoTracks()[0];
              const stop = track.stop.bind(track);
              track.stop = () => {
                (
                  window as unknown as { cameraStopped: boolean }
                ).cameraStopped = true;
                stop();
              };
              resolve(stream);
            };
        }),
    });
  });
  await openApp(page);
  await page.getByRole("button", { name: /^Start camera/ }).click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.evaluate(() =>
    (window as unknown as { releaseCamera: () => void }).releaseCamera(),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { cameraStopped: boolean }).cameraStopped,
      ),
    )
    .toBe(true);
  await expect(
    page.getByRole("button", { name: /^Start camera/ }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("stores and removes real session records, and records independent scale validation", async ({
  page,
}) => {
  await openApp(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("barpath", 2);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const session = {
      id: "fixture",
      createdAt: "2026-12-12T12:00:00Z",
      lift: "Deadlift",
      samples: [],
      reps: [],
      demo: false,
      calibration: {
        id: "scan-fixture",
        widthM: 0.375,
        heightM: 0.375,
        plane: {},
        intrinsics: {},
        camera: [],
        selection: { outline: [], hub: [0, 0] },
        width: 360,
        height: 480,
      },
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("sessions", "readwrite");
      tx.objectStore("sessions").put(session);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page.locator(".session-open").filter({ hasText: "Deadlift" }).click();
  await page
    .getByRole("button", { name: "Calibration lab", exact: true })
    .click();
  await page.getByLabel("Measured horizontal width (cm)").fill("36");
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.locator(".rep-table tbody")).toContainText("+4.2%");
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page.getByRole("button", { name: /Delete Deadlift session/ }).click();
  await expect(
    page.getByRole("heading", { name: "Your first set starts here." }),
  ).toBeVisible();
});

test("reopens offline with cached vision assets", async ({ page, context }) => {
  await openApp(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect(page.locator("footer")).toContainText("READY OFFLINE", {
    timeout: 45000,
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("button", { name: /^Start camera/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Calibration lab", exact: true })
    .click();
  await page.getByRole("button", { name: "Check vision engines" }).click();
  await expect(page.getByRole("status")).toContainText("OpenCV ready", {
    timeout: 40000,
  });
  await context.setOffline(false);
});
