import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const allowed = new Set([
  path.resolve(here, "../base"),
  path.resolve(here, "../head"),
]);

const snapshotDir = path.resolve(process.argv[2] || "");
if (!allowed.has(snapshotDir)) {
  process.stderr.write("snapshot is not an allowlisted fixture\n");
  process.exit(2);
}

const moduleUrl = pathToFileURL(path.join(snapshotDir, "src", "batch.mjs"));
const { collectCustomers } = await import(moduleUrl);

const expectedCount = 100;
const records = Array.from({ length: expectedCount }, (_, index) => ({ id: index + 1 }));
const offsets = [];

async function fetchPage(offset, limit) {
  offsets.push(offset);
  return records.slice(offset, offset + limit);
}

let collected = [];
let thrown = null;
try {
  collected = await collectCustomers(fetchPage);
} catch (error) {
  thrown = error instanceof Error ? error.message : String(error);
}

const ids = Array.isArray(collected) ? collected.map((row) => row && row.id) : [];
const expectedIds = Array.from({ length: expectedCount }, (_, index) => index + 1);
const seen = new Set();
let duplicate = false;
for (const id of ids) {
  if (seen.has(id)) duplicate = true;
  seen.add(id);
}
let firstMissingId = null;
for (let id = 1; id <= expectedCount; id += 1) {
  if (!seen.has(id)) {
    firstMissingId = id;
    break;
  }
}
const exact =
  ids.length === expectedIds.length && ids.every((id, index) => id === expectedIds[index]);
const pass = exact && !duplicate && thrown == null;

const result = {
  checkId: "collect-customers",
  assertionId: "customer-ids-1-through-100",
  assertion: "returned IDs exactly 1 through 100, no skips or duplicates",
  expectedCount,
  actualCount: ids.length,
  offsets,
  firstMissingId,
  duplicate,
  pass,
  error: thrown,
};

process.stdout.write(`${JSON.stringify(result)}\n`);
if (!pass) {
  const missing = firstMissingId == null ? "" : `, first missing ID ${firstMissingId}`;
  process.stderr.write(
    `Assertion failed: expected IDs 1 through 100, observed ${ids.length}/${expectedCount}${missing}\n`,
  );
  process.exit(1);
}
