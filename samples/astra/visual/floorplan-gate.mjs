import assert from 'node:assert/strict'
import fs from 'node:fs'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { project, validate, hash, json } from '../../../harness/model.js'
import { drawingGate } from '../../../harness/hardgate.js'
import { render, svg, png, overlay } from '../../../harness/render.js'
import { save } from './draw.mjs'

const input = 'samples/results/L2C'
const compact = process.argv.includes('--compact')
const candidates = join(input, compact ? 'visual/compact' : 'visual/floorplan')
const out = resolve(process.argv[2] ?? join(candidates, 'standard-gate'))
fs.mkdirSync(out, { recursive: true })
const read = (p) => JSON.parse(fs.readFileSync(p))
const circuit = read(join(input, 'circuit.json'))
const top = project(circuit.modules.find((m) => m.id === circuit.top_module_id))
const operations = read(join(input, 'operations.json'))
const frameKeys = ['bankArray', 'front', 'command', 'refill', 'egress']
const viewMembers = [
  ['b0', 'b1', 'b2', 'b3'],
  ['req0', 'req1', 'issue'],
  ['mem', 'cmd'],
  ['ret', 'fill'],
  ['reply', 'out0', 'out1'],
]
const dimensions = ({ x, y, w, h }) => ({ x, y, w, h })
const endpointKey = (p) => p.instance_id + '.' + p.port_id

function convert(source, mode) {
  const view = structuredClone(top)
  const node_rects = Object.fromEntries(
    Object.entries(source.nodes).map(([id, box]) => [id, dimensions(box)]),
  )
  const group_rects = {},
    heading_rects = {},
    port_positions = {}
  const frames = Object.fromEntries(
    source.groups.map((frame, i) => [frameKeys[i], frame]),
  )
  if (mode === 'splitView')
    view.groups = frameKeys.map((id, i) => ({
      id,
      label: frames[id].label,
      member_ids: viewMembers[i],
      parent_module_id: top.id,
      reason: 'Experimental floorplan view',
    }))
  for (const g of view.groups) {
    let frame = frames[g.id]
    if (compact) {
      const rects = g.member_ids.map((id) => node_rects[id])
      const x = Math.min(...rects.map((r) => r.x)) - 14,
        y = Math.min(...rects.map((r) => r.y)) - 24
      frame = {
        x,
        y,
        w: Math.max(...rects.map((r) => r.x + r.w)) - x + 14,
        h: Math.max(...rects.map((r) => r.y + r.h)) - y + 14,
      }
    }
    if (!frame) {
      assert.equal(g.id, 'lower')
      const a = frames.refill,
        b = frames.command
      const x = Math.min(a.x, b.x),
        y = Math.min(a.y, b.y)
      frame = {
        x,
        y,
        w: Math.max(a.x + a.w, b.x + b.w) - x,
        h: Math.max(a.y + a.h, b.y + b.h) - y,
      }
    }
    group_rects[g.id] = dimensions(frame)
    const headingWidth = g.label.length * 8
    heading_rects[g.id] = {
      x: frame.heading?.[0] ?? frame.x + frame.w - headingWidth - 12,
      y: frame.y + 2,
      w: headingWidth,
      h: 15,
    }
  }
  const routes = source.routes.map((r) => {
    assert(r.badge)
    port_positions[endpointKey(r.src)] = r.pts[0]
    port_positions[endpointKey(r.dst)] = r.pts.at(-1)
    return {
      net_id: r.k,
      points: r.pts,
      stroke: r.stroke ?? Math.min(source.busCap, 1 + Math.log2(r.bits) / 5),
      label: {
        x: r.badge[0] - 16,
        y: r.badge[1] - 8,
        w: 32,
        h: 16,
      },
    }
  })
  const layout = {
    schema_version: '0.1',
    id: 'floorplan-' + mode,
    circuit_revision: circuit.revision,
    units: 'px',
    view_kind: 'datapath',
    node_rects,
    group_rects,
    heading_rects,
    port_positions,
    routes,
  }
  // If an ingress route occupies the whole top label slot, grow the frame's
  // right header lane and slide the label there. Keep the title inside its
  // group and let the same hard gate reject any new collision.
  for (const g of view.groups) {
    let gate = drawingGate(view, layout)
    const titleCollision = () =>
      gate.violations.some(
        (v) =>
          v.rule === 'HG-008' &&
          v.message.includes('文字「' + g.label + '」'),
      )
    for (let extra = 0; titleCollision() && extra < 192; extra += 16) {
      const candidate = structuredClone(layout)
      candidate.group_rects[g.id].w += 16
      candidate.heading_rects[g.id].x += 16
      const next = drawingGate(view, candidate)
      if (next.violations.length >= gate.violations.length) break
      Object.assign(layout, candidate)
      gate = next
    }
  }
  validate('layout', layout)
  return { layout, view }
}

function adjustAnnotations(view, initial) {
  const layout = structuredClone(initial)
  const changes = []
  const lower = layout.group_rects.lower
  if (lower) {
    // Keep the lower group outside the front group and clear of dispatch.
    // Its left edge may move right while all of its members remain enclosed.
    const x = Math.max(
      lower.x,
      layout.node_rects.issue.x + layout.node_rects.issue.w + 14,
    )
    changes.push({ group: 'lower', from: lower.x, to: x })
    lower.w += lower.x - x
    lower.x = x
  }
  let gate = drawingGate(view, layout)
  for (const route of layout.routes) {
    const target = 'net:' + route.net_id
    if (
      !gate.violations.some(
        (v) => v.rule === 'HG-008' && v.id.split('/').includes(target),
      )
    )
      continue
    const original = { ...route.label }
    const count = gate.violations.length
    const offsets = [3, 6, 9, 12, 15, 18, 21, 24].flatMap((n) => [
      [n, 0],
      [-n, 0],
      [0, n],
      [0, -n],
      [n, n],
      [-n, n],
      [n, -n],
      [-n, -n],
    ])
    let accepted = false
    for (const [dx, dy] of offsets) {
      route.label = { ...original, x: original.x + dx, y: original.y + dy }
      const candidate = drawingGate(view, layout)
      if (
        candidate.violations.length >= count ||
        candidate.violations.some((v) => v.id.split('/').includes(target))
      )
        continue
      changes.push({ net: route.net_id, dx, dy })
      gate = candidate
      accepted = true
      break
    }
    if (!accepted) route.label = original
  }
  return { layout, gate, changes }
}

const summary = {}
const candidatesToCheck = compact
  ? [
      ['grid', 'grid.json'],
      ['channels', 'channels.json'],
    ]
  : [
      ['horizontal', 'placement.json'],
      ['grid', 'grid-placement.json'],
    ]
for (const [shape, file] of candidatesToCheck) {
  const source = read(join(candidates, file))
  for (const mode of compact
    ? ['circuitGroups']
    : ['circuitGroups', 'splitView']) {
    const name = shape + '-' + mode
    const dest = join(out, name)
    fs.mkdirSync(dest, { recursive: true })
    const { layout: initial, view } = convert(source, mode)
    const before = drawingGate(view, initial)
    const { layout, gate, changes } = adjustAnnotations(view, initial)
    assert.deepEqual(layout.port_positions, initial.port_positions)
    assert.deepEqual(layout.node_rects, initial.node_rects)
    assert.deepEqual(
      layout.routes.map((r) => r.points),
      initial.routes.map((r) => r.points),
    )
    const layoutFile = join(dest, 'layout.json')
    save(layoutFile, layout)
    save(join(dest, 'annotation-delta.json'), { before, after: gate, changes })
    save(join(dest, 'gate.json'), gate)
    const drawing = render(view, layout),
      base = svg(drawing)
    save(join(dest, 'base.svg'), base)
    save(join(dest, 'base.png'), png(base))
    const result = (summary[name] = {
      legal: gate.legal,
      issues: gate.counts,
      before: before.counts,
      operations: {},
    })
    const digest = hash(json(layout))
    for (const [op, steps] of Object.entries(operations).filter(
      ([name]) => !name.includes('/'),
    )) {
      try {
        const plan = {
          id: op,
          operation: op,
          schema_version: '0.1',
          base_layout_hash: digest,
          steps: steps.map(([refs, text], i) => ({
            id: 's' + (i + 1),
            net_refs: refs.split(' '),
            text,
            predecessors: i ? ['s' + i] : [],
          })),
        }
        const source = overlay(drawing, layout, plan, digest, view)
        assert(source.includes(drawing.base))
        result.operations[op] = 'rendered'
        save(join(dest, op + '.svg'), source)
        save(join(dest, op + '.png'), png(source))
      } catch (error) {
        result.operations[op] = error.message
      }
    }
    if (mode === 'circuitGroups') {
      const cli = spawnSync(
        process.execPath,
        [
          'harness/cli.js',
          'check-layout',
          input,
          layoutFile,
          join(dest, 'cli'),
        ],
        { encoding: 'utf8' },
      )
      if (cli.error) throw cli.error
      assert(fs.existsSync(join(dest, 'cli', 'validation.json')), cli.stderr)
      const validation = read(join(dest, 'cli', 'validation.json'))
      result.cli = {
        exitCode: cli.status,
        status: validation.status,
        topologyError: validation.topology_error,
        unresolved: validation.unresolved,
      }
    }
    console.log(name, { ...result, cli: result.cli?.status })
  }
}
save(join(out, 'summary.json'), summary)
