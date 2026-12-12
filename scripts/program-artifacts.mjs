import { writeFile, copyFile } from "node:fs/promises";
import { z } from "zod";
import {
  programSchema,
  parseProgram,
  exampleProgram,
} from "../src/workout/schema.ts";

const schema = {
  ...z.toJSONSchema(programSchema, { target: "draft-2020-12" }),
  $id: "https://hrshed.github.io/barpath/program.schema.json",
  title: "Barpath workout program v1",
  description:
    "Workout prescriptions only. See rule.md for cross-field constraints, identity, and conversion rules. Runtime validation also checks IDs, references, uniqueness, range ordering, and block cardinality.",
};
for (const root of ["", "public/"]) {
  await writeFile(
    root + "program.schema.json",
    JSON.stringify(schema, null, 2) + "\n",
  );
  await writeFile(
    root + "program.example.json",
    JSON.stringify(parseProgram(exampleProgram), null, 2) + "\n",
  );
}
await copyFile("rule.md", "public/rule.md");
console.log("Generated program schema, example, and offline conversion rules");
