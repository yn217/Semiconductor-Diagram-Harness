// Rule Registry (instruction §4.1, docs/14 QA-001).
// rules/registry.json is generated from docs/*.md plus the validator table
// and the test suite. `check` compares the committed registry with the
// current docs and reports added, removed, duplicated, silently changed and
// numerically conflicting rules.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { registry as parse } from './run.js'
import { MANUAL, VALIDATORS, applicability } from './rules.js'

const root = new URL('../', import.meta.url)
const FILE = new URL('rules/registry.json', root)
const REVISIONS = new URL('rules/revisions.json', root)
const textHash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)

// Partial validators: they measure but never PASS the whole rule.
const PARTIAL = new Set(['SQ-002', 'RT-010'])

const FIX = [
  [/^HG-/, 'Re-place or re-route until the rebuilt drawing matches the IR; never hide a defect by removing text, nets or checks'],
  [/^(LAY|CMP)-/, 'Adjust placement, pin side or box size; regenerate into a new run directory'],
  [/^RT-/, 'Move blocks or pins, or re-route; never delete nets to reduce crossings'],
  [/^LBL-/, 'Move the label to another side or segment of its own wire; never shrink text or move wires'],
  [/^(OVL|OP|SQ-008)/, 'Change overlay style or step net references; never move the base layout'],
  [/^(HIER|GRP|DH)-/, 'Fix group membership or hierarchy ports in circuit.json'],
  [/^(FLOW|ARCH)-/, 'Fix circuit.json connections or labels; do not invent nets'],
  [/^(BW|PHY|PL|G07)/, 'Provide or correct analysis.json assumptions and units'],
  [/^(GL|FF)-/, 'Fix gate symbols, SEL values or FF stages in circuit.json'],
  [/^(QA|SC|TEST)-/, 'Fix the harness or the compliance record'],
]

function applicabilityText(rule) {
  const probe = { operations: false, gates: false, expansion: false, analysis: false, macros: false, hierarchy: true }
  const a = applicability(rule, probe)
  if (!a) return 'always'
  return a.na ? 'N/A when: ' + a.na : 'needs input: ' + a.missing
}

function tests() {
  const dir = new URL('tests/', root)
  const found = new Map()
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.test.js'))) {
    const src = readFileSync(new URL(f, dir), 'utf8')
    for (const block of src.split(/\ntest\(/).slice(1)) {
      const title = block.match(/^['"`]([^'"`]+)/)?.[1] ?? ''
      for (const [id] of block.matchAll(/\b(?:[A-Z]+-\d{3}|G0[1-8])\b/g)) {
        if (!found.has(id)) found.set(id, { positive: new Set(), negative: new Set() })
        const neg = new RegExp(`get\\('${id}'\\)\\.status, 'FAIL'|${id}[^\\n]*FAIL|reject|throws`).test(block)
        found.get(id)[neg ? 'negative' : 'positive'].add(f + ': ' + title)
      }
    }
  }
  return found
}

// Numeric ranges for the same parameter must agree across rules.
const PARAMS = [
  ['arrow_opacity', /(?:動作矢印|説明矢印)[^。]*?(?:許容)?\s*(?:opacity\s*)?(?:初期[^（]*（)?(?:許容)?([0-9.]+)〜([0-9.]+)/],
  ['base_opacity', /基本図[^。]*?opacity[^0-9]*[0-9.]*（許容([0-9.]+)〜([0-9.]+)）/],
  ['arrow_offset_px', /offset\s*([0-9]+)〜([0-9]+)px/],
]
export function conflicts(rules) {
  const out = []
  for (const [name, re] of PARAMS) {
    const seen = rules
      .map((r) => ({ id: r.rule_id, m: r.expected.match(re) }))
      .filter((x) => x.m)
      .map((x) => ({ id: x.id, range: x.m[1] + '–' + x.m[2] }))
    if (new Set(seen.map((s) => s.range)).size > 1) out.push({ parameter: name, values: seen })
  }
  return out
}

export function buildRegistry() {
  const rules = parse()
  const t = tests()
  const revisions = existsSync(REVISIONS) ? JSON.parse(readFileSync(REVISIONS)) : []
  return {
    schema_version: '0.1',
    generated_from: 'docs/*.md',
    rules: rules.map((r) => {
      const method = MANUAL.some((re) => re.test(r.rule_id))
        ? 'manual'
        : PARTIAL.has(r.rule_id)
          ? 'partial'
          : VALIDATORS[r.rule_id]
            ? 'auto'
            : 'unimplemented'
      const tt = t.get(r.rule_id)
      return {
        rule_id: r.rule_id,
        source: r.source + ':' + r.line,
        severity: r.severity,
        applicability: applicabilityText(r),
        method,
        implemented: method === 'auto' || method === 'partial',
        expected: r.expected,
        text_hash: textHash(r.expected),
        tests: { positive: [...(tt?.positive ?? [])].sort(), negative: [...(tt?.negative ?? [])].sort() },
        fix: FIX.find(([re]) => re.test(r.rule_id))?.[1] ?? 'See ' + r.source,
        revisions: revisions.filter((v) => v.rule_id === r.rule_id),
      }
    }),
  }
}

export function checkRegistry() {
  const current = buildRegistry()
  const problems = []
  const ids = current.rules.map((r) => r.rule_id)
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i)))
    problems.push({ kind: 'duplicate', rule_id: id })
  for (const c of conflicts(parse())) problems.push({ kind: 'conflict', ...c })
  if (existsSync(FILE)) {
    const saved = JSON.parse(readFileSync(FILE))
    const old = new Map(saved.rules.map((r) => [r.rule_id, r]))
    const now = new Map(current.rules.map((r) => [r.rule_id, r]))
    for (const id of now.keys()) if (!old.has(id)) problems.push({ kind: 'added', rule_id: id })
    for (const id of old.keys()) if (!now.has(id)) problems.push({ kind: 'removed', rule_id: id })
    for (const [id, r] of now) {
      const o = old.get(id)
      if (o && o.text_hash !== r.text_hash && !r.revisions.some((v) => v.text_hash === r.text_hash))
        problems.push({ kind: 'changed_without_revision', rule_id: id, before: o.text_hash, after: r.text_hash })
      if (o && o.severity !== r.severity) problems.push({ kind: 'severity_changed', rule_id: id, before: o.severity, after: r.severity })
    }
  } else problems.push({ kind: 'missing_registry', file: 'rules/registry.json' })
  return { problems, rules: current.rules.length }
}

export function writeRegistry() {
  const reg = buildRegistry()
  writeFileSync(FILE, JSON.stringify(reg, null, 2) + '\n')
  return reg
}
