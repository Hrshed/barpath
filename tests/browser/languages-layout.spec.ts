import { test, expect, type Page } from "@playwright/test";
import { blankProgram } from "../../src/workout/schema";
import { createWorkout } from "../../src/workout/logic";
import { defaultSettings, type Program } from "../../src/workout/types";
import en from "../../src/i18n/en.json" with { type: "json" };
import de from "../../src/i18n/de.json" with { type: "json" };
import tr from "../../src/i18n/tr.json" with { type: "json" };
import zh from "../../src/i18n/zh.json" with { type: "json" };

async function settled(page: Page) {
  await expect(page.locator(".companion-main h1").first()).toBeVisible();
  if (process.env.PAGES_TEST === "1")
    await expect
      .poll(() => page.evaluate(() => crossOriginIsolated))
      .toBe(true);
}
async function fits(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const problems: string[] = [];
        if (document.documentElement.scrollWidth > innerWidth)
          problems.push(
            `page overflow ${location.hash} @${innerWidth}: ${document.documentElement.scrollWidth}; ` +
              [...document.querySelectorAll("*")]
                .filter((el) => {
                  const r = el.getBoundingClientRect();
                  return r.width && r.right > innerWidth + 1;
                })
                .map((el) => el.tagName + "." + el.className)
                .join(", "),
          );
        for (const el of document.querySelectorAll<HTMLElement>(
          "button, input, select, textarea, .session-tile, .hub-toolbar, .month-calendar",
        )) {
          const r = el.getBoundingClientRect(),
            style = getComputedStyle(el);
          if (!r.width || !r.height || style.visibility === "hidden") continue;
          if (r.left < -1 || r.right > innerWidth + 1)
            problems.push(
              `${el.tagName}.${el.className}: ${r.left}..${r.right}`,
            );
          if (el.tagName === "BUTTON" && el.scrollWidth > el.clientWidth + 2)
            problems.push(`button text clipped: ${el.textContent}`);
          if (el.matches("input[type=date]")) {
            const parent = el.parentElement!.getBoundingClientRect();
            if (r.left < parent.left - 1 || r.right > parent.right + 1)
              problems.push("date exceeds its label");
          }
        }
        return problems;
      }),
    )
    .toEqual([]);
}
function fixture() {
  const document = blankProgram();
  document.name = "My original program · Özel antrenman";
  document.trainingStyle = "Full body";
  const original = structuredClone(document.weeks[0].days[0]);
  document.weeks[0].days = ["Lower", "Chest", "Back"].map((name, i) => ({
    ...structuredClone(original),
    name,
    day: i + 1,
    emphasis: `${name} emphasis`,
  }));
  document.weeks[0].restDays = 1;
  const program: Program = {
    id: "layout-program",
    document,
    createdAt: "2026-03-01T12:00:00Z",
    updatedAt: "2026-03-01T12:00:00Z",
    startDate: "2026-03-01",
    active: true,
    moves: {},
  };
  const workouts = ["2026-03-07", "2026-03-08", "2026-03-10", "2026-03-13"].map(
    (date) => {
      const w = createWorkout(
        program,
        1,
        document.weeks[0].days[0],
        [],
        defaultSettings,
        date,
      );
      w.programId = "prior-program";
      w.trainingDate = date;
      w.status = "finished";
      w.finishedAt = date + "T13:00:00Z";
      w.sets[0].status = "completed";
      return w;
    },
  );
  return { program, workouts };
}
async function seed(page: Page) {
  await page.evaluate(async ({ program, workouts }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("barpath");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["programs", "workouts"], "readwrite");
      tx.objectStore("programs").put(program);
      workouts.forEach((w) => tx.objectStore("workouts").put(w));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, fixture());
  await page.reload();
  await settled(page);
}

for (const [device, language, dict] of [
  ["de-DE", "de", de],
  ["tr-TR", "tr", tr],
  ["zh-CN", "zh", zh],
  ["fr-FR", "en", en],
] as const) {
  test(`${device}: device fallback, saved override, calendar continuity and responsive screens`, async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({
      baseURL,
      locale: device,
      viewport: { width: 402, height: 874 },
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      await page.clock.setFixedTime(new Date("2026-03-14T12:00:00"));
      await page.goto("./");
      await settled(page);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator(".companion-main h1")).toHaveText(
        dict["Today’s training"],
      );
      await seed(page);
      await expect(page.locator(".quota-strip")).toContainText(
        dict["Sessions {{done}}/{{total}}"]
          .replace("{{done}}", "0")
          .replace("{{total}}", "3"),
      );
      await expect(page.locator(".session-tile h2")).toHaveText([
        "Lower",
        "Chest",
        "Back",
      ]);
      await page.locator(".hub-toolbar button").click();
      await expect(
        page.locator(".calendar-grid button.chain-training"),
      ).toHaveCount(3);
      await expect(
        page.locator(".calendar-grid button.chain-rest"),
      ).toHaveCount(1);
      await expect(
        page.locator(".calendar-grid button.training-day"),
      ).toHaveCount(1);
      await expect(
        page.locator(".calendar-grid button[data-training=true]").first(),
      ).toHaveAttribute("data-chain", "0");
      for (const width of [320, 375, 402, 430, 768, 1280]) {
        await page.setViewportSize({ width, height: 874 });
        await fits(page);
      }
      await page.setViewportSize({ width: 402, height: 874 });
      await page.screenshot({
        path: `test-results/calendar-${language}.png`,
        fullPage: true,
      });
      for (const route of [
        "/plans",
        "/progress",
        "/progress/1rm",
        "/settings",
      ]) {
        await page.goto(`./#${route}`);
        await settled(page);
        for (const width of [320, 402, 768]) {
          await page.setViewportSize({ width, height: 874 });
          await fits(page);
        }
      }
      const selector = page.locator("select").first();
      await expect(selector).toHaveValue("auto");
      await selector.selectOption("tr");
      await expect(page.locator("html")).toHaveAttribute("lang", "tr");
      await page.reload();
      await settled(page);
      await expect(page.locator("html")).toHaveAttribute("lang", "tr");
      await page.locator("select").first().selectOption("auto");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await page.goto("./#/plans");
      await page
        .getByRole("button", { name: dict["+ New program"], exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      for (const width of [320, 402, 768]) {
        await page.setViewportSize({ width, height: 874 });
        await fits(page);
      }
      await page.getByRole("button", { name: dict["Close dialog"] }).click();
      await page.goto("./#/");
      await page.locator(".session-tile button.button").first().click();
      await expect(page.locator(".set-card")).toHaveCount(3);
      for (const width of [320, 375, 402, 768, 1280]) {
        await page.setViewportSize({ width, height: 874 });
        await fits(page);
      }
      await page.setViewportSize({ width: 402, height: 874 });
      await page.screenshot({
        path: `test-results/workout-${language}.png`,
        fullPage: true,
      });
      await page.locator(".add-exercises-button").click();
      await expect(page.getByRole("dialog")).toHaveAccessibleName(
        dict["Add exercises"],
      );
      await page.setViewportSize({ width: 320, height: 874 });
      await fits(page);
      await page.getByRole("searchbox").fill(dict["Barbell back squat"]);
      await expect(
        page.locator(".exercise-results button").first(),
      ).toContainText(dict["Barbell back squat"]);
      if (language === "zh") {
        await page.getByRole("searchbox").fill("");
        await page
          .getByRole("button", { name: dict["＋ Custom exercise"] })
          .click();
        await page
          .getByLabel(dict["Exercise name"], { exact: true })
          .fill("我的自定义动作");
        await page
          .getByRole("button", {
            name: dict["Add custom exercise"],
            exact: true,
          })
          .click();
        await expect(page.getByRole("dialog")).toHaveAccessibleName(
          "我的自定义动作",
        );
        await fits(page);
      }
      await page.getByRole("button", { name: dict["Close dialog"] }).click();
      for (const mode of ["video", "velocity"]) {
        await page
          .locator(".exercise-capture-actions")
          .first()
          .getByRole("button", {
            name: dict[mode === "video" ? "Record" : "Velocity"],
            exact: true,
          })
          .click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await fits(page);
        await page.getByRole("button", { name: dict["Close dialog"] }).click();
      }
      await page.goto("./#/measure");
      await expect(page.locator("main h1")).toBeVisible();
      await page.setViewportSize({ width: 320, height: 874 });
      await fits(page);
      await page.locator("#lift").selectOption("Bench press");
      await expect(page.locator("#lift")).toHaveValue("Bench press");
      await expect(page.locator("#lift option:checked")).toHaveText(
        dict["Bench press"],
      );
      await page.evaluate(() => navigator.serviceWorker.ready);
      await context.setOffline(true);
      await page.goto("./#/settings");
      await settled(page);
      await page.reload();
      await settled(page);
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
