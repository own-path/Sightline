import test from 'node:test';
import assert from 'node:assert/strict';
import { runCheck, verdictForResults } from '../check.mjs';
import { readFile } from 'node:fs/promises';

test('same check runs independently against both snapshots', async () => {
  const result = await runCheck();
  assert.equal(result.verdict, 'verified');
  assert.equal(result.base.status, 'pass');
  assert.equal(result.base.exitCode, 0);
  assert.equal(result.base.count, 100);
  assert.deepEqual(result.base.offsets, [0, 50, 100]);
  assert.equal(result.base.firstMissing, null);
  assert.equal(result.head.status, 'fail');
  assert.equal(result.head.exitCode, 1);
  assert.equal(result.head.count, 50);
  assert.deepEqual(result.head.offsets, [0, 100]);
  assert.equal(result.head.firstMissing, 51);
  for (const observation of [result.base, result.head]) {
    assert.equal(observation.expected, 100);
    assert.equal(JSON.parse(observation.stdout).assertionId, observation.assertionId);
  }
});

test('verdicts distinguish pre-existing failure, passing and incomplete evidence', () => {
  const pass = { status: 'pass' };
  const fail = { status: 'fail' };
  const error = { status: 'error' };
  assert.equal(verdictForResults(fail, fail).verdict, 'both-fail');
  assert.equal(verdictForResults(pass, pass).verdict, 'pass');
  assert.equal(verdictForResults(fail, pass).verdict, 'inconclusive');
  assert.equal(verdictForResults(pass, error).verdict, 'inconclusive');
  assert.equal(verdictForResults(null, pass).verdict, 'inconclusive');
});

test('pagination snapshots differ only in the offset update', async () => {
  const base = await readFile(new URL('../fixtures/base/src/batch.mjs', import.meta.url), 'utf8');
  const head = await readFile(new URL('../fixtures/head/src/batch.mjs', import.meta.url), 'utf8');
  assert.equal(base.replace('offset += page.length;', 'offset += pageSize * 2;'), head);
});

test('independent checks compare retry wording and legacy export compatibility', async () => {
  const [docs, columns] = await Promise.all([runCheck(41),runCheck(40)])
  assert.deepEqual([docs.verdict,docs.base.value,docs.head.value],['pass','3','3'])
  assert.deepEqual([columns.verdict,columns.base.value,columns.head.value],['verified','full_name','customer_name'])
  assert.equal(columns.head.exitCode,1)
  await assert.rejects(runCheck(99),/Unknown fixture/)
})
