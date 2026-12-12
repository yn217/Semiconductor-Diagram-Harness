// PoC driver: OR-Tools CP-SAT vertical alignment on top of the own engine's
// automatic layout (x positions and pin sides kept), SEL pin pitch as a
// decision variable, then libavoid routes the result.
// Usage: node scripts/poc/ortools.js EXAMPLE [OUT_DIR] [PYTHON]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { load, key } from './common.js'
import { width } from '../../harness/layout.js'

const [ex = 'detail', out = 'runs/poc', py = 'runs/.venv/Scripts/python'] = process.argv.slice(2)
const { top, nets } = load(ex)
const base = JSON.parse(readFileSync('samples/placement/' + ex + '-auto.layout.json'))
const owner = new Map()
for (const g of top.groups) for (const id of g.member_ids) owner.set(id, g.id)
const sel = new Set(top.instances.filter((n) => n.gate === 'SEL').map((n) => n.id))
const nodes = Object.entries(base.node_rects).map(([id, r]) => ({ id, ...r, group: owner.get(id) ?? null, sel: sel.has(id) }))
const pins = {}
for (const [k, [px, py]] of Object.entries(base.port_positions)) {
  const id = k.split('.')[0]
  const r = base.node_rects[id]
  if (!r) continue
  const side = px === r.x ? 'left' : px === r.x + r.w ? 'right' : py === r.y ? 'top' : 'bottom'
  pins[k] = [id, side, py - r.y - (sel.has(id) && side === 'left' ? r.h / 2 : 0)]
}
const edges = nets.flatMap((n) => n.sinks.map((s) => [key(n.source), key(s)])).filter(([s, t]) => pins[s] && pins[t])
const frames = Object.fromEntries(Object.entries(base.group_rects).map(([g, r]) => [g, [r.x, r.w]]))
const problem = { nodes, frames, pins, edges, pitches: [16, 24, 32], gap_same: 6, gap_other: 40, weight_bend: 100, weight_height: 1, seconds: 20 }
const res = JSON.parse(execFileSync(py, ['scripts/poc/cpsat_align.py'], { input: JSON.stringify(problem) }).toString())
if (!res.y) throw new Error('CP-SAT ' + res.status)

// Apply: new rects and pins; frames re-fitted around members.
const l = structuredClone(base)
for (const n of nodes) {
  const r = l.node_rects[n.id]
  r.y = res.y[n.id]
  if (n.sel) r.h = res.pitch[n.id] + 16
}
for (const [k, [id, side, rel]] of Object.entries(pins)) {
  const r = l.node_rects[id]
  const x = side === 'left' ? r.x : side === 'right' ? r.x + r.w : l.port_positions[k][0]
  let y
  if (sel.has(id) && side === 'left') y = r.y + r.h / 2 + (rel < 0 ? -1 : 1) * (res.pitch[id] / 2)
  else if (sel.has(id) && side === 'right') y = r.y + r.h / 2
  else if (side === 'top') y = r.y
  else if (side === 'bottom') y = r.y + r.h
  else y = r.y + rel
  l.port_positions[k] = [x, y]
}
for (const g of top.groups) {
  const rs = g.member_ids.map((id) => l.node_rects[id]).filter(Boolean)
  if (!rs.length || !l.group_rects[g.id]) continue
  const old = base.group_rects[g.id],
    oldMembers = g.member_ids.map((id) => base.node_rects[id]).filter(Boolean)
  const padBottom = old.y + old.h - Math.max(...oldMembers.map((r) => r.y + r.h))
  const padTop = Math.min(...oldMembers.map((r) => r.y)) - old.y
  const y0 = Math.min(...rs.map((r) => r.y)) - padTop
  l.group_rects[g.id] = { ...old, y: y0, h: Math.max(...rs.map((r) => r.y + r.h)) + padBottom - y0 }
  l.heading_rects[g.id] = { x: old.x + 5, y: y0 + 2, w: width(g.label, 11) + 2, h: 14 }
}
l.routes = []
mkdirSync(out, { recursive: true })
const file = join(out, ex + '-cpsat.placement.json')
writeFileSync(file, JSON.stringify(l))
const pitch = Object.values(res.pitch)
console.log(JSON.stringify({ library: 'ortools ' + 'CP-SAT', example: ex, status: res.status, ms: res.ms, straight: res.straight, candidate_edges: res.edges, sel_pitch: pitch }))
