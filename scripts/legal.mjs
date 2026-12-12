import { readFile, writeFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve, join } from "node:path";

await writeFile("public/license.txt", await readFile("LICENSE"));
await writeFile("public/NOTICE.txt", await readFile("NOTICE"));
const packages = execFileSync(
  "npm",
  ["ls", "--omit=dev", "--all", "--parseable"],
  { encoding: "utf8" },
)
  .trim()
  .split("\n")
  .filter((p) => p !== process.cwd());
const output = [await readFile("THIRD_PARTY_NOTICES.md", "utf8")];
for (const path of [...new Set(packages)].sort()) {
  const pkg = JSON.parse(await readFile(join(path, "package.json"), "utf8"));
  const names = (await readdir(path)).filter((n) =>
    /^licen[cs]e(?:[.-].*)?$/i.test(n),
  );
  if (!names.length) throw new Error(`Missing license text for ${pkg.name}`);
  for (const name of names)
    output.push(
      `\n${"=".repeat(72)}\n${pkg.name} ${pkg.version} — ${name}\n\n${(await readFile(join(path, name), "utf8")).replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "")}`,
    );
}
for (const path of [
  "public/vendor/vio/LICENSE-MIT",
  "public/vendor/vio/LICENSE-APACHE",
  "public/vendor/vio/LICENSE-basalt",
  "public/vendor/vio/NOTICE-basalt.txt",
  "public/vendor/vio/rust-third-party-licenses.txt",
]) {
  output.push(
    `\n${"=".repeat(72)}\nvisloc-rs — ${path}\n\n${await readFile(resolve(path), "utf8")}`,
  );
}
output.push(
  "\nfree-exercise-db — Unlicense; source revision eeaaab2f1ce627b2f543fc0ca3f4d7b2c13548d9\n" +
    (await readFile("public/exercise-catalog-license.txt", "utf8")),
);
await writeFile("public/third-party-licenses.txt", output.join("\n"));
console.log(
  `Prepared project attribution and notices for ${packages.length} runtime packages`,
);
