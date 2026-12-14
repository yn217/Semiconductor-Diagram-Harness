import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runReviewer } from '../harness/agent/subagents.js'

test('one mandatory error overrides approval even at 80 percent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'required-'))
  const questions = Array.from({ length: 5 }, (_, i) => ({
    q: 'Trace lane ' + i, net: 'secret' + i, from: 'src.out[' + i + ']', to: 'dst.in' + i, width: 64,
  }))
  const readbackPath = join(dir, 'readback.json')
  writeFileSync(readbackPath, JSON.stringify({ questions }))
  function review(change, findings = []) {
    const answers = questions.map(({ from, to, width }, i) => ({ id: 'q' + (i + 1), from, to, width }))
    Object.assign(answers[0], change)
    const complete = () => ({ text: JSON.stringify({ verdict: 'approve', answers, findings }) })
    return runReviewer({ complete, candidateId: 'trial', candidateDir: dir, readbackPath, outDir: dir }).review
  }
  writeFileSync(join(dir, 'preview.png'), 'fixture bytes for hashing only')
  assert.equal(review({}).verdict, 'approve')
  for (const change of [{ width: null }, { width: undefined }, { width: 32 }, { from: 'src.out0' }, { to: 'dst.in1' }]) {
    const r = review(change)
    assert.equal(r.readback_accuracy, 0.8)
    assert.equal(r.verdict, 'changes')
    assert.equal(r.findings[0].target, 'secret0')
  }
  assert.equal(review({}, [{ severity: 'MUST', issue: 'short', where: 'lane', request: 'separate' }]).verdict, 'changes')
})
