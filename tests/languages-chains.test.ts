import { afterEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { applyLanguage, deviceLanguage, exerciseLabel, tr } from "../src/i18n";
import en from "../src/i18n/en.json";
import de from "../src/i18n/de.json";
import turkish from "../src/i18n/tr.json";
import zh from "../src/i18n/zh.json";
import { trainingChains } from "../src/workout/chains";
import { blankProgram, parseProgram } from "../src/workout/schema";
import { focusName, weekProgress } from "../src/workout/rotation";
import { createWorkout } from "../src/workout/logic";
import {
  defaultSettings,
  type Program,
  type Workout,
} from "../src/workout/types";

const program: Program = {
  id: "test",
  document: blankProgram(),
  createdAt: "2026-03-01T12:00:00Z",
  updatedAt: "2026-03-01T12:00:00Z",
  startDate: null,
  active: true,
  moves: {},
};
function logged(date: string): Workout {
  const w = createWorkout(
    program,
    1,
    program.document.weeks[0].days[0],
    [],
    defaultSettings,
    date,
  );
  w.trainingDate = date;
  w.status = "finished";
  w.sets[0].status = "completed";
  return w;
}
afterEach(() => applyLanguage("en"));

describe("offline languages", () => {
  it("includes every literal UI translation key in the bundled catalog", () => {
    const missing: string[] = [];
    for (const name of readdirSync("src", { recursive: true })
      .map(String)
      .filter((n) => /\.tsx?$/.test(n))) {
      const file = ts.createSourceFile(
        name,
        readFileSync(`src/${name}`, "utf8"),
        ts.ScriptTarget.Latest,
        true,
        name.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );
      function visit(node: ts.Node) {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === "tr" &&
          node.arguments[0] &&
          ts.isStringLiteral(node.arguments[0]) &&
          !(node.arguments[0].text in en)
        )
          missing.push(`${name}: ${node.arguments[0].text}`);
        ts.forEachChild(node, visit);
      }
      visit(file);
    }
    expect(missing).toEqual([]);
  });
  it("uses the primary device language, with English for unsupported devices", () => {
    expect(deviceLanguage(["de-DE", "en-US"])).toBe("de");
    expect(deviceLanguage(["tr-TR"])).toBe("tr");
    expect(deviceLanguage(["zh-Hant-TW"])).toBe("zh");
    expect(deviceLanguage(["en_US"])).toBe("en");
    expect(deviceLanguage(["fr-FR", "de-DE"])).toBe("en");
    expect(deviceLanguage([])).toBe("en");
  });
  it("bundles complete catalogs with matching interpolation variables", () => {
    const variables = (s: string) =>
      Array.from(s.matchAll(/\{\{(.*?)\}\}/g), (m) => m[1]).sort();
    for (const dict of [de, turkish, zh]) {
      expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort());
      for (const [key, value] of Object.entries(dict)) {
        expect(value.trim(), key).not.toBe("");
        expect(variables(value), key).toEqual(variables(key));
      }
    }
  });
  it("changes UI language without translating user-authored exercise names", () => {
    applyLanguage("de");
    expect(tr("Today")).toBe("Heute");
    expect(exerciseLabel({ id: "my-squat", name: "Barbell back squat" })).toBe(
      "Barbell back squat",
    );
    expect(
      exerciseLabel({ id: "barbell-back-squat", name: "My squat variant" }),
    ).toBe("My squat variant");
    expect(
      exerciseLabel({ id: "exercise-my-own", name: "Barbell back squat" }),
    ).toBe("Barbell back squat");
    expect(
      exerciseLabel({ id: "barbell-back-squat", name: "Barbell back squat" }),
    ).not.toBe("Barbell back squat");
    expect(tr("Source: {{v0}}", { v0: "<test> $t(Today) {{name}}" })).toContain(
      "<test> $t(Today) {{name}}",
    );
  });
});

describe("program-defined structure", () => {
  it("does not derive muscle groups or splits from names or emphases", () => {
    for (const name of [
      "Lower emphasis",
      "Chest and back",
      "Push A",
      "Full body B",
      "Session 2",
    ]) {
      const day = {
        ...program.document.weeks[0].days[0],
        name,
        emphasis: "Legs",
      };
      expect(focusName(day)).toBe(name.toLowerCase());
    }
  });
  it("preserves explicit shared groups independently of session emphasis", () => {
    const p = blankProgram();
    p.trainingStyle = "Full body";
    p.weeks[0].days = ["Lower", "Chest", "Back"].map((emphasis, i) => ({
      ...structuredClone(p.weeks[0].days[0]),
      day: i + 1,
      name: emphasis,
      focus: "Full body",
      emphasis,
    }));
    p.weeks[0].quota = [{ focus: "Full body", sessions: 3 }];
    expect(parseProgram(p)).toEqual(p);
    const w = logged("2026-03-01");
    w.programId = program.id;
    expect(
      weekProgress(p.weeks[0].days, [w], program.id, 1).counts.get("full body"),
    ).toBe(1);
    expect(p.weeks[0].days.map(focusName)).toEqual([
      "full body",
      "full body",
      "full body",
    ]);
  });
});

describe("training continuity", () => {
  it("joins consecutive days and shades allowed rest bridges within the same chain", () => {
    const result = trainingChains(
      ["2026-03-08", "2026-03-09", "2026-03-11"].map(logged),
      1,
      "2026-03-12",
    );
    expect(result.get("2026-03-08")).toMatchObject({
      training: true,
      connected: true,
      before: false,
      after: true,
    });
    expect(result.get("2026-03-10")).toMatchObject({
      training: false,
      connected: true,
      before: true,
      after: true,
    });
    expect(result.get("2026-03-11")).toMatchObject({
      training: true,
      chain: 0,
      before: true,
      after: false,
    });
    expect(result.has("2026-03-12")).toBe(false);
  });
  it("breaks when the rest gap or accumulated rolling seven-day allowance is exceeded", () => {
    const result = trainingChains(
      ["2026-03-01", "2026-03-03", "2026-03-05", "2026-03-08"].map(logged),
      1,
      "2026-03-10",
    );
    expect(result.get("2026-03-03")?.chain).toBe(0);
    expect(result.get("2026-03-05")?.chain).toBe(1);
    expect(result.get("2026-03-08")?.chain).toBe(2);
    expect(result.has("2026-03-04")).toBe(false);
    expect(result.has("2026-03-07")).toBe(false);
  });
  it("handles duplicates, month boundaries and DST without counting drafts, empty logs or future days", () => {
    const draft = logged("2026-03-27");
    draft.status = "active";
    const empty = logged("2026-03-28");
    empty.sets = [];
    const input = [
      draft,
      empty,
      ...[
        "2026-03-29",
        "2026-03-29",
        "2026-03-31",
        "2026-04-01",
        "2026-04-05",
      ].map(logged),
    ];
    const before = structuredClone(input);
    const result = trainingChains(input, 1, "2026-04-02");
    expect([...result.keys()]).toEqual([
      "2026-03-29",
      "2026-03-30",
      "2026-03-31",
      "2026-04-01",
    ]);
    expect(result.get("2026-04-01")?.chain).toBe(0);
    expect(input).toEqual(before);
    expect(
      trainingChains(
        [logged("2026-03-01"), logged("2026-03-03")],
        0,
        "2026-03-04",
      ).size,
    ).toBe(2);
  });
});
