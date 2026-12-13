// Model Adapter: complete(messages, tools) -> { text, tool_calls: [{name, input}] }.
// No API keys here. 'command' runs HARNESS_AI_COMMAND (JSON on stdin/stdout).
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// Replays a recorded script: an array of { text, tool_calls } turns (array or file path).
export function fixtureModel(script) {
  const turns = typeof script === 'string' ? JSON.parse(readFileSync(script, 'utf8')) : script
  let i = 0
  return {
    name: 'fixture', real_ai: false,
    complete(messages, tools, opts) {
      if (i >= turns.length) return { text: 'script exhausted', tool_calls: [] }
      const t = turns[i++]
      return { text: '', tool_calls: [], ...(typeof t === 'function' ? t(messages, tools, opts) : t) }
    },
  }
}

export function commandModel(command = process.env.HARNESS_AI_COMMAND, timeoutMs = 480000) {
  return {
    name: 'command', real_ai: true,
    complete(messages, tools, opts = {}) {
      if (!command) throw new Error('command model: set HARNESS_AI_COMMAND')
      const to = opts.timeout_ms ? opts.timeout_ms + 30000 : timeoutMs
      const r = spawnSync(command, { shell: true, input: JSON.stringify({ messages, tools, role: opts.role ?? 'designer', sandbox_dir: opts.sandbox_dir ?? null, timeout_ms: opts.timeout_ms ?? null }), encoding: 'utf8', timeout: to, maxBuffer: 64 << 20 })
      if (r.error || r.status !== 0) {
        let f = null
        try { f = JSON.parse(r.stdout) } catch { /* no structured failure */ }
        const e = new Error('command model failed: ' + (r.error?.message ?? 'exit ' + r.status + ' ' + (f?.error ?? r.stderr ?? '').slice(0, 300)))
        e.code = r.error ? 5 : r.status
        e.meta = f?.meta ?? null
        throw e
      }
      let out
      try { out = JSON.parse(r.stdout) } catch { throw new Error('command model: stdout is not JSON') }
      return { text: String(out.text ?? ''), tool_calls: Array.isArray(out.tool_calls) ? out.tool_calls : [], meta: out.meta ?? null }
    },
  }
}

export function createModel(kind = 'fixture', opt = {}) {
  if (kind === 'fixture') return fixtureModel(opt.script ?? [])
  if (kind === 'command') return commandModel(opt.command)
  throw new Error('unknown model ' + kind)
}
