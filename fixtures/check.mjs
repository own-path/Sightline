import assert from 'node:assert/strict';

const revision = process.argv[2];
if (revision !== 'base' && revision !== 'head') {
  console.error('Unknown fixture revision');
  process.exit(2);
}

const assertionId = 'customer-ids-1-through-100';
const expectedIds = Array.from({ length: 100 }, (_, index) => index + 1);
const offsets = [];
try {
  const { collectCustomers } = await import(new URL(`./${revision}/src/batch.mjs`, import.meta.url));
  const rows = expectedIds.map(id => ({ id }));
  const fetchPage = async (offset, limit) => {
    offsets.push(offset);
    return rows.slice(offset, offset + limit);
  };
  const customers = await collectCustomers(fetchPage);
  const ids = customers.map(customer => customer.id);
  const present = new Set(ids);
  const firstMissing = expectedIds.find(id => !present.has(id)) ?? null;
  let status = 'pass';
  try {
    assert.deepEqual(ids, expectedIds);
  } catch (error) {
    if (!(error instanceof assert.AssertionError)) throw error;
    status = 'fail';
    console.error(error.message);
  }
  console.log(JSON.stringify({
    revision, assertionId, status, count: ids.length,
    expected: expectedIds.length, offsets, firstMissing
  }));
  process.exitCode = status === 'pass' ? 0 : 1;
} catch (error) {
  console.error(error.stack ?? String(error));
  process.exitCode = 2;
}
