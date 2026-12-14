// Failure isolation for complex inputs: call existing harness APIs separately per
// definition. Never change the circuit or move pins. Keep every failed attempt.
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { hash, json, inspect, project } from '../../harness/model.js'
import { elaborate } from '../../harness/occurrences.js'
import { automatic, makeView } from '../../harness/hierarchy.js'
import { render, svg, png, overlay } from '../../harness/render.js'
import { drawingGate } from '../../harness/hardgate.js'
const [id, dir] = process.argv.slice(2)
const src = 'samples/results/' + id
const read = (f) => JSON.parse(fs.readFileSync(f))
const c = read(src + '/circuit.json'),
  ops = read(src + '/operations.json')
const plan = automatic(c.revision)
inspect(c, plan)
const graph = elaborate(c)
fs.mkdirSync(dir)
const save = (p, x) =>
  fs.writeFileSync(
    join(dir, p),
    typeof x === 'string' || Buffer.isBuffer(x) ? x : json(x),
  )
save('hierarchy.json', {
  modules: graph.modules,
  leaves: graph.leaves.map((n) => n.id),
  max_depth: graph.max_depth,
})
const summary = {
  commit: process.env.ENGINE_COMMIT,
  engine: 'main',
  sha256: hash(json(c)),
  leaves: graph.leaves.length,
  depth: graph.max_depth,
  definitions: {},
}
function draw(scope, top, l, view, info) {
  const digest = hash(json(l)),
    base = svg(view)
  save(scope + '/base.svg', base)
  save(scope + '/base.png', png(base))
  save(scope + '/layout.json', l)
  const gate = drawingGate(top, l)
  save(scope + '/gate.json', gate)
  info.hard_gate = gate.legal
  info.issues = gate.counts
  info.operations = {}
  for (const [name, steps] of Object.entries(ops)) {
    const [target, op] = name.includes('/') ? name.split('/') : [id, name]
    if (target !== top.id) continue
    try {
      const source = overlay(
        view,
        l,
        {
          id: op,
          operation: op,
          base_layout_hash: digest,
          schema_version: '0.1',
          steps: steps.map(([refs, text], i) => ({
            id: 's' + (i + 1),
            net_refs: refs.split(' '),
            text,
            predecessors: i ? ['s' + i] : [],
          })),
        },
        digest,
        top,
      )
      if (!source.includes(view.base)) throw Error('base mismatch')
      save(scope + '/' + op + '.svg', source)
      save(scope + '/' + op + '.png', png(source))
      info.operations[op] = 'rendered'
    } catch (e) {
      info.operations[op] = e.message
    }
  }
}
for (const m of c.modules) {
  const top = project(m)
  const info = (summary.definitions[m.id] = {})
  const scope = m.id
  fs.mkdirSync(join(dir, scope))
  try {
    const { l, view, comparison } = makeView(top, plan)
    info.metrics = comparison.report.metrics
    draw(scope, top, l, view, info)
  } catch (e) {
    info.error = e.message.slice(0, 170)
    save(scope + '/failure.txt', e.message + '\n')
    // The stock PoC loads a named input from cwd/examples. Preserve all
    // definitions and change only the entry point to the definition under test.
    const cwd = resolve(dir, 'scratch', scope)
    fs.mkdirSync(join(cwd, 'examples', scope), { recursive: true })
    fs.writeFileSync(
      join(cwd, 'examples', scope, 'circuit.json'),
      json({ ...c, top_module_id: scope }),
    )
    const result = spawnSync(
      process.execPath,
      [resolve('scripts/poc/elk.js'), scope, 'out', 'tuned'],
      { cwd, encoding: 'utf8' },
    )
    info.elk = {}
    try {
      if (result.status)
        throw Error((result.stderr || 'ELK failed').slice(-480))
      const l = read(join(cwd, 'out', scope + '-elk-tuned.layout.json'))
      fs.mkdirSync(join(dir, scope, 'elk'))
      draw(scope + '/elk', top, l, render(top, l), info.elk)
    } catch (err) {
      info.elk.error = err.message
    }
  }
  save('report.json', summary)
  console.log(
    m.id,
    info.error ?? 'native',
    info.elk?.issues ?? info.elk?.error ?? info.hard_gate,
    info.operations ?? info.elk?.operations,
  )
}
