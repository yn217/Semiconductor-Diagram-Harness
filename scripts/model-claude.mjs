#!/usr/bin/env node
// Model command for the harness (HARNESS_AI_COMMAND): stdin {messages, tools,
// role, sandbox_dir, timeout_ms} -> stdout {text, tool_calls, meta}.
//
// Calls the installed `claude` CLI in print mode with the CLI's existing
// sign-in. No credentials are read or stored here, no permission-bypassing
// flag is ever passed.
//   designer: --tools "" (no built-in tools at all; it acts only through the
//             harness Tool Registry by returning tool_calls)
//   designer + sandbox_dir (draw_view): the sandbox holds ONLY view.png; --tools Read, cwd = sandbox, dontAsk (same
//             restriction as the reviewer); only for that one call.
//   reviewer: --tools Read, cwd = sandbox_dir (a temp directory the harness
//             filled with only the preview image and the question texts),
//             --permission-mode dontAsk so nothing outside it can be read.
// Output is parsed strictly; one retry on malformed output. Not signed in or
// refusal -> exit 3 / 4 with a message, no retry, no workaround.
import { spawnSync } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'

const BIN = process.env.HARNESS_CLAUDE_BIN || 'claude'
const BIN_ARGS = process.env.HARNESS_CLAUDE_BIN_ARGS ? JSON.parse(process.env.HARNESS_CLAUDE_BIN_ARGS) : [] // test stubs only
const MODEL = process.env.HARNESS_CLAUDE_MODEL || 'sonnet'
const PER_CALL_MS = Number(process.env.HARNESS_AI_TIMEOUT_MS || 420000) // whole call incl. retry; req.timeout_ms wins
const EFFORT = process.env.HARNESS_CLAUDE_EFFORT || '' // '' = CLI default (never lowered silently)
// Structured output (--json-schema) is ON by default: verified live (2 calls, also together with the Read tool of a view call); HARNESS_CLAUDE_JSON_SCHEMA=0 turns it off.
const SCHEMA = process.env.HARNESS_CLAUDE_JSON_SCHEMA !== '0'
const CAP = 20000

// Failure: message on stderr, {error, meta} (with every attempt) on stdout, exit code.
let ATTEMPTS = []
const redact = (t) => String(t ?? '').split(homedir()).join('<home>').split(process.cwd()).join('<cwd>').replace(/[A-Za-z]:[\\/][^\s"']*/g, '<path>')
const fail = (code, msg) => { process.stderr.write(msg + '\n'); process.stdout.write(JSON.stringify({ error: msg, code, meta: { effort: EFFORT || 'cli-default', attempt_log: ATTEMPTS } })); process.exit(code) }

export function renderTranscript(messages) {
  return messages.map((m) => {
    if (m.role === 'user') return '[user]\n' + m.content
    if (m.role === 'assistant') return '[assistant]\n' + (m.tool_calls ? JSON.stringify({ text: m.content ?? '', tool_calls: m.tool_calls }) : (m.content ?? ''))
    return '[tool result: ' + m.name + ']\n' + m.content
  }).join('\n\n')
}

export function systemPrompt(role, tools, view = false) {
  if (role === 'reviewer') {
    return 'You are an independent diagram reviewer inside an automated harness. You have only the Read tool, limited to the current directory, which holds a diagram image and a questions file. Judge only what you see in the picture. Your final reply must be exactly one JSON object and nothing else (no prose, no code fence), in the format given by the user message.'
  }
  const specs = (tools ?? []).map((t) => '- ' + t.name + ': ' + t.description + ' input_schema=' + JSON.stringify(t.input_schema)).join('\n')
  return 'You are the Designer model inside an automated harness. You have NO tools of your own. You act only by requesting harness tools. Reply with exactly one JSON object and nothing else (no prose, no code fence): {"text": "<short reasoning>", "tool_calls": [{"name": "<tool>", "input": {...}}]}. Tool results arrive in the next message. Available harness tools:\n' + specs + (view ? '\nA picture of your drawing is attached for THIS reply only: the file ./view.png in your working directory (the only file there). Use the Read tool on it, judge the picture yourself, then reply with the JSON object as usual. You have no other tool.' : '')
}

export const DESIGNER_SCHEMA = { type: 'object', properties: { text: { type: 'string' }, tool_calls: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, input: { type: 'object' } }, required: ['name', 'input'] } } }, required: ['tool_calls'] }

export const REVIEWER_SCHEMA = { type: 'object', properties: {
  verdict: { type: 'string', enum: ['approve', 'changes'] },
  answers: { type: 'array', items: { type: 'object', properties: {
    id: { type: 'string' }, answer: { type: 'string', enum: ['yes', 'no', 'unclear'] },
    from: { type: 'string' }, to: { type: 'string' }, width: { type: ['number', 'null'] },
  }, required: ['id'], additionalProperties: false } },
  findings: { type: 'array', items: { type: 'object', properties: {
    where: { type: 'string' }, issue: { type: 'string' }, severity: { type: 'string', enum: ['MUST', 'major', 'minor'] }, request: { type: 'string' },
  }, required: ['issue', 'severity'], additionalProperties: false } },
}, required: ['verdict', 'answers'], additionalProperties: false }

// Strict: one JSON object (a single ```json fence around it is tolerated).
export function parseStrict(text, role) {
  let t = String(text ?? '').trim()
  const f = t.match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/)
  if (f) t = f[1].trim()
  let o
  try { o = JSON.parse(t) } catch (e) { throw new Error('output is not a single JSON object (' + e.message.slice(0, 90) + '; reply ends with ' + JSON.stringify(t.slice(-40)) + '). Check that every bracket is closed and keep the reply SHORT: fewer blocks per tool call') }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('output is not a JSON object')
  if (role === 'reviewer') return { text: JSON.stringify(o), tool_calls: [] }
  const keys = Object.keys(o).filter((k) => k !== 'text' && k !== 'tool_calls')
  if (keys.length) throw new Error('unexpected keys: ' + keys.join(','))
  if ('text' in o && typeof o.text !== 'string') throw new Error('"text" must be a string')
  const calls = o.tool_calls ?? []
  if (!Array.isArray(calls)) throw new Error('"tool_calls" must be an array')
  for (const c of calls) {
    if (!c || typeof c.name !== 'string' || !c.name) throw new Error('tool call without name')
    if (!c.input || typeof c.input !== 'object' || Array.isArray(c.input)) throw new Error('tool call "' + c.name + '" input must be an object')
  }
  return { text: o.text ?? '', tool_calls: calls.map((c) => ({ name: c.name, input: c.input })) }
}

function once(prompt, role, tools, sandbox, timeoutMs) {
  const view = role !== 'reviewer' && !!sandbox
  const args = ['-p', '--model', MODEL, '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config', '--no-chrome', '--disable-slash-commands', '--setting-sources', 'local', '--system-prompt', systemPrompt(role, tools, view)]
  if (EFFORT) args.push('--effort', EFFORT)
  if (role === 'reviewer') args.push('--json-schema', JSON.stringify(REVIEWER_SCHEMA))
  else if (SCHEMA) args.push('--json-schema', JSON.stringify(DESIGNER_SCHEMA))
  if (role === 'reviewer' || view) args.push('--tools', 'Read', '--allowedTools', 'Read', '--permission-mode', 'dontAsk')
  else args.push('--tools', '')
  const t0 = Date.now()
  // cwd is never the repo: reviewer = its sandbox, designer = an empty temp dir, so
  // no project CLAUDE.md/settings are discovered; 'local' source = nothing in either.
  const cwd = role === 'reviewer' || view ? sandbox : mkdtempSync(join(tmpdir(), 'designer-'))
  const r = spawnSync(BIN, [...BIN_ARGS, ...args], { input: prompt, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 << 20, cwd })
  if (role !== 'reviewer' && !view) rmSync(cwd, { recursive: true, force: true })
  const ms = Date.now() - t0
  if (r.error) return { err: 'cli: ' + r.error.message, fatal: r.error.code === 'ETIMEDOUT' ? 5 : 4, ms }
  let j = null
  try { j = JSON.parse(r.stdout) } catch { /* handled below */ }
  const resText = typeof j?.result === 'string' ? j.result : ''
  if (j?.is_error || r.status !== 0) {
    const m = resText || (r.stderr ?? '').slice(0, 300) || 'exit ' + r.status
    if (/usage limit|rate limit|limit reached|quota|too many requests|429|overloaded/i.test(m) && !/authenticat/i.test(m)) return { err: 'USAGE_LIMIT: ' + m, fatal: 7 }
    if (/authenticat|log ?in|sign ?in|oauth|401|api key/i.test(m)) return { err: 'NOT_SIGNED_IN: ' + m, fatal: 3 }
    return { err: 'CLI_ERROR: ' + m, fatal: 4 }
  }
  if (!j) return { err: 'cli stdout is not JSON', fatal: 4 }
  const u = j.usage ?? {}
  const mu = j.modelUsage ? Object.keys(j.modelUsage)[0] : null
  const meta = { model: mu ?? MODEL, duration_ms: ms, num_turns: j.num_turns ?? null, usage: j.usage ? { input_tokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output_tokens: u.output_tokens ?? 0 } : 'unknown' }
  const structured = j.structured_output && typeof j.structured_output === 'object' ? JSON.stringify(j.structured_output) : null
  return { text: structured ?? resText, raw: resText, meta }
}

export function run(req) {
  const role = req.role === 'reviewer' ? 'reviewer' : 'designer'
  if (role === 'reviewer' && !req.sandbox_dir) fail(2, 'reviewer call needs sandbox_dir')
  const total = req.timeout_ms || PER_CALL_MS
  const deadline = Date.now() + total
  ATTEMPTS = []
  let prompt = renderTranscript(req.messages ?? [])
  let lastErr = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    const left = deadline - Date.now()
    if (attempt > 1 && left < 15000) break
    const r = once(prompt, role, req.tools, req.sandbox_dir, left)
    const rec = { attempt, duration_ms: r.meta?.duration_ms ?? r.ms ?? null, effort: EFFORT || 'cli-default', structured: SCHEMA && role !== 'reviewer', usage: r.meta?.usage ?? 'unknown', raw_chars: (r.raw ?? r.text ?? '').length, raw: redact((r.raw ?? r.text ?? r.err ?? '').slice(0, CAP)), error: r.err ?? null }
    ATTEMPTS.push(rec)
    if (r.err) fail(r.fatal, r.err)
    try {
      const out = parseStrict(r.text, role)
      return { ...out, meta: { ...r.meta, attempts: attempt, effort: EFFORT || 'cli-default', attempt_log: ATTEMPTS } }
    } catch (e) {
      lastErr = e.message
      rec.error = 'malformed: ' + e.message
      prompt += '\n\n[harness]\nYour previous reply was rejected: ' + e.message + '. Reply with exactly one JSON object in the required format and nothing else.'
    }
  }
  fail(6, 'malformed model output after one retry: ' + lastErr)
}

if (process.argv[1]?.endsWith('model-claude.mjs')) {
  let req
  try { req = JSON.parse(readFileSync(0, 'utf8')) } catch { fail(2, 'stdin is not JSON') }
  process.stdout.write(JSON.stringify(run(req)))
}
