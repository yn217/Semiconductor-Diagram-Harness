// Image access of the designer (draw_view): same restriction as the reviewer, only for the one call that carries a picture.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'

const dir = mkdtempSync(join(tmpdir(), 'stubv-'))
const stub = join(dir, 'stub.mjs')
writeFileSync(stub, `
import { appendFileSync, readFileSync, readdirSync } from 'node:fs'
const log = process.env.STUB_LOG
const prompt = readFileSync(0, 'utf8')
appendFileSync(log, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), files: readdirSync(process.cwd()), prompt }) + '\\n')
process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: '{"text":"ok","tool_calls":[{"name":"finish","input":{}}]}', num_turns: 2, usage: { input_tokens: 10, output_tokens: 5 }, modelUsage: { 'claude-stub': {} } }))
`)
const run = (req, env = {}) => {
  const log = join(mkdtempSync(join(tmpdir(), 'stubvlog-')), 'log.jsonl')
  writeFileSync(log, '')
  const r = spawnSync(process.execPath, [resolve('scripts/model-claude.mjs')], { input: JSON.stringify(req), encoding: 'utf8', env: { ...process.env, HARNESS_CLAUDE_BIN: process.execPath, HARNESS_CLAUDE_BIN_ARGS: JSON.stringify([stub]), STUB_LOG: log, ...env } })
  return { r, calls: readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) }
}
const base = { messages: [{ role: 'user', content: 'hi' }], tools: [{ name: 'finish', description: 'd', input_schema: { type: 'object' } }], role: 'designer' }
const arg = (a, f) => a[a.indexOf(f) + 1]

test('designer with a view: Read only, dontAsk, cwd = the sandbox that holds only view.png', () => {
  const sb = mkdtempSync(join(tmpdir(), 'sbv-'))
  writeFileSync(join(sb, 'view.png'), 'png')
  const { r, calls } = run({ ...base, sandbox_dir: sb })
  assert.equal(r.status, 0, r.stderr)
  const a = calls[0].args
  assert.equal(arg(a, '--tools'), 'Read')
  assert.equal(arg(a, '--allowedTools'), 'Read')
  assert.equal(arg(a, '--permission-mode'), 'dontAsk')
  assert.equal(calls[0].cwd.toLowerCase(), sb.toLowerCase().replace(/\\/g, '\\'))
  assert.deepEqual(calls[0].files, ['view.png'])
  assert.match(arg(a, '--system-prompt'), /\.\/view\.png/)
  assert.ok(!a.some((x) => /dangerously|bypass/i.test(x)))
  assert.ok(readdirSync(sb).includes('view.png'), 'the adapter does not delete the harness sandbox')
})

test('designer without a view keeps no tools at all and an empty cwd outside the repo', () => {
  const { r, calls } = run(base)
  assert.equal(r.status, 0, r.stderr)
  const a = calls[0].args
  assert.equal(arg(a, '--tools'), '')
  assert.ok(!a.includes('--allowedTools') && !a.includes('--permission-mode'))
  assert.ok(!/view\.png/.test(arg(a, '--system-prompt')))
  assert.ok(!calls[0].cwd.startsWith(resolve('.')))
  assert.deepEqual(calls[0].files, [])
})
