import { test, expect, type Page } from "@playwright/test";
import {
  blankProgram,
  defaultSet,
  type ProgramDocument,
} from "../../src/workout/schema";

async function open(page: Page) {
  await page.goto("./");
  await expect(
    page.getByRole("heading", { name: "Today’s training" }),
  ).toBeVisible();
  if (process.env.PAGES_TEST === "1")
    await expect
      .poll(() => page.evaluate(() => crossOriginIsolated).catch(() => false), {
        timeout: 30000,
      })
      .toBe(true);
}
async function importProgram(page: Page, document: ProgramDocument) {
  await page.getByRole("link", { name: "Plans", exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "program.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(document)),
  });
  await expect(
    page.getByRole("dialog", { name: "Import preview" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save new copy" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function activate(page: Page) {
  await page.getByRole("button", { name: "Activate", exact: true }).click();
  await page
    .getByRole("button", { name: /Activate My training block/ })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Start workout →" }).click();
  await expect(page.locator(".set-card")).toHaveCount(3);
}
async function tested(page: Page, weight: string, daysAgo: number) {
  await page.getByRole("link", { name: "Progress", exact: true }).click();
  await page.getByRole("link", { name: "1RM", exact: true }).click();
  await page.getByLabel("Test exercise").selectOption("barbell-back-squat");
  await page.getByLabel("Test weight (kg)").fill(weight);
  const date = await page.evaluate((days) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, daysAgo);
  await page.getByLabel("Test date").fill(date);
  await page.getByRole("button", { name: "Save explicit 1RM test" }).click();
  await expect(page.locator(".current-1rm")).toContainText(weight + " kg");
}

test("graphical planner creates and edits multiweek supersets and exports a valid program", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  await page.getByRole("link", { name: "Plans", exact: true }).click();
  await page.getByRole("button", { name: "+ New program" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Program name").fill("My gym block");
  await dialog.getByRole("button", { name: "+ Superset", exact: true }).click();
  await dialog.getByRole("button", { name: "Duplicate week" }).click();
  await dialog
    .getByRole("button", { name: "Save program", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "My gym block" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "View targets" }).click();
  await page
    .getByRole("dialog")
    .locator(".preview-week summary")
    .first()
    .click();
  await expect(page.getByRole("dialog")).toContainText("SUPERSET");
  await expect(page.getByRole("dialog")).toContainText("Week 2");
  await page.getByRole("button", { name: "Close dialog" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("barpath-program.json");
  expect(errors).toEqual([]);
});

test("percentage targets, draft resume, rest controls, partial finish, graphs and offline navigation", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 402, height: 874 });
  await open(page);
  await tested(page, "200", 7);
  await tested(page, "180", 1);
  const p = blankProgram();
  p.weeks[0].days[0].blocks[0].exercises[0].sets.forEach(
    (s) => (s.load = { kind: "percent1rm", percent: 75 }),
  );
  await importProgram(page, p);
  await activate(page);
  const first = page.locator(".set-card").first();
  await expect(first.getByLabel("Actual load (kg)")).toHaveValue("135");
  await expect(first.getByLabel("Actual load (kg)")).toHaveClass(
    /prescribed-value/,
  );
  await first.locator('summary[aria-label="Set options"]').click();
  await expect(first.getByLabel("Your RPE")).toHaveValue("");
  await first.getByLabel("Actual reps").fill("5");
  await first.getByLabel("Your RPE").fill("8.5");
  await first.locator('summary[aria-label="Set options"]').click();
  await first
    .getByRole("button", { name: "Complete set 1", exact: true })
    .click();
  await expect(
    first.getByRole("button", { name: "Undo completion of set 1" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("timer")).toBeVisible();
  await page
    .getByRole("button", { name: "Increase rest after set 1 by 15 seconds" })
    .click();
  await page
    .getByRole("button", { name: "Reduce rest after set 1 by 15 seconds" })
    .click();
  await page.getByRole("button", { name: "Edit rest after set 1" }).click();
  await page.getByRole("checkbox", { name: "Sound", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Sound", exact: true }),
  ).not.toBeChecked();
  await page.getByRole("button", { name: "Save rest", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("timer")).toBeVisible();
  await page
    .locator(".set-card")
    .first()
    .locator('summary[aria-label="Set options"]')
    .click();
  await expect(
    page.locator(".set-card").first().getByLabel("Your RPE"),
  ).toHaveValue("8.5");
  await tested(page, "160", 0);
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await expect(
    page.locator(".set-card").first().getByLabel("Actual load (kg)"),
  ).toHaveValue("135");
  await page
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await page.getByRole("button", { name: "Save & finish" }).click();
  await expect(
    page.getByRole("heading", { name: "Strength A", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/SKIPPED/)).toHaveCount(2);
  await expect(page.locator(".set-card").first()).toContainText(
    "5 reps × 135 kg · reported RPE 8.5",
  );
  const csv = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV", exact: true }).click();
  expect((await csv).suggestedFilename()).toMatch(/\.csv$/);
  await page.getByRole("link", { name: "Progress", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "Volume over time" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Metric", exact: true })
    .selectOption("e1rm");
  await page.getByText("View graph data", { exact: true }).click();
  await expect(page.locator("table")).toContainText("157.5");

  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.screenshot({
    path: "test-results/companion-progress-mobile.png",
    fullPage: true,
  });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(page.getByText("Ready offline", { exact: true })).toBeVisible({
    timeout: 30000,
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Progress", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Strength A ↗" }),
  ).toBeVisible();
  expect(
    await page.evaluate(async () => {
      const r = await fetch(new URL("rule.md", location.href));
      return r.ok && (await r.text()).includes("schemaVersion 1");
    }),
  ).toBe(true);
  await context.setOffline(false);
  expect(errors).toEqual([]);
});

test("cancel confirms and deletes only the active draft; invalid imports do not replace plans", async ({
  page,
}) => {
  await open(page);
  await importProgram(page, blankProgram());
  await activate(page);
  const first = page.locator(".set-card").first();
  await first.getByLabel("Actual load (kg)").fill("50");
  await first.locator('summary[aria-label="Set options"]').click();
  await first
    .getByLabel("Explicitly record this as a tested 1RM attempt on Finish")
    .click();
  await expect(
    first.getByLabel(
      "Explicitly record this as a tested 1RM attempt on Finish",
    ),
  ).toBeChecked();
  await first
    .getByRole("button", { name: "Complete set 1", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await page.getByRole("button", { name: "Save & finish" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "successful 1RM test must be a single",
  );
  await page.getByRole("button", { name: "Keep training" }).click();
  await page
    .getByRole("button", { name: "Cancel workout", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "lose all set logs, captures, and video recordings",
  );
  await page.getByRole("button", { name: "Keep training" }).click();
  await expect(page.locator(".set-card")).toHaveCount(3);
  await page
    .getByRole("button", { name: "Cancel workout", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Discard workout & recordings" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Today’s training" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start workout →" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Plans", exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"name":"oops"}'),
  });
  await expect(page.getByRole("alert")).toContainText("schemaVersion");
  await expect(
    page.getByRole("heading", { name: "My training block" }),
  ).toBeVisible();
});

test("saves a native encoded video locally, replays after reload, and deletes video while keeping metrics", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        const c = document.createElement("canvas");
        c.width = 320;
        c.height = 480;
        const g = c.getContext("2d")!;
        let i = 0;
        const timer = setInterval(() => {
          g.fillStyle = `hsl(${i++ % 360},50%,30%)`;
          g.fillRect(0, 0, 320, 480);
          g.fillStyle = "white";
          g.fillText("Recorded locally " + i, 20, 40);
        }, 50);
        const stream = c.captureStream(20);
        const track = stream.getVideoTracks()[0],
          stop = track.stop.bind(track);
        track.stop = () => {
          clearInterval(timer);
          stop();
        };
        return stream;
      },
    });
  });
  await open(page);
  const p = blankProgram();
  p.exercises.push({ id: "cable-row", name: "Cable row", velocityLift: null });
  p.weeks[0].days[0].blocks[0].exercises[0] = {
    exerciseId: "cable-row",
    sets: [1, 2, 3].map(() => ({
      ...defaultSet(),
      load: { kind: "fixed", weight: 40 },
    })),
  };
  await importProgram(page, p);
  await activate(page);
  await page
    .locator(".set-card")
    .first()
    .locator('summary[aria-label="Set options"]')
    .click();
  await page
    .locator(".set-card")
    .first()
    .getByRole("button", { name: "Record video", exact: false })
    .click();
  await page.getByRole("button", { name: "Open camera", exact: true }).click();
  await page
    .getByRole("button", { name: "Start capture", exact: true })
    .click();
  await expect(page.getByText("● Recording", { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((r) => {
          const q = indexedDB.open("barpath");
          q.onsuccess = () => r(q.result);
        });
        const result = await new Promise<number>((r) => {
          const q = db
            .transaction("videoChunks")
            .objectStore("videoChunks")
            .count();
          q.onsuccess = () => r(q.result);
        });
        db.close();
        return result;
      }),
    )
    .toBeGreaterThan(0);
  await page
    .getByRole("button", { name: "Save take & complete set", exact: false })
    .click();
  await expect(page.getByRole("status")).toContainText("set completed");
  await page.getByRole("button", { name: "Close camera", exact: true }).click();
  await page.reload();
  const card = page.locator(".set-card").first();
  await card.getByText(/1 saved take/).click();
  const player = card.locator('video[aria-label="Saved set video"]');
  await expect(player).toBeVisible();
  await expect
    .poll(() => player.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(1);
  const download = page.waitForEvent("download");
  await card.getByRole("link", { name: "Download video" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.(mp4|webm)$/);
  await card.getByRole("button", { name: "Delete video only" }).click();
  await expect(card.locator("video")).toHaveCount(0);
  await expect(
    card.getByRole("button", { name: "Undo completion of set 1" }),
  ).toBeVisible();
  await expect(card).toContainText("Metrics only");
  // A full video store must not stop set metrics and completion from saving.
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (
      value: unknown,
      key?: IDBValidKey,
    ) {
      if (this.name === "videoChunks") {
        (window as unknown as { quotaWrites: number }).quotaWrites =
          ((window as unknown as { quotaWrites: number }).quotaWrites ?? 0) + 1;
        throw new DOMException(
          "Simulated video storage quota",
          "QuotaExceededError",
        );
      }
      return key === undefined
        ? original.call(this, value)
        : original.call(this, value, key);
    };
  });
  const second = page.locator(".set-card").nth(1);
  await second.locator('summary[aria-label="Set options"]').click();
  await second
    .getByRole("button", { name: "Record video", exact: false })
    .click();
  await page.getByRole("button", { name: "Open camera", exact: true }).click();
  await page
    .getByRole("button", { name: "Start capture", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { quotaWrites: number }).quotaWrites ?? 0,
      ),
    )
    .toBeGreaterThan(0);
  await page
    .getByRole("button", { name: "Save take & complete set", exact: false })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Video could not be fully saved",
  );
  await page.getByRole("button", { name: "Close camera", exact: true }).click();
  await expect(
    second.getByRole("button", { name: "Undo completion of set 2" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page
      .locator(".set-card")
      .nth(1)
      .getByRole("button", { name: "Undo completion of set 2" }),
  ).toBeVisible();
});

test("compact focus quotas, free session order, calendar and grouped sets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await open(page);
  const p = blankProgram();
  const template = structuredClone(p.weeks[0].days[0]);
  p.weeks[0].days = [
    "Push A",
    "Pull A",
    "Legs A",
    "Push B",
    "Pull B",
    "Legs B",
  ].map((name, i) => ({
    ...structuredClone(template),
    day: i + 1,
    name,
    focus: name.split(" ")[0],
    blocks: template.blocks.map((b) => ({
      ...structuredClone(b),
      exercises: b.exercises.map((e) => ({
        ...e,
        sets: e.sets.map((s) => ({
          ...s,
          load: { kind: "fixed" as const, weight: 40 },
        })),
      })),
    })),
  }));
  p.weeks[0].quota = [
    { focus: "Push", sessions: 2 },
    { focus: "Pull", sessions: 2 },
    { focus: "Legs", sessions: 2 },
  ];
  p.weeks.push({ ...structuredClone(p.weeks[0]), week: 2 });
  await importProgram(page, p);
  await page.getByRole("button", { name: "Activate", exact: true }).click();
  await page
    .getByRole("button", { name: /Activate My training block/ })
    .click();
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page.locator(".session-tile")).toHaveCount(6);
  await expect(page.locator(".quota-strip")).toContainText("Push 0/2");
  expect(
    await page
      .locator(".week-hub")
      .evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
      ),
  ).toBe(2);
  await page.screenshot({
    path: "test-results/week-hub-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: /Calendar ·/ }).click();
  await expect(
    page.getByRole("region", { name: "Training calendar" }),
  ).toBeVisible();
  await expect(page.locator(".calendar-grid button")).toHaveCount(42);
  await page
    .locator(".session-tile")
    .filter({ hasText: "Pull B" })
    .getByRole("button", { name: "Start workout →" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Pull B", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".exercise-bubble")).toHaveCount(1);
  await expect(page.locator(".exercise-bubble .set-tick")).toHaveCount(3);
  await page
    .getByRole("button", { name: "Complete set 1", exact: true })
    .click();
  await expect(
    page.locator(".exercise-bubble").getByRole("timer"),
  ).toBeVisible();
  await page.getByRole("link", { name: "Velocity", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Today", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Pull B", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await page.getByRole("button", { name: "Save & finish" }).click();
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page.locator(".quota-strip")).toContainText("Pull 1/2");
  await expect(
    page.locator(".session-tile").filter({ hasText: "Push A" }),
  ).toContainText("UP NEXT");
  await page.getByRole("combobox", { name: "Program week" }).selectOption("2");
  await expect(page.locator(".quota-strip")).toContainText("Pull 0/2");
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await page.screenshot({
    path: "test-results/flexible-today-mobile.png",
    fullPage: true,
  });
});

test("train a day without collapsing sections, repeated targets or scroll jumps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await open(page);
  const p = blankProgram();
  const work = () => ({
    ...defaultSet(),
    load: { kind: "fixed" as const, weight: 50 },
  });
  const warm = () => ({
    ...defaultSet(),
    kind: "warmup" as const,
    reps: { kind: "fixed" as const, count: 10 },
    load: { kind: "fixed" as const, weight: 20 },
  });
  p.exercises.push({ id: "push-up", name: "Push-up", velocityLift: null });
  p.weeks[0].days[0].blocks = [
    {
      kind: "straight",
      exercises: [
        {
          exerciseId: "barbell-back-squat",
          sets: [warm(), warm(), work(), work(), work()],
        },
      ],
    },
    {
      kind: "straight",
      exercises: [
        {
          exerciseId: "push-up",
          sets: [
            warm(),
            warm(),
            ...Array.from({ length: 3 }, () => ({
              ...work(),
              load: { kind: "bodyweight" as const },
              reps: { kind: "range" as const, min: 8, max: 12 },
            })),
          ],
        },
      ],
    },
  ];
  await importProgram(page, p);
  await page.getByRole("button", { name: "Activate", exact: true }).click();
  await page
    .getByRole("button", { name: /Activate My training block/ })
    .click();
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Start workout →" }).click();
  const warmups = page.locator("#group-warmups"),
    squat = page.locator("#group-block-0"),
    push = page.locator("#group-block-1");
  await expect(warmups).toHaveCount(1);
  await expect(warmups.locator(".set-card")).toHaveCount(4);
  await expect(page.locator(".target-line")).toHaveCount(0);
  await warmups
    .getByRole("button", { name: "Edit rest after set 1", exact: true })
    .click();
  await page.getByLabel("Seconds", { exact: true }).fill("45");
  await page.getByRole("button", { name: "Save rest", exact: true }).click();
  await expect(warmups.getByRole("timer")).toHaveCount(0);
  for (const i of [1, 2, 6, 7]) {
    const tick = warmups.getByRole("button", {
      name: `Complete set ${i}`,
      exact: true,
    });
    await tick.evaluate((el) =>
      el.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    const scroll = await page.evaluate(() => scrollY);
    await tick.click();
    await expect(
      warmups.getByRole("button", {
        name: `Undo completion of set ${i}`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(warmups).toHaveAttribute("open", "");
    expect(
      Math.abs((await page.evaluate(() => scrollY)) - scroll),
    ).toBeLessThan(8);
  }
  await expect(warmups).toHaveCSS("--fill", "100%");
  await warmups
    .getByRole("button", { name: /Next · Barbell back squat/ })
    .click();
  await expect(squat).toHaveAttribute("open", "");
  const first = squat.locator(".set-card").first();
  await expect(first.getByLabel("Actual load (kg)")).toHaveValue("50");
  await expect(first.getByLabel("Actual load (kg)")).toHaveClass(
    /prescribed-value/,
  );
  await first.locator('summary[aria-label="Set options"]').click();
  await expect(first.getByLabel("Your RPE")).toHaveValue("");
  await expect(first.getByLabel("Your RPE")).toHaveAttribute(
    "placeholder",
    "8",
  );
  await first.locator('summary[aria-label="Set options"]').click();
  await first.getByLabel("Actual load (kg)").fill("55");
  await expect(first.getByLabel("Actual load (kg)")).not.toHaveClass(
    /prescribed-value/,
  );
  await squat
    .getByRole("button", { name: "Edit rest after set 3", exact: true })
    .click();
  await page.getByLabel("Seconds", { exact: true }).fill("90");
  await page.getByRole("button", { name: "Save rest", exact: true }).click();
  await expect(squat.getByRole("timer")).toHaveCount(0);
  await first
    .getByRole("button", { name: "Complete set 3", exact: true })
    .click();
  await expect(squat).toHaveAttribute("open", "");
  await expect(squat.getByRole("timer")).toHaveText(/1:(29|30)/);
  await squat
    .getByRole("button", { name: "Edit rest after set 3", exact: true })
    .click();
  await page.getByLabel("Seconds", { exact: true }).fill("30");
  await page.getByRole("button", { name: "Save rest", exact: true }).click();
  await squat
    .getByRole("button", {
      name: "Reduce rest after set 3 by 15 seconds",
      exact: true,
    })
    .click();
  await expect(squat.getByRole("timer")).toHaveText(/0:(14|15)/);
  await squat
    .getByRole("button", {
      name: "Increase rest after set 3 by 15 seconds",
      exact: true,
    })
    .click();
  await expect(squat.getByRole("timer")).toHaveText(/0:(28|29|30)/);
  await squat.getByRole("button", { name: "Skip rest", exact: true }).click();
  await page.screenshot({
    path: "test-results/training-day-current-mobile.png",
    fullPage: true,
  });
  for (const i of [4, 5])
    await squat
      .getByRole("button", { name: `Complete set ${i}`, exact: true })
      .click();
  await expect(squat).toHaveAttribute("open", "");
  await expect(squat).toHaveCSS("--fill", "100%");
  await squat.getByRole("button", { name: /Next · Push-up/ }).click();
  await expect(push).toHaveAttribute("open", "");
  await expect(
    push.locator(".set-card").first().getByLabel("Actual load (kg)"),
  ).toHaveAttribute("placeholder", "BW");
  for (const i of [8, 9, 10]) {
    const row = push.locator(".set-card").nth(i - 8);
    await row.getByLabel("Actual reps").fill("10");
    await row
      .getByRole("button", { name: `Complete set ${i}`, exact: true })
      .click();
  }
  await expect(push).toHaveAttribute("open", "");
  await page.screenshot({
    path: "test-results/training-day-complete-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await page.getByRole("button", { name: "Save & finish" }).click();
  await expect(page.getByText(/SKIPPED/)).toHaveCount(0);
  await expect(page.locator(".set-card").last()).toContainText(
    "10 reps × bodyweight · reported RPE —",
  );
});

test("reference table, quick sessions, on-the-fly library, and unified 1RM progress", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await open(page);
  await expect(
    page.getByRole("navigation", { name: "Main navigation" }).getByRole("link"),
  ).toHaveCount(4);
  await page
    .getByRole("button", { name: "Quick workout", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Rename workout", exact: true })
    .click();
  await page.getByLabel("Workout name", { exact: true }).fill("Extra session");
  await page.getByRole("button", { name: "Save name", exact: true }).click();
  await page
    .getByRole("button", { name: "Add exercises", exact: false })
    .click();
  await page
    .getByRole("searchbox", { name: "Search exercises" })
    .fill("back squat");
  await page.getByRole("button", { name: /^Barbell back squat/ }).click();
  await page.getByLabel("Sets", { exact: true }).fill("2");
  await page.getByLabel("Reps", { exact: true }).fill("5");
  await page.getByLabel("Load (kg)", { exact: true }).fill("40");
  await page.getByRole("button", { name: "Add exercise", exact: true }).click();
  const group = page.locator(".exercise-bubble").first();
  await expect(group.locator(".set-table-header")).toContainText("Previous");
  await expect(group.locator(".previous-set").first()).toHaveText("—");
  await group.getByRole("button", { name: "Record", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Video only", exact: false }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Close camera", exact: true }).click();
  await group.getByRole("button", { name: "Velocity", exact: true }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Velocity", exact: false }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Close camera", exact: true }).click();
  await group
    .getByRole("button", { name: "Complete set 1", exact: true })
    .click();
  await group.getByRole("button", { name: "Add Set", exact: false }).click();
  await expect(group.locator(".set-card")).toHaveCount(3);
  for (const n of [2, 3])
    await group
      .getByRole("button", { name: `Complete set ${n}`, exact: true })
      .click();
  await page
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await page.getByRole("button", { name: "Save & finish" }).click();
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await page
    .getByRole("button", { name: "Quick workout", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add exercises", exact: false })
    .click();
  await page
    .getByRole("searchbox", { name: "Search exercises" })
    .fill("back squat");
  await page.getByRole("button", { name: /^Barbell back squat/ }).click();
  await page.getByLabel("Sets", { exact: true }).fill("2");
  await page.getByLabel("Load (kg)", { exact: true }).fill("42.5");
  await page.getByRole("button", { name: "Add exercise", exact: true }).click();
  await expect(page.locator(".previous-set").first()).toHaveText("40 × 5");
  await page.screenshot({
    path: "test-results/reference-workout-mobile.png",
    fullPage: true,
  });
  await expect(page.getByText("Ready offline", { exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await page
    .getByRole("button", { name: "Add exercises", exact: false })
    .click();
  await page
    .getByRole("searchbox", { name: "Search exercises" })
    .fill("dumbbell bench");
  await expect(
    page.getByRole("button", { name: "Dumbbell Bench Press ＋", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await context.setOffline(false);
  await page.getByRole("link", { name: "Progress", exact: true }).click();
  await page.getByRole("link", { name: "1RM", exact: true }).click();
  await expect(page.locator(".one-rm-lifts>button")).toHaveCount(5);
  await page.getByRole("button", { name: /Overhead press/i }).click();
  await page.getByLabel("Test weight (kg)").fill("60");
  await page.getByRole("button", { name: "Save explicit 1RM test" }).click();
  await expect(page.locator(".current-1rm")).toContainText("60 kg");
  await page
    .getByRole("button", { name: "Other exercise", exact: false })
    .click();
  await page
    .getByRole("searchbox", { name: "Search exercises" })
    .fill("dumbbell bench");
  await page
    .getByRole("button", { name: "Dumbbell Bench Press ＋", exact: true })
    .click();
  await page.getByLabel("Test weight (kg)").fill("40");
  await page.getByRole("button", { name: "Save explicit 1RM test" }).click();
  await expect(page.locator(".current-1rm")).toContainText("40 kg");
  await expect(
    page.getByRole("link", { name: "Compare on Strength Level", exact: false }),
  ).toHaveAttribute("target", "_blank");
  await page.screenshot({
    path: "test-results/one-rm-mobile.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Extra session ↗", exact: true }),
  ).toBeVisible();
});
