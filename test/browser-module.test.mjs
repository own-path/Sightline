import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

test('browser entry parses as a native module', () => {
  const input = readFileSync(new URL('../public/app.js', import.meta.url))
  const check = spawnSync(process.execPath, ['--input-type=module', '--check'], {input})
  assert.equal(check.status, 0, check.stderr.toString())
})
