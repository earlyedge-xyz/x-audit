/** Checks data/audit-intelligence/*.json against their schemas. Exits 1 on any error. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { INTELLIGENCE_FILES, intelligenceErrors, type IntelligenceFile } from "../src/lib/intelligence/schemas";

const dir = process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "../data/audit-intelligence");
const names = Object.keys(INTELLIGENCE_FILES) as IntelligenceFile[];
const files = {} as Record<IntelligenceFile, unknown>;
const errors: string[] = [];

for (const name of names) {
  try {
    files[name] = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
  } catch (err) {
    errors.push(`${name}: ${(err as Error).message}`);
  }
}
// Files that couldn't be read are already reported.
errors.push(...intelligenceErrors(files).filter((e) => names.some((n) => n in files && e.startsWith(`${n}:`))));

if (errors.length) {
  console.error(`Audit intelligence is invalid (${errors.length} problem${errors.length > 1 ? "s" : ""}):`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log(`✓ ${names.join(", ")} are valid`);
