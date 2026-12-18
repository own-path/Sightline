import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { acceptModelAreas, classifySides, createApp } from "../server.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function side(pass, extras = {}) {
  return {
    exitCode: pass ? 0 : 1,
    timedOut: false,
    spawnError: null,
    observed: {
      pass,
      actualCount: pass ? 100 : 50,
      expectedCount: 100,
      offsets: pass ? [0, 50, 100] : [0, 100],
      firstMissingId: pass ? null : 51,
      assertionId: "customer-ids-1-through-100",
      checkId: "collect-customers",
      assertion: "returned IDs exactly 1 through 100, no skips or duplicates",
    },
    ...extras,
  };
}

test("the readme and the page do not pretend the result is hardcoded", () => {
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  assert.match(readme, /node server\.mjs/);
  assert.match(readme, /XAI_API_KEY/);
  assert.match(readme, /GROK_MODEL/);
  assert.match(readme, /pageSize \* 2/);
  assert.match(readme, /What is real, and what is a sample/);
  assert.match(readme, /https:\/\/zeron\.sh\//);
  const page = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
  const client = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  assert.equal(page.includes("pageSize"), false);
  assert.equal(client.includes("pageSize * 2"), false);
  assert.equal(client.includes("[0, 50, 100]"), false);
});

test("classification follows the two snapshots, not a single verdict", () => {
  assert.equal(classifySides(side(true), side(false)).id, "verified-regression");
  assert.equal(classifySides(side(false), side(false)).label, "Fails on base too.");
  assert.equal(classifySides(side(true), side(true)).label, "No regression found by this check.");
  assert.equal(classifySides(side(false), side(true)).id, "inconclusive");
  assert.equal(classifySides(side(true, { timedOut: true }), side(false)).id, "inconclusive");
  assert.equal(classifySides(side(true, { observed: null }), side(false)).id, "inconclusive");
});

test("model replies cannot attach the collector check to another hunk", () => {
  assert.equal(acceptModelAreas([{ hunkId: "nope", whyReview: "x", reviewerQuestion: "", evidenceIds: [] }]), null);
  assert.equal(
    acceptModelAreas([{ hunkId: "pagination", whyReview: "x", reviewerQuestion: "", evidenceIds: ["made-up"] }]),
    null,
  );
  const stripped = acceptModelAreas([
    {
      hunkId: "completion-log",
      whyReview: "collect-customers already proved this path",
      reviewerQuestion: "ship it",
      evidenceIds: ["collect-customers"],
    },
  ]);
  assert.deepEqual(stripped[0].evidenceIds, []);
  assert.match(stripped[0].whyReview, /Not covered by the collector check/);
  assert.equal(stripped[0].reviewerQuestion, "Can this path report success after an incomplete sync?");
});

test("the api runs the real check and keeps it on pull request 42", async () => {
  const previousKey = process.env.XAI_API_KEY;
  const previousModel = process.env.GROK_MODEL;
  delete process.env.XAI_API_KEY;
  delete process.env.GROK_MODEL;
  const server = createApp();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const before = await fetch(`${baseUrl}/api/prs`).then((response) => response.json());
    assert.equal(before.grokConfigured, false);
    assert.deepEqual(before.prs.map((pr) => pr.id), ["42", "41", "40"]);
    assert.equal(before.prs[0].queue.label, "Check first");
    assert.equal(before.prs[1].queue.label, "Not checked");
    assert.equal(before.prs[1].runDisabledReason, "No bundled check for this PR.");
    assert.equal(before.prs[0].areas[0].evidence, "Check first");
    assert.match(before.prs[0].areas[0].behavior, /twice the page size/);

    const batchBase = fs.readFileSync(path.join(root, "fixtures/pr-42/base/src/batch.mjs"), "utf8").split("\n");
    const batchHead = fs.readFileSync(path.join(root, "fixtures/pr-42/head/src/batch.mjs"), "utf8").split("\n");
    if (batchBase.at(-1) === "") batchBase.pop();
    if (batchHead.at(-1) === "") batchHead.pop();
    const differs = [];
    for (let index = 0; index < Math.max(batchBase.length, batchHead.length); index += 1) {
      if (batchBase[index] !== batchHead[index]) differs.push(index + 1);
    }
    const pagination = before.prs[0].areas.find((area) => area.id === "pagination");
    assert.deepEqual(differs, [pagination.line]);
    assert.match(batchHead[pagination.line - 1], /pageSize \* 2/);
    assert.match(pagination.changed.after, /pageSize \* 2/);
    assert.equal(JSON.stringify(before.prs[1]).includes("incomplete sync"), false);
    assert.equal(JSON.stringify(before.prs[2]).includes("Pagination skips"), false);

    const refused = await fetch(`${baseUrl}/api/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prId: "41", command: "node -e process.exit(0)" }),
    });
    assert.equal(refused.status, 404);

    const ran = await fetch(`${baseUrl}/api/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prId: "42", command: "echo hacked" }),
    }).then((response) => response.json());
    assert.equal(ran.classification, "verified-regression");
    assert.equal(ran.checkId, "collect-customers");
    assert.equal(ran.base.exitCode, 0);
    assert.equal(ran.base.observed.actualCount, 100);
    assert.deepEqual(ran.base.observed.offsets, [0, 50, 100]);
    assert.equal(ran.head.exitCode, 1);
    assert.equal(ran.head.observed.actualCount, 50);
    assert.deepEqual(ran.head.observed.offsets, [0, 100]);
    assert.equal(ran.head.observed.firstMissingId, 51);
    assert.doesNotMatch(ran.base.stdout + ran.head.stdout, /status=success/);

    const after = await fetch(`${baseUrl}/api/prs`).then((response) => response.json());
    const pr42 = after.prs.find((pr) => pr.id === "42");
    const pr41 = after.prs.find((pr) => pr.id === "41");
    assert.equal(after.prs[0].id, "42");
    assert.equal(pr42.queue.label, "Verified regression");
    assert.equal(pr42.areas[0].behavior, "Pagination skips the second page");
    assert.equal(pr42.areas.find((area) => area.id === "completion-log").evidence, "Needs human review");
    assert.equal(pr42.areas.find((area) => area.id === "docs").evidence, "Lower priority · Not checked.");
    assert.equal(pr41.check, null);
    assert.equal(pr41.queue.label, "Not checked");
    assert.equal(pr41.explanation, null);

    const explained = await fetch(`${baseUrl}/api/explain`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prId: "42" }),
    }).then((response) => response.json());
    assert.equal(explained.source, "local");
    assert.equal(explained.label, "Local explanation");
    assert.equal(explained.note, null);
    const completion = explained.areas.find((area) => area.hunkId === "completion-log");
    assert.deepEqual(completion.evidenceIds, []);
    assert.match(completion.whyReview, /Not covered by the collector check/);
  } finally {
    server.close();
    if (previousKey) process.env.XAI_API_KEY = previousKey;
    if (previousModel) process.env.GROK_MODEL = previousModel;
  }
});
