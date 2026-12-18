import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeAreas } from '../reviewer.mjs';

const hunks = [{ id: 'pagination' }, { id: 'completion-log' }, { id: 'docs' }, { id: 'retry' }];
const result = {
  checkId: 'check-1', verdict: 'verified', assertion: 'All customer IDs appear exactly once',
  base: { offsets: [0, 50, 100], revision: 'base', assertionId: 'customer-ids', exitCode: 0, status: 'pass' },
  head: { offsets: [0, 100], revision: 'head', assertionId: 'customer-ids', exitCode: 1, status: 'fail' }
};
const pagination = {
  hunkId: 'pagination', whyReview: 'The double increment skips a page of customers.', suggestion: 'Advance the offset by page.length instead.',
  reviewerQuestion: 'Does the next offset preserve every page of customers?', evidenceIds: ['check-1']
};
const completion = {
  hunkId: 'completion-log', suggestion: 'Simulate a partial sync and inspect the log.', whyReview: 'The completion message follows the collector call.',
  reviewerQuestion: 'Can this path report success after an incomplete sync?', evidenceIds: []
};

test('accepts reviewed guidance and strips extra model fields', () => {
  assert.deepEqual(sanitizeAreas({ areas: [{ ...pagination, command: 'ignored' }, completion] }, hunks, result),
    [pagination, completion]);
});

test('rejects unknown IDs, unrelated evidence and unsupported claims', () => {
  const areas = [
    { ...pagination, hunkId: 'other' },
    { ...completion, suggestion: 'The test confirmed the caller logs success.' },
    { ...pagination, suggestion: '' },
    { ...pagination, whyReview: 'The offset skips the second half of each page.' },
    { ...pagination, evidenceIds: ['made-up'] },
    { ...completion, evidenceIds: ['check-1'] },
    { ...pagination, whyReview: 'The check proved every path is broken.' },
    { ...completion, reviewerQuestion: '<img src=x onerror=alert(1)>' }
  ];
  assert.deepEqual(sanitizeAreas({ areas }, hunks, result), []);
});

test('unproven observations cannot be cited', () => {
  for (const head of [
    { ...result.head, status: 'timeout' },
    { ...result.head, assertionId: 'another-check' },
    { ...result.head, exitCode: 0 },
    { ...result.head, revision: 'base' }
  ]) {
    assert.deepEqual(sanitizeAreas({ areas: [pagination] }, hunks, { ...result, head }), []);
  }
});

test('duplicates and hunks outside the selected diff are excluded', () => {
  assert.deepEqual(sanitizeAreas({ areas: [pagination, pagination, completion] }, [hunks[0]], result), [pagination]);
});

test('accepts a scoped original question without permitting evidence assertions', () => {
  const question = { ...completion, reviewerQuestion: 'When should the caller emit its completion message?' };
  assert.deepEqual(sanitizeAreas({ areas: [question] }, hunks, result), [question]);
  assert.deepEqual(sanitizeAreas({ areas: [{ ...question, reviewerQuestion: 'Does the check prove the sync succeeded?' }] }, hunks, result), []);
  assert.deepEqual(sanitizeAreas({ areas: [pagination] }, hunks, { ...result, verdict: 'inconclusive' }), []);
});

test('configured requests are bounded and failures fall back locally', async () => {
  const priorEnv = {...process.env};
  const priorKey = process.env.XAI_API_KEY;
  const priorModel = process.env.GROK_MODEL;
  const priorFetch = globalThis.fetch;
  try {
    process.env.XAI_API_KEY = 'test-key';
    process.env.GROK_MODEL = 'test-model';
    const module = await import('../reviewer.mjs?offline-test');
    process.env.OPENROUTER_API_KEY = 'mock-router-key';
    process.env.OPENROUTER_MODEL = 'x-ai/grok-4.7';
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(options.headers.Authorization, 'Bearer mock-router-key');
      const body = JSON.parse(options.body);
      assert.equal(body.model, 'openrouter/free');
      assert.equal(body.models, undefined);
      return Response.json({model:'vendor/actual:free', choices:[{message:{content:JSON.stringify({areas:[{...completion,model:"fake"}]})}}]});
    };
    assert.deepEqual(await module.explain(hunks,result),[{...completion,model:'vendor/actual:free'}]);
    assert.equal(calls, 1);
    globalThis.fetch = async () => { calls++; return new Response('',{status:429}) };
    assert.deepEqual(await module.explain(hunks,result),[]);
    assert.equal(calls, 2);
    globalThis.fetch = async () => Response.json({choices:[{message:{content:JSON.stringify({areas:[completion]})}}]});
    assert.deepEqual(await module.explain(hunks,result), []);
    globalThis.fetch = async () => new Response('x'.repeat(40000));
    assert.deepEqual(await module.explain(hunks, result), []);
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.deepEqual(await module.explain(hunks, result), []);
  } finally {
    if (priorKey === undefined) delete process.env.XAI_API_KEY; else process.env.XAI_API_KEY = priorKey;
    if (priorModel === undefined) delete process.env.GROK_MODEL; else process.env.GROK_MODEL = priorModel;
    for (const key of ["OPENROUTER_API_KEY", "OPENROUTER_MODEL"]) {
      if (priorEnv[key] === undefined) delete process.env[key]; else process.env[key] = priorEnv[key];
    }
    globalThis.fetch = priorFetch;
  }
});

test('retry guidance distinguishes a failed request from a failed check', () => {
  const area = {hunkId:'retry',whyReview:'The retry limit for a failed request stays the same.',
    suggestion:'Exercise the final retry and inspect the error.',reviewerQuestion:'When does the client stop retrying?',evidenceIds:[]}
  const validate = whyReview => sanitizeAreas({areas:[{...area,whyReview}]},hunks,result)
  assert.deepEqual(validate(area.whyReview),[area])
  assert.deepEqual(validate('The retry check failed.'),[])
  assert.deepEqual(validate('The new retry limit conflicts with the old one.'),[])
})
