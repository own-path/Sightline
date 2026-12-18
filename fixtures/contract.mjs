import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const [, , revision, assertionId] = process.argv
if (!['base','head'].includes(revision)) throw Error('Unknown revision')
let value, expected
if (assertionId === 'retry-limit') {
  const text = readFileSync(new URL(`./pr-41/${revision}/docs/retry.md`, import.meta.url),'utf8')
  value = text.match(/up to (\d+) times/i)?.[1] ?? 'missing'
  expected = '3'
} else if (assertionId === 'export-header') {
  const { columns } = await import(`./pr-40/${revision}/src/export.mjs`)
  value = columns[1] ?? 'missing'
  expected = 'full_name'
} else throw Error('Unknown assertion')

let status = 'pass'
try { assert.equal(value, expected) }
catch (error) {
  if (!(error instanceof assert.AssertionError)) throw error
  status = 'fail'
  console.error(error.message)
  process.exitCode = 1
}
console.log(JSON.stringify({revision,assertionId,status,value,expected}))
