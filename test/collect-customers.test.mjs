import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(root, "fixtures/pr-42/check/collect-customers.mjs");

function run(snapshot) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, path.join(root, "fixtures/pr-42", snapshot)], {
      shell: false,
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, 8000);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      let parsed = null;
      try {
        parsed = JSON.parse(stdout.trim());
      } catch {
        parsed = null;
      }
      resolve({ exitCode, stdout, stderr, parsed });
    });
  });
}

test("base snapshot returns customer ids 1 through 100", async () => {
  const result = await run("base");
  assert.equal(result.exitCode, 0);
  assert.equal(result.parsed.pass, true);
  assert.equal(result.parsed.actualCount, 100);
  assert.equal(result.parsed.expectedCount, 100);
  assert.deepEqual(result.parsed.offsets, [0, 50, 100]);
  assert.equal(result.parsed.firstMissingId, null);
});

test("head snapshot skips the second page", async () => {
  const result = await run("head");
  assert.equal(result.exitCode, 1);
  assert.equal(result.parsed.pass, false);
  assert.equal(result.parsed.actualCount, 50);
  assert.equal(result.parsed.expectedCount, 100);
  assert.deepEqual(result.parsed.offsets, [0, 100]);
  assert.equal(result.parsed.firstMissingId, 51);
  assert.match(result.stderr, /first missing ID 51/);
});

test("the check refuses a path outside the fixture", async () => {
  const result = await run("../pr-41/head");
  assert.equal(result.exitCode, 2);
  assert.equal(result.parsed, null);
});
