import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./fixtures/check.mjs', import.meta.url));
const assertionId = 'customer-ids-1-through-100';
const checkId = 'customer-pagination';
const assertion = 'Returned customer IDs are exactly 1 through 100, in order, without skips or duplicates.';
const outputLimit = 16 * 1024;

function runRevision(revision) {
  return new Promise(resolve => {
    execFile(process.execPath, [script, revision], {
      timeout: 3000, maxBuffer: outputLimit, encoding: 'utf8', windowsHide: true,
      killSignal: 'SIGKILL'
    }, (error, stdout, stderr) => {
      const exitCode = error ? (typeof error.code === 'number' ? error.code : null) : 0;
      const result = {
        revision, assertionId: null, exitCode, status: 'error', count: null,
        expected: null, offsets: [], firstMissing: null,
        stdout: (stdout ?? '').slice(0, outputLimit),
        stderr: (stderr ?? '').slice(0, outputLimit)
      };
      if (error?.killed || error?.signal || (error && typeof error.code !== 'number')) {
        result.error = error.killed ? 'Check timed out or exceeded its output limit.' : 'Check process could not complete.';
        return resolve(result);
      }
      try {
        const data = JSON.parse(result.stdout);
        if (!validObservation(data, revision, exitCode)) throw new Error('Invalid observation');
        Object.assign(result, {
          assertionId: data.assertionId, status: data.status, count: data.count,
          expected: data.expected, offsets: data.offsets, firstMissing: data.firstMissing
        });
      } catch {
        result.error = 'Check returned missing or malformed output.';
      }
      resolve(result);
    });
  });
}

function validObservation(data, revision, exitCode) {
  return data && data.revision === revision && data.assertionId === assertionId
    && ((data.status === 'pass' && exitCode === 0) || (data.status === 'fail' && exitCode === 1))
    && Number.isSafeInteger(data.count) && data.count >= 0
    && data.expected === 100
    && Array.isArray(data.offsets) && data.offsets.length > 0
    && data.offsets.every(offset => Number.isSafeInteger(offset) && offset >= 0)
    && (data.firstMissing === null || (Number.isSafeInteger(data.firstMissing) && data.firstMissing >= 1 && data.firstMissing <= data.expected))
    && (data.status !== 'pass' || (data.count === data.expected && data.firstMissing === null));
}

export function verdictForResults(base, head) {
  if (!base || !head || base.status === 'error' || head.status === 'error') {
    return { verdict: 'inconclusive', reason: 'A check process failed or returned invalid output.' };
  }
  if (base.status === 'pass' && head.status === 'fail') {
    return { verdict: 'verified', reason: 'Base passed and head failed the same customer ID assertion.' };
  }
  if (base.status === 'fail' && head.status === 'fail') {
    return { verdict: 'both-fail', reason: 'The assertion also fails on base.' };
  }
  if (base.status === 'pass' && head.status === 'pass') {
    return { verdict: 'pass', reason: 'Both revisions passed the customer ID assertion.' };
  }
  return { verdict: 'inconclusive', reason: 'Base did not pass, so this check cannot establish a new regression.' };
}

export async function runCheck() {
  const [base, head] = await Promise.all([runRevision('base'), runRevision('head')]);
  return { checkId, assertion, ...verdictForResults(base, head), base, head };
}
