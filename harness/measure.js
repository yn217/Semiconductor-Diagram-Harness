// docs/38 section 4 (size query): per module, per instance box size, pin
// positions and size driver, so a Designer can size a plan BEFORE placing.
// Read-only: uses layout.boxSize unchanged; no sizing rule is changed here.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { project, visible, key, json } from './model.js'
import { boxSize, width, funnel, FUNNEL_INSET } from './layout.js'

const PITCH = 16 // planapi.js: plan ports -> pins pitch
const SIDES = ['left', 'right', 'top', 'bottom']
// Constants of the engine that a Designer needs when spacing boxes.
export const MARGINS = { text_pad_each_side: 5, pin_pitch: 16, group_frame_pad: 7, group_frame_top: 15, relative_default_gap: 40, pin_edge_reserve: 8 }

// plan: layout plan (top-level or modules.<id> part) or null. Pins from plan.ports
// use the same rule as planapi.validateModule (centred, 16 px pitch, by order).
function pinsOf(part, instIds, active) {
  const groups = new Map()
  for (const [name, p] of Object.entries(part?.ports ?? {})) {
    const id = [...instIds].filter((i) => name.startsWith(i + '.')).sort((a, b) => b.length - a.length)[0]
    if (!id || !active.has(name) || !SIDES.includes(p.side)) continue
    const k = id + '|' + p.side
    groups.set(k, [...(groups.get(k) ?? []), { name, order: p.order }])
  }
  const pins = {}
  for (const [k, list] of groups) {
    list.sort((a, b) => a.order - b.order)
    list.forEach(({ name }, i) => (pins[name] = { side: k.split('|')[1], offset: (i - (list.length - 1) / 2) * PITCH }))
  }
  return pins
}

export function measureModule(module, part) {
  const top = project(module)
  const active = new Set(top.nets.filter(visible).flatMap((n) => [n.source, ...n.sinks].map(key)))
  const pins = pinsOf(part, top.instances.map((n) => n.id), active)
  const instances = {}
  for (const n of top.instances) {
    const text = { label: width(n.label), detail: width(n.detail || '', 11) }
    const { w, h } = boxSize(n, pins)
    const textOnly = boxSize(n, null)
    const textW = (funnel(n) ? FUNNEL_INSET : 0) + Math.max(text.label, text.detail) + 10 + (n.type === 'fifo' || n.type === 'port' ? 8 : 0)
    const driverW = n.gate ? 'gate symbol' : w > textW ? 'pins' : text.detail > text.label ? 'detail' : 'label'
    const driverH = n.gate ? 'gate symbol' : h > textOnly.h ? 'pins' : n.detail ? 'detail line (fixed 34)' : 'fixed 20'
    const p = {}
    for (const port of n.ports) {
      const k = n.id + '.' + port.id
      p[port.id] = {
        // suggestion only: the engine has no default side; without a plan pin the
        // wire leaves the box edge nearest the route.
        side_default: port.direction === 'in' ? 'left' : 'right',
        side: pins[k]?.side ?? null,
        offset: pins[k]?.offset ?? null,
        drawn: active.has(k),
        kind: port.kind,
        width_bits: port.width_bits,
      }
    }
    const drawnPorts = n.ports.filter((q) => active.has(n.id + '.' + q.id))
    instances[n.id] = {
      w,
      h,
      symbol: n.gate ? { gate: n.gate } : funnel(n) ? { funnel: funnel(n).kind } : 'rect',
      text_width: { label: text.label, detail: text.detail },
      text_only: textOnly,
      driver: { w: driverW, h: driverH },
      drawn_ports: drawnPorts.length,
      // smallest box edge length that fits k pins on a side is 2*(|offset|+8)
      pin_capacity_per_side: { left_right: Math.floor((h - 16) / PITCH) + 1, top_bottom: Math.floor((w - 16) / PITCH) + 1 },
      pins: p,
      min_margin: { ...MARGINS, note: 'edge-to-edge gap to neighbours: relative gap default 40; wires need free tracks (8 px) between boxes' },
    }
  }
  return instances
}

// measure INPUT_DIR OUT_DIR [PLAN.json] -> OUT_DIR/measure.json
export function measure(dir, out, planFile) {
  const circuit = JSON.parse(readFileSync(join(dir, 'circuit.json')))
  const plan = planFile ? JSON.parse(readFileSync(planFile)) : null
  const modules = {}
  for (const m of circuit.modules) {
    if (m.black_box) continue
    const part = m.id === circuit.top_module_id ? plan : plan?.modules?.[m.id]
    modules[m.id] = { top: m.id === circuit.top_module_id, instances: measureModule(m, part) }
  }
  const result = { schema: 'measure/0.1', circuit_revision: circuit.revision, plan: planFile ?? null, note: 'sizes use the current engine rules (layout.boxSize); pins are those of the plan, null if not planned', modules }
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'measure.json'), json(result))
  return result
}
