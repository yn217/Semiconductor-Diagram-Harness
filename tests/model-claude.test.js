// scripts/model-claude.mjs against a stub "claude" executable (node + script, works on Windows).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'

const dir = mkdtempSync(join(tmpdir(), 'stub-'))
const stub = join(dir, 'stub.mjs')
writeFileSync(stub, `
import { appendFileSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
const log = process.env.STUB_LOG, mode = process.env.STUB_MODE
const prompt = readFileSync(0, 'utf8')
appendFileSync(log, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), prompt }) + '\\n')
const n = readFileSync(log, 'utf8').trim().split('\\n').length
const reply = (result, extra = {}) => process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result, num_turns: 1, usage: { input_tokens: 10, output_tokens: 5 }, modelUsage: { 'claude-stub': {} }, ...extra }))
if (mode === 'auth') { reply('Failed to authenticate: OAuth session expired', { is_error: true }); process.exit(1) }
if (mode === 'hang') setTimeout(() => {}, 60000)
else if (mode === 'malformed-once') reply(n === 1 ? 'sorry, here you go' : '{"text":"ok","tool_calls":[{"name":"finish","input":{}}]}')
else if (mode === 'usage') { reply('Claude usage limit reached. Your limit will reset at 5pm.', { is_error: true }); process.exit(1) }
else if (mode === 'malformed') reply('nope')
else if (mode === 'reviewer') reply('{"verdict":"changes","answers":[],"findings":[]}')
else reply('{"text":"ok","tool_calls":[{"name":"finish","input":{}}]}')
`)
const run = (mode, req, env = {}) => {
  const log = join(mkdtempSync(join(tmpdir(), 'stublog-')), 'log.jsonl')
  writeFileSync(log, '')
  const r = spawnSync(process.execPath, [resolve('scripts/model-claude.mjs')], { input: JSON.stringify(req), encoding: 'utf8', env: { ...process.env, HARNESS_CLAUDE_BIN: process.execPath, HARNESS_CLAUDE_BIN_ARGS: JSON.stringify([stub]), STUB_LOG: log, STUB_MODE: mode, ...env } })
  const calls = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  return { r, calls }
}
const designer = { messages: [{ role: 'user', content: 'hi' }], tools: [{ name: 'finish', description: 'd', input_schema: { type: 'object' } }], role: 'designer' }

test('designer flags: no tools, no persistence, no bypass, empty cwd outside the repo', () => {
  const { r, calls } = run('ok', designer)
  assert.equal(r.status, 0, r.stderr)
  const out = JSON.parse(r.stdout)
  assert.deepEqual(out.tool_calls, [{ name: 'finish', input: {} }])
  assert.equal(out.meta.model, 'claude-stub')
  assert.deepEqual(out.meta.usage, { input_tokens: 10, output_tokens: 5 })
  const a = calls[0].args
  for (const f of ['-p', '--no-session-persistence', '--strict-mcp-config', '--disable-slash-commands']) assert.ok(a.includes(f), f)
  assert.equal(a[a.indexOf('--tools') + 1], '')
  assert.equal(a[a.indexOf('--model') + 1], 'sonnet')
  assert.equal(a[a.indexOf('--output-format') + 1], 'json')
  assert.equal(a[a.indexOf('--setting-sources') + 1], 'local')
  assert.ok(!a.some((x) => /dangerously|bypass|allowedTools/i.test(x)))
  assert.ok(!calls[0].cwd.startsWith(resolve('.')), 'cwd must not be the repo')
})

test('reviewer flags: Read only, dontAsk, cwd = sandbox; output wrapped as text', () => {
  const sb = mkdtempSync(join(tmpdir(), 'sb-'))
  const { r, calls } = run('reviewer', { messages: [{ role: 'user', content: 'x' }], tools: [], role: 'reviewer', sandbox_dir: sb })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(JSON.parse(JSON.parse(r.stdout).text).verdict, 'changes')
  const a = calls[0].args
  assert.equal(a[a.indexOf('--tools') + 1], 'Read')
  assert.equal(a[a.indexOf('--allowedTools') + 1], 'Read')
  assert.equal(a[a.indexOf('--permission-mode') + 1], 'dontAsk')
  const schema = JSON.parse(a[a.indexOf('--json-schema') + 1])
  assert.deepEqual(schema.required, ['verdict', 'answers'])
  assert.deepEqual(schema.properties.verdict.enum, ['approve', 'changes'])
  assert.ok(!a.some((x) => /dangerously|bypass/i.test(x)))
  assert.equal(resolve(calls[0].cwd).toLowerCase(), resolve(sb).toLowerCase())
  assert.equal(run('reviewer', { messages: [], role: 'reviewer' }).r.status, 2) // no sandbox -> refused
})

test('not signed in: exit 3, no retry', () => {
  const { r, calls } = run('auth', designer)
  assert.equal(r.status, 3)
  assert.match(r.stderr, /NOT_SIGNED_IN/)
  assert.equal(calls.length, 1)
})

test('malformed output: one retry then success; two failures exit 6', () => {
  const ok = run('malformed-once', designer)
  assert.equal(ok.r.status, 0)
  assert.equal(ok.calls.length, 2)
  assert.match(ok.calls[1].prompt, /previous reply was rejected/)
  assert.equal(JSON.parse(ok.r.stdout).meta.attempts, 2)
  const bad = run('malformed', designer)
  assert.equal(bad.r.status, 6)
  assert.equal(bad.calls.length, 2)
})

test('per-call timeout: exit 5', () => {
  const { r } = run('hang', { ...designer, timeout_ms: 1500 }, { HARNESS_AI_TIMEOUT_MS: '1500' })
  assert.equal(r.status, 5)
})

test('usage limit of the service: exit 7, own cause, no retry, attempt log on stdout', () => {
  const { r, calls } = run('usage', designer)
  assert.equal(r.status, 7)
  assert.match(r.stderr, /USAGE_LIMIT/)
  assert.equal(calls.length, 1)
  assert.equal(JSON.parse(r.stdout).meta.attempt_log.length, 1)
})

test('effort option is passed only when set and recorded', () => {
  assert.ok(!run('ok', designer).calls[0].args.includes('--effort'))
  const { calls, r } = run('ok', designer, { HARNESS_CLAUDE_EFFORT: 'medium' })
  assert.equal(calls[0].args[calls[0].args.indexOf('--effort') + 1], 'medium')
  assert.equal(JSON.parse(r.stdout).meta.effort, 'medium')
})
