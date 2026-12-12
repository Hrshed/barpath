import { readFile, writeFile } from "node:fs/promises";
const en = JSON.parse(await readFile("src/i18n/en.json", "utf8"));
const entries = (await readFile("src/i18n/translations.tsv", "utf8"))
  .split("\n")
  .filter(Boolean)
  .map((l) => l.split("\t"));
const seen = new Set();
for (const row of entries) {
  if (row.length !== 4 || row.some((cell) => !cell.trim()))
    throw new Error("Expected four nonempty language columns: " + row[0]);
  if (seen.has(row[0])) throw new Error("Duplicate translation: " + row[0]);
  seen.add(row[0]);
}
for (const [i, lang] of ["de", "tr", "zh"].entries())
  await writeFile(
    `src/i18n/${lang}.json`,
    JSON.stringify(
      { ...en, ...Object.fromEntries(entries.map((r) => [r[0], r[i + 1]])) },
      null,
      2,
    ) + "\n",
  );
await writeFile(
  "src/i18n/en.json",
  JSON.stringify(
    { ...en, ...Object.fromEntries(entries.map((r) => [r[0], r[0]])) },
    null,
    2,
  ) + "\n",
);
console.log("Prepared four offline language catalogs");
