// docs/03 pipeline / M1: one entry, honest verdicts (no PASS without an
// independent review of the exact final image; fixture != AI).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { pipeline, independentReview, readSpec } from '../harness/orchestrator.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'pl-'))

test('pipeline: the ai adapter is BLOCKED until a model is connected, and a manifest is written', () => {
  const out = join(tmp(), 'run')
  const m = pipeline('specs/dma2.md', out, { adapter: 'ai' })
  assert.equal(m.verdict, 'BLOCKED')
  assert.equal(m.adapter.real_ai, true)
  assert.ok(existsSync(join(out, 'manifest.json')) && existsSync(join(out, 'report.md')))
})

test('pipeline: spec front matter names the fixture; an invalid IR is FAIL before any drawing', () => {
  const d = tmp()
  mkdirSync(join(d, 'bad'))
  writeFileSync(join(d, 'bad', 'circuit.json'), JSON.stringify({ schema_version: '0.1', revision: 'x', top_module_id: 'nope', modules: [] }))
  writeFileSync(join(d, 'spec.md'), '---\ntitle: bad\nfixture: bad\n---\n# bad\n')
  assert.equal(readSpec(join(d, 'spec.md')).meta.fixture, 'bad')
  const m = pipeline(join(d, 'spec.md'), join(d, 'run'))
  assert.equal(m.verdict, 'FAIL')
  assert.equal(m.iterations.length, 0)
})

test('independent review: accepted only for the exact preview.png it names', () => {
  const d = tmp()
  writeFileSync(join(d, 'preview.png'), 'image-bytes')
  const h = createHash('sha256').update(readFileSync(join(d, 'preview.png'))).digest('hex')
  writeFileSync(join(d, 'ok.json'), JSON.stringify({ reviewer: 'astra', preview_sha256: h, verdict: 'approve', findings: [] }))
  writeFileSync(join(d, 'stale.json'), JSON.stringify({ reviewer: 'astra', preview_sha256: 'abc', verdict: 'approve' }))
  writeFileSync(join(d, 'major.json'), JSON.stringify({ reviewer: 'astra', preview_sha256: h, verdict: 'approve', findings: [{ severity: 'major', target: 'x' }] }))
  assert.equal(independentReview(join(d, 'ok.json'), d).status, 'APPROVED')
  assert.equal(independentReview(join(d, 'stale.json'), d).status, 'STALE')
  assert.equal(independentReview(join(d, 'major.json'), d).status, 'CHANGES_REQUESTED')
  assert.equal(independentReview(null, d).status, 'NOT_CHECKED')
})
