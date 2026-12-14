// Direct drawing route: drawing-spec format, renderer, checker surfacing, patch semantics, candidates, view access,
// multi-sheet, reviewer flow. Fixture models only; the real CLI is replaced by a stub.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync, cpSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { drawApply, schemaProblems } from '../harness/draw/index.js'
import { applyPatch, newSpec, expandRep } from '../harness/draw/spec.js'
import { createRegistry } from '../harness/agent/tools.js'
import { runAgent } from '../harness/agent/loop.js'
import { fixtureModel } from '../harness/agent/model.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'draw-'))
const TINY = 'tests/fixtures/tiny'
const spec1 = () => { const s = JSON.parse(readFileSync(join(TINY, 'spec-1sheet.json'), 'utf8')); for (const w of s.sheets[0].wires) w.route = 'straight'; return s } // these tests draw deliberately bad geometry
const spec2 = () => JSON.parse(readFileSync(join(TINY, 'spec-2sheet.json'), 'utf8'))
const call = (name, input = {}) => ({ name, input })
const apply = (spec) => drawApply(TINY, spec, join(tmp(), 'cand'))

test('round trip: a small hand-written spec renders with 0 checker errors; endpoints come from circuit.json', () => {
  const out = join(tmp(), 'cand')
  const r = drawApply(TINY, spec1(), out)
  assert.equal(r.status, 'RENDERED')
  assert.equal(r.errors_total, 0, JSON.stringify(r.errors))
  assert.deepEqual(r.checkers, { 'check-direct-svg': 0, 'check-direct-bundles': 0, render: 0 })
  for (const f of ['sheets/main.svg', 'sheets/main.png', 'preview.png', 'draw-result.json', 'spec.json']) assert.ok(existsSync(join(out, f)), f)
  const svg = readFileSync(join(out, 'sheets/main.svg'), 'utf8')
  // never typed in the spec, present in the picture:
  assert.match(svg, /data-net="n_q" data-from="q\.out" data-to="m\.i0,r\.d" data-width="32" data-kind="data"/)
  assert.match(svg, /data-net="c_sel" data-from="top\.vld" data-to="m\.sel" data-width="1" data-kind="control"/)
  assert.match(svg, /data-inst="m" data-symbol="mux"/)
  assert.match(svg, /<circle class="junction" data-net="n_q"/)
  assert.ok(!/class="port"[^>]*stroke="#/.test(svg), 'port circles are invisible')
  assert.match(readFileSync(join(out, 'preview.png')).subarray(0, 8).toString('hex'), /^89504e47/)
  assert.equal(r.preview_sha256.length, 64)
})

test('checker errors are surfaced with ids, position and kind of fix; bad geometry is drawn, not repaired', () => {
  const s = spec1()
  s.sheets[0].pins.find((p) => p.id === 'q.in').offset = 52 // misaligned: the straight wire becomes diagonal
  s.sheets[0].blocks.find((b) => b.id === 'r').rect = [360, 120, 100, 60] // sits on the n_q wire path
  const out = join(tmp(), 'cand')
  const r = drawApply(TINY, s, out)
  assert.equal(r.status, 'RENDERED')
  assert.ok(r.errors_total >= 2)
  const diag = r.errors.find((e) => /non-orthogonal/.test(e.msg))
  assert.ok(diag, JSON.stringify(r.errors.map((e) => e.msg)))
  assert.equal(diag.kind, 'pins')
  assert.ok(diag.ids.includes('n_in'))
  assert.ok(Array.isArray(diag.at) && diag.at.length === 2)
  assert.match(diag.fix, /align the two pins/)
  assert.ok(r.errors.every((e) => e.kind && e.msg && e.fix))
  const svg = readFileSync(join(out, 'sheets/main.svg'), 'utf8')
  assert.match(svg, /points="40,140 160,152"/) // drawn exactly as specified
  const d = JSON.parse(readFileSync(join(out, 'draw-result.json'), 'utf8'))
  assert.equal(d.errors_total, r.errors_total) // the file keeps the full list
})

test('schema violations are REJECTED with a message; unknown ids are reported with accepted ids and not drawn', () => {
  const s = spec1(); s.sheets[0].blocks[0].colour = 'red'
  const r = apply(s)
  assert.equal(r.status, 'REJECTED')
  assert.match(r.errors[0].msg, /colour/)
  assert.ok(schemaProblems(spec1()).length === 0)
  const s2 = spec1(); s2.sheets[0].wires.push({ net: 'n_nope' }); s2.sheets[0].pins.push({ id: 'q.zzz', side: 'L', offset: 10 })
  const r2 = apply(s2)
  assert.equal(r2.status, 'RENDERED')
  const e1 = r2.errors.find((e) => /n_nope/.test(e.msg)), e2 = r2.errors.find((e) => /q\.zzz/.test(e.msg))
  assert.ok(e1.accepted.includes('n_q') && e1.kind === 'ids')
  assert.ok(e2.accepted.includes('q.out'))
})

test('symbol rules of docs/38 section 7: a wide mux is reported, never clamped', () => {
  const s = spec1(); s.sheets[0].blocks.find((b) => b.id === 'm').rect = [520, 90, 120, 140]
  const r = apply(s)
  assert.ok(r.errors.some((e) => e.kind === 'symbol' && /slim/.test(e.msg)), JSON.stringify(r.errors.map((e) => e.msg)))
})

test('patch semantics: upsert by id, merge fields, remove, rep expansion, small replies', () => {
  let sp = newSpec('T', 'A')
  let r = applyPatch(sp, { sheet_def: { id: 's', size: [500, 300] }, set: { blocks: [{ id: 'b{k}', inst: 'q', rect: [10, 10, 50, 20], rep: { n: 3, dy: 40 } }] } })
  // rep is expanded at render time, the stored draft keeps the compact form
  assert.equal(r.spec.sheets[0].blocks.length, 1)
  assert.deepEqual(expandRep(r.spec.sheets[0].blocks).map((b) => [b.id, b.rect[1]]), [['b0', 10], ['b1', 50], ['b2', 90]])
  r = applyPatch(r.spec, { set: { pins: [{ id: 'q.in', block: 'b0', side: 'L', offset: 5 }] } })
  r = applyPatch(r.spec, { set: { pins: [{ id: 'q.in', block: 'b0', side: 'R', offset: 7 }] } })
  assert.equal(r.spec.sheets[0].pins.length, 1)
  assert.equal(r.spec.sheets[0].pins[0].side, 'R')
  r = applyPatch(r.spec, { merge: { pins: [{ id: 'q.in', offset: 9 }, { id: 'ghost', offset: 1 }] } })
  assert.equal(r.spec.sheets[0].pins[0].offset, 9)
  assert.equal(r.spec.sheets[0].pins[0].side, 'R')
  assert.deepEqual(r.log.notFound, ['pins:ghost'])
  r = applyPatch(r.spec, { remove: { pins: ['q.in'], blocks: ['nope'] } })
  assert.equal(r.spec.sheets[0].pins.length, 0)
  assert.deepEqual(r.log.notFound, ['blocks:nope'])
  assert.throws(() => applyPatch(r.spec, { sheet: 'zzz', set: { pins: [] } }), /unknown sheet/)
  assert.throws(() => applyPatch(r.spec, { set: { bogus: [] } }), /unknown part/)
  const rep = expandRep([{ net: 'n{k+1}', via: [[0, 0], [5, 5]], routes: { 'x{k}.p': [[1, 1]] }, label_at: [1, 2, 'start'], rep: { n: 2, dx: 10, dy: 100 } }])
  assert.deepEqual(rep.map((w) => [w.net, w.via[1], w.label_at, w.routes['x' + (w.net === 'n1' ? 0 : 1) + '.p']]), [['n1', [5, 5], [1, 2, 'start'], [[1, 1]]], ['n2', [15, 105], [11, 102, 'start'], [[11, 101]]]])
})

function ctxOf() { const d = tmp(); return { circuitDir: TINY, runDir: d, executions: 0 } }

test('draw_patch refuses unknown ids with the accepted ids of that scope; nothing is applied', () => {
  const reg = createRegistry({ method: 'direct', secondCandidate: false }), c = ctxOf()
  assert.equal(reg.call('draw_patch', { candidate_id: 'A', reset: true, sheet_def: { id: 's', size: [800, 300] } }, c).status, 'OK')
  let r = reg.call('draw_patch', { set: { wires: [{ net: 'n_nope' }] } }, c)
  assert.equal(r.status, 'REFUSED'); assert.match(r.reason, /unknown ids \(nothing applied\).*accepted: .*n_in, n_q/)
  r = reg.call('draw_patch', { set: { pins: [{ id: 'q.zzz', side: 'L', offset: 1 }] } }, c)
  assert.match(r.reason, /port "zzz" not on q; accepted: q\.in, q\.out/)
  r = reg.call('draw_patch', { set: { pins: [{ id: 'nobody.x', side: 'L', offset: 1 }] } }, c)
  assert.match(r.reason, /instance "nobody" unknown; accepted: top, q, r, m/)
  r = reg.call('draw_patch', { set: { wires: [{ net: 'n_q', sinks: ['m.sel'] }] } }, c)
  assert.match(r.reason, /not a sink of n_q; accepted: m\.i0, r\.d/)
  r = reg.call('draw_patch', { set: { blocks: [{ id: 'q', rect: [1, 2, 3], symbol: 'fifo' }] } }, c)
  assert.match(r.reason, /spec invalid/)
  assert.equal(c.draw.draft.sheets[0].blocks, undefined)
  assert.equal(reg.call('draw_patch', { candidate_id: 'B', set: {} }, c).status, 'REFUSED') // a draft exists
  assert.equal(createRegistry({ method: 'direct', secondCandidate: false }).call('draw_patch', { set: {} }, ctxOf()).status, 'REFUSED') // no candidate_id
  assert.equal(createRegistry().call('draw_patch', {}, ctxOf()).status, 'REFUSED') // plan method does not offer it
})

test('candidates: draw_apply stores them, from:<id> rolls back / branches, validate cannot waive checker errors', () => {
  const reg = createRegistry({ method: 'direct', secondCandidate: false }), c = ctxOf()
  const s = spec1()
  const bad = JSON.parse(JSON.stringify(s)); bad.sheets[0].pins.find((p) => p.id === 'q.in').offset = 52
  const sheetDef = (sp) => ({ candidate_id: 'A', reset: true, sheet_def: { id: 'main', size: sp.sheets[0].size, title: 'T' }, set: { blocks: sp.sheets[0].blocks, pins: sp.sheets[0].pins, wires: sp.sheets[0].wires } })
  assert.equal(reg.call('draw_patch', sheetDef(s), c).status, 'OK')
  const a = reg.call('draw_apply', {}, c)
  assert.equal(a.status, 'RENDERED'); assert.equal(a.errors_total, 0)
  assert.equal(reg.call('validate', {}, c).validation_status, 'PASS')
  // branch B from A, break it
  assert.equal(reg.call('draw_patch', { candidate_id: 'B', from: 'A', merge: { pins: [{ id: 'q.in', offset: 52 }] } }, c).status, 'OK')
  const b = reg.call('draw_apply', {}, c)
  assert.ok(b.errors_total > 0)
  assert.ok(b.validation.must_fail.includes('DRAW-SVG'))
  const v = reg.call('validate', {}, c)
  assert.equal(v.validation_status, 'FAIL'); assert.deepEqual(v.must_fail, ['DRAW-SVG']); assert.ok(v.errors_total > 0)
  assert.equal(reg.call('read_diagnostic', {}, c).result_status, 'FAIL')
  // rollback to A under a new id: identical drawing, identical preview
  assert.equal(reg.call('draw_patch', { candidate_id: 'C', from: 'A' }, c).status, 'OK')
  const cc = reg.call('draw_apply', {}, c)
  assert.equal(cc.errors_total, 0)
  assert.equal(readFileSync(join(cc.dir, 'preview.png')).toString('hex'), readFileSync(join(a.dir, 'preview.png')).toString('hex'))
  assert.equal(reg.call('draw_patch', { candidate_id: 'D', from: 'nope' }, c).status, 'REFUSED')
  assert.deepEqual(Object.keys(c.drawCands), ['A', 'B', 'C'])
})

test('multi-sheet module: two sheets, union coverage, one stacked preview; a missing sheetref is an error', () => {
  const out = join(tmp(), 'cand')
  const r = drawApply(TINY, spec2(), out)
  assert.equal(r.errors_total, 0, JSON.stringify(r.errors))
  assert.deepEqual(r.sheets.map((s) => s.id), ['front', 'back'])
  assert.ok(existsSync(join(out, 'sheets/front.png')) && existsSync(join(out, 'sheets/back.png')))
  const h = (f) => { const b = readFileSync(join(out, f)); return b.readUInt32BE(20) }
  assert.ok(h('preview.png') >= h('sheets/front.png') + h('sheets/back.png'), 'preview stacks the sheets')
  const s = spec2(); delete s.sheets[1].sheetref
  assert.ok(apply(s).errors.some((e) => e.kind === 'sheetref' && /sheetref/.test(e.msg)))
  const s3 = spec2(); s3.sheets[1].wires = s3.sheets[1].wires.filter((w) => w.net !== 'n_out') // a net drawn nowhere
  const r3 = apply(s3)
  assert.ok(r3.errors.some((e) => e.kind === 'coverage' && /n_out/.test(e.msg)))
})

// l2c-mem.original.svg = the drawing the spec was ported from (commit 05e1829), pinned because the live sheet keeps evolving
test('port of the mem sheet of l2c-v2-r4: spec renders; checker errors are the original ones (coverage of other sheets aside)', () => {
  const spec = JSON.parse(readFileSync('tests/fixtures/l2c-mem.drawing.json', 'utf8'))
  const out = join(tmp(), 'cand')
  const r = drawApply('examples/l2c-v2-r4', spec, out)
  assert.equal(r.status, 'RENDERED')
  assert.equal(r.checkers.render, 0)
  const sv = spawnSync(process.execPath, ['scripts/check-direct-svg.mjs', 'tests/fixtures/l2c-mem.original.svg', 'examples/l2c-v2-r4/circuit.json', 'L2C2'], { encoding: 'utf8' })
  const orig = new Set(sv.stdout.split('\n').filter((l) => /^ {2}\S/.test(l)).map((l) => l.trim()))
  const geo = (m) => !/neither drawn|missing net|coverage/.test(m)
  const mine = r.errors.filter((e) => e.src === 'check-direct-svg' && geo(e.msg)).map((e) => e.msg)
  assert.ok(mine.length > 0)
  for (const m of mine) assert.ok(orig.has(m), 'new error not in the original drawing: ' + m)
  // the former 36 "pin b<k> lies outside its box" errors were the checker taking the first b0 box for the pin test; fixed in the checker (repeated instance boxes)
  assert.ok(!mine.some((m) => /^pin b\d\.\w+ (lies outside its box|is not near the box edge)$/.test(m)))
  assert.ok(mine.every((m) => /ambiguous attribution|effective text size/.test(m)), mine.join('|'))
  assert.ok(!mine.some((m) => /outline/.test(m)), 'mux/demux outline polygon present (the original drawing lacks it)')
  assert.equal(r.errors.filter((e) => e.src === 'check-direct-bundles' && !/^coverage/.test(e.msg)).length, 0)
  const svg = readFileSync(join(out, 'sheets/mem.svg'), 'utf8'), osvg = readFileSync('tests/fixtures/l2c-mem.original.svg', 'utf8')
  const cnt = (s, re) => (s.match(re) ?? []).length
  assert.equal(cnt(svg, /<g data-net=/g), cnt(osvg, /<g data-net=/g))
  assert.equal(cnt(svg, /<g data-inst=/g), cnt(osvg, /<g data-inst=/g))
  assert.equal(cnt(svg, /data-member=/g) > 0, true)
  assert.ok(readFileSync('tests/fixtures/l2c-mem.drawing.json').length < 12000)
})

// ---- loop integration -------------------------------------------------------------------------------------------
const patchFull = (cid, tweak) => {
  const s = spec1()
  if (tweak) tweak(s)
  const sh = s.sheets[0]
  return [
    call('draw_patch', { candidate_id: cid, reset: true, sheet_def: { id: 'main', size: sh.size, title: sh.title }, set: { blocks: sh.blocks } }),
    call('draw_patch', { set: { pins: sh.pins } }),
    call('draw_patch', { set: { wires: sh.wires } }),
  ]
}
const reviewerReply = (verdict) => ({ text: JSON.stringify({ verdict, answers: [{ id: 'q1', from: 'r.q', to: 'm.i1', width: 32 }, { id: 'q2', from: 'm.o', to: 'dout (boundary)', width: 32 }], findings: [] }) })
const tinyDir = () => { const d = join(tmp(), 'tiny'); cpSync(TINY, d, { recursive: true }); return d }

test('direct loop: apply with errors -> patch -> clean apply -> validate -> independent review -> PASS, no REFUSED step', () => {
  const turns = [
    { tool_calls: [call('read_circuit', { module: 'T' }), call('read_understanding')] },
    { tool_calls: [call('write_concept', { text: 'concept 1: pipeline left to right' })] },
    { tool_calls: [call('write_concept', { text: 'concept 2: hold register above the main path' })] },
    ...patchFull('A', (s) => { s.sheets[0].pins.find((p) => p.id === 'q.in').offset = 52 }).map((c) => ({ tool_calls: [c] })),
    { tool_calls: [call('draw_apply')] },
    { tool_calls: [call('read_diagnostic')] },
    { tool_calls: [call('draw_patch', { merge: { pins: [{ id: 'q.in', offset: 40 }] } })] },
    { tool_calls: [call('draw_apply')] },
    { tool_calls: [call('validate')] },
    { tool_calls: [call('finish', { summary: 'done' })] },
  ]
  const out = join(tmp(), 'run')
  const m = runAgent(tinyDir(), out, { model: fixtureModel(turns), reviewerModel: fixtureModel([() => reviewerReply('approve')]), method: 'direct', secondCandidate: false })
  assert.equal(m.method, 'direct')
  assert.deepEqual(m.steps.filter((s) => s.tool_status === 'REFUSED' || s.tool_status === 'ERROR'), [])
  const applies = m.steps.filter((s) => s.tool === 'draw_apply')
  assert.deepEqual(applies.map((s) => s.tool_status), ['RENDERED', 'RENDERED'])
  assert.equal(applies[0].state_after, 'DIAGNOSE') // checker errors: back to fixing, no review of a broken picture
  assert.equal(applies[1].state_after, 'EXECUTE')
  assert.equal(m.verdict, 'PASS', m.reasons.join('; '))
  assert.equal(m.independent_review.status, 'APPROVED')
  assert.equal(m.candidates.length, 2)
  assert.equal(m.budget.max_iterations, 8) // direct default; plan default (5) unchanged
  assert.equal(m.subagents[0].readback, '2/2')
  assert.ok(existsSync(join(out, 'candidates')))
  const tools = JSON.parse(readFileSync(join(out, 'tool-log.json'), 'utf8')).map((t) => t.tool)
  assert.ok(!tools.includes('plan_apply'))
})

test('direct loop: remaining checker errors can never become PASS, even when the reviewer approves', () => {
  const turns = [
    { tool_calls: [call('read_circuit')] }, { tool_calls: [call('write_concept', { text: 'c' })] },
    ...patchFull('A', (s) => { s.sheets[0].pins.find((p) => p.id === 'q.in').offset = 52 }).map((c) => ({ tool_calls: [c] })),
    { tool_calls: [call('draw_apply')] },
    { tool_calls: [call('validate')] }, // refused in DIAGNOSE: the model cannot jump to review
    { tool_calls: [call('finish')] },
  ]
  const m = runAgent(tinyDir(), join(tmp(), 'run'), { model: fixtureModel(turns), reviewerModel: fixtureModel([() => reviewerReply('approve')]), method: 'direct', secondCandidate: false })
  assert.equal(m.verdict, 'FAIL')
  assert.ok(m.reasons.some((r) => /DRAW-SVG/.test(r)))
  assert.equal(m.steps.find((s) => s.tool === 'validate').tool_status, 'REFUSED')
  assert.equal(m.subagents.length, 0)
})

test('direct loop: a reviewer "changes" verdict leads to a new patch (REVIEW -> DIAGNOSE -> PLAN) and a new candidate', () => {
  const turns = [
    { tool_calls: [call('read_circuit')] }, { tool_calls: [call('write_concept', { text: 'c' })] },
    ...patchFull('A').map((c) => ({ tool_calls: [c] })),
    { tool_calls: [call('draw_apply')] }, { tool_calls: [call('validate')] },
    { tool_calls: [call('draw_patch', { candidate_id: 'B', from: 'A', merge: { labels: [] }, set: { labels: [{ id: 'note', at: [40, 340, 'start'], text: 'revised' }] } })] },
    { tool_calls: [call('draw_apply')] }, { tool_calls: [call('validate')] },
    { tool_calls: [call('finish')] },
  ]
  const m = runAgent(tinyDir(), join(tmp(), 'run'), { model: fixtureModel(turns), reviewerModel: fixtureModel([() => reviewerReply('changes'), () => reviewerReply('approve')]), method: 'direct', secondCandidate: false })
  assert.deepEqual(m.steps.filter((s) => s.tool_status === 'REFUSED'), [])
  assert.equal(m.candidates.length, 2)
  assert.equal(m.best_candidate, 'B')
  assert.equal(m.verdict, 'PASS', m.reasons.join('; '))
})

test('draw_view: the next designer call gets a sandbox with ONLY view.png, removed right after; counted as a model call', () => {
  const seen = []
  const peek = (tag) => (messages, tools, opts) => { seen.push({ tag, sandbox: opts.sandbox_dir ?? null, files: opts.sandbox_dir ? readdirSync(opts.sandbox_dir) : null, names: tools.map((t) => t.name) }); return null }
  const withPeek = (tag, calls) => (m, t, o) => ({ tool_calls: (peek(tag)(m, t, o), calls) })
  const model = fixtureModel([
    withPeek('read', [call('read_circuit')]),
    withPeek('concept', [call('write_concept', { text: 'c' })]),
    ...patchFull('A').map((c, i) => withPeek('patch' + i, [c])),
    withPeek('apply', [call('draw_apply')]),
    withPeek('view-call', [call('draw_view', { sheet: 'main', region: [100, 60, 300, 200] })]),
    withPeek('after-view', [call('validate')]),   // this reply is the one that saw the picture
    withPeek('later', [call('finish')]),
  ])
  const out = join(tmp(), 'run')
  const m = runAgent(tinyDir(), out, { model, method: 'direct', secondCandidate: false })
  const after = seen.find((s) => s.tag === 'after-view')
  assert.deepEqual(after.files, ['view.png'])
  assert.ok(!existsSync(after.sandbox), 'sandbox removed after the call')
  assert.equal(seen.filter((s) => s.sandbox).length, 2) // the picture after draw_apply (automatic) and the zoom
  assert.deepEqual(seen.find((s) => s.tag === 'view-call').files, ['view.png'])
  assert.equal(seen.find((s) => s.tag === 'later').sandbox, null)
  assert.equal(m.views.length, 2)
  assert.equal(m.views[1].region.join(), '100,60,300,200')
  assert.equal(m.model_calls.length, seen.length)
  // the direct designer sees draw tools only; the plan designer never sees them
  assert.ok(after.names.includes('draw_view') && !after.names.includes('plan_apply') && !after.names.includes('measure'))
})

test('draw_view refuses before anything is rendered, and does not leak a path in its reply', () => {
  const reg = createRegistry({ method: 'direct', secondCandidate: false }), c = ctxOf()
  assert.equal(reg.call('draw_view', {}, c).status, 'REFUSED')
  reg.call('draw_patch', { candidate_id: 'A', reset: true, sheet_def: { id: 'main', size: [900, 380] }, set: { blocks: spec1().sheets[0].blocks } }, c)
  reg.call('draw_apply', {}, c)
  const v = reg.call('draw_view', { region: [0, 0, 200, 100] }, c)
  assert.equal(v.status, 'OK')
  assert.ok(!JSON.stringify(v).includes(tmpdir()))
  assert.deepEqual(readdirSync(c.pendingView.dir), ['view.png'])
  assert.equal(reg.call('draw_view', { sheet: 'nope' }, c).status, 'REFUSED')
})

test('cli: --method accepts direct|plan only', () => {
  const r = spawnSync(process.execPath, ['harness/cli.js', 'agent', 'examples/afifo', join(tmp(), 'o'), '--method', 'bogus'], { encoding: 'utf8' })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /--method must be direct or plan/)
})

test('call budget counts adapter retries (CLI attempts) as model calls', () => {
  const turn = () => ({ tool_calls: [call('read_circuit')], meta: { attempts: 2, model: 'x' } })
  const m = runAgent(tinyDir(), join(tmp(), 'run'), { model: fixtureModel([turn, turn, turn, turn]), method: 'direct', maxModelCalls: 3 })
  assert.equal(m.model_calls.length, 2) // 2 + 2 attempts used; the 3rd call is refused
  assert.ok(m.reasons.some((r) => /call limit/.test(r)), m.reasons.join(';'))
})
