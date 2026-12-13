import Ajv from 'ajv'
import { stageLabels } from './pipeline.js'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

export const hash = (data) => createHash('sha256').update(data).digest('hex')
export const json = (value) => JSON.stringify(value, null, 2) + '\n'
export const key = (p) => (p.instance_id ?? '@') + '.' + p.port_id
// 'bundle' exists only in a View IR (docs/32): a display aggregate of nets.
export const visible = (net) => ['data', 'address', 'bundle'].includes(net.kind)
export function check(ok, message) {
  if (!ok) throw new Error(message)
}
const ajv = new Ajv()
const schemas = new Map()
export function validate(name, value) {
  if (!schemas.has(name)) {
    const file = new URL('../schemas/' + name + '.schema.json', import.meta.url)
    schemas.set(name, ajv.compile(JSON.parse(readFileSync(file))))
  }
  const test = schemas.get(name)
  check(test(value), name + ' ' + ajv.errorsText(test.errors))
}
function index(items, scope) {
  const result = new Map()
  for (const item of items) {
    check(!result.has(item.id), 'duplicate ' + scope + ' ' + item.id)
    result.set(item.id, item)
  }
  return result
}
export function inspect(circuit, placement) {
  validate('circuit', circuit)
  validate('placement', placement)
  check(circuit.revision === placement.circuit_revision, 'revision mismatch')
  const modules = index(circuit.modules, 'module')
  const done = new Set(),
    active = new Set()
  function visit(id) {
    check(!active.has(id), 'hierarchy cycle ' + id)
    if (done.has(id)) return
    active.add(id)
    const m = modules.get(id)
    check(m, 'missing module ' + id)
    index(m.ports, id)
    const nodes = index(m.instances, id)
    const ports = new Map()
    if (m.black_box)
      check(
        !m.instances.length && !m.nets.length && !m.groups.length,
        'black box has internals ' + id,
      )
    else
      for (const p of m.ports) {
        // The module's input drives an internal net. Outputs receive it.
        ports.set('@.' + p.id, {
          ...p,
          direction: p.direction === 'in' ? 'out' : 'in',
        })
      }
    for (const n of nodes.values()) {
      check((n.type === 'module') === !!n.module_ref, 'module_ref ' + n.id)
      const local = index(n.ports, n.id)
      if (n.module_ref) {
        visit(n.module_ref)
        const boundary = modules.get(n.module_ref).ports
        check(
          boundary.length === local.size &&
            boundary.every((p) =>
              ['kind', 'direction', 'width_bits'].every(
                (k) => local.get(p.id)?.[k] === p[k],
              ),
            ),
          'boundary ' + n.id,
        )
      }
      for (const p of local.values()) ports.set(n.id + '.' + p.id, p)
    }
    index(m.nets, 'net')
    for (const net of m.nets) {
      check(
        net.payload_width_bits <= net.physical_width_bits,
        'payload ' + net.id,
      )
      for (const [i, end] of [net.source, ...net.sinks].entries()) {
        const p = ports.get(key(end))
        check(p, 'missing or reused port ' + key(end))
        check(
          p.direction === (i ? 'in' : 'out') && p.kind === net.kind,
          'direction/kind ' + key(end),
        )
        check(p.width_bits === net.physical_width_bits, 'width ' + key(end))
        ports.delete(key(end))
      }
    }
    check(!ports.size, 'unconnected ' + [...ports.keys()].join(', '))
    const grouped = new Set()
    for (const g of index(m.groups, 'group').values()) {
      check(g.parent_module_id === id, 'group parent ' + g.id)
      check(
        new Set(g.member_ids).size === g.member_ids.length,
        'duplicate group member ' + g.id,
      )
      for (const ref of g.member_ids) {
        check(
          nodes.has(ref) && (g.display === false || !grouped.has(ref)),
          'group member ' + ref,
        )
        if (g.display !== false) grouped.add(ref)
      }
    }
    active.delete(id)
    done.add(id)
  }
  visit(circuit.top_module_id)
  const reachable = new Set(done)
  for (const id of modules.keys()) visit(id)
  for (const id of Object.keys(placement.modules ?? {})) {
    check(
      id !== circuit.top_module_id &&
        reachable.has(id) &&
        !modules.get(id).black_box,
      'invalid module placement ' + id,
    )
    check(
      placement.modules[id].circuit_revision === circuit.revision,
      'revision mismatch ' + id,
    )
  }
  const top = project(modules.get(circuit.top_module_id))
  check(top.instances.length && !top.black_box, 'empty top')
  inspectPlacement(top, placement)
  return top
}

export const boundaryId = (id) => 'boundary_' + id
// FLOW-007 / RT-006: buses between the same resource pair are told apart by
// the sink port name (shared prefix removed), not by width alone.
function nameParallel(nets) {
  const pairs = new Map()
  for (const n of nets.filter(visible))
    for (const s of n.sinks) {
      const k = n.source.instance_id + '>' + s.instance_id
      if (!pairs.has(k)) pairs.set(k, [])
      pairs.get(k).push([n, s.port_id, s.instance_id])
    }
  for (const list of pairs.values()) {
    if (list.length < 2) continue
    const ids = list.map(([, p]) => p)
    let prefix = ids[0]
    for (const id of ids) while (!id.startsWith(prefix)) prefix = prefix.slice(0, -1)
    const cut = ids.every((id) => id.length > prefix.length) ? prefix.length : 0
    for (const [n, p, s] of list) {
      n.label_name ??= p.slice(cut)
      // The name tells apart parallel buses of one resource pair; a branch to
      // another sink with no parallel bus needs the width only.
      ;(n.label_sinks ??= []).push(s)
    }
  }
}
export function project(m) {
  const boundaries = m.ports.filter(visible).map((p) => ({
    id: boundaryId(p.id),
    type: 'boundary',
    label: p.id,
    detail: p.direction.toUpperCase() + ' / ' + p.width_bits + ' bit',
    ports: [p],
  }))
  const labels = stageLabels(m)
  const instances = [
    ...m.instances.map((n) =>
      n.gate === 'DFF' ? { ...n, stage: labels.get(n.id) ?? '?' } : n,
    ),
    ...boundaries,
  ]
  index(instances, 'boundary alias ' + m.id)
  const mapEndpoint = (e) =>
    e.instance_id === null ? { ...e, instance_id: boundaryId(e.port_id) } : e
  const nets = m.nets.map((n) => ({
    ...n,
    source: mapEndpoint(n.source),
    sinks: n.sinks.map(mapEndpoint),
  }))
  nameParallel(nets)
  return {
    ...m,
    instances,
    groups: m.groups.filter((g) => g.display !== false),
    nets,
  }
}

export function inspectPlacement(top, placement) {
  const fixed = Object.keys(placement.centers)
  const activePins = new Set(
    top.nets.filter(visible).flatMap((n) => [n.source, ...n.sinks].map(key)),
  )
  for (const id of Object.keys(placement.pins ?? {}))
    check(activePins.has(id), 'unknown or hidden pin ' + id)
  check(
    fixed.every((id) => top.instances.some((n) => n.id === id)) &&
      (placement.auto || fixed.length === top.instances.length),
    'placement coverage',
  )
  for (const id of Object.keys(placement.via))
    check(
      top.nets.some((n) => n.id === id && visible(n)),
      'unknown or hidden route ' + id,
    )
}

export function performance(net) {
  const {
    clock_frequency_mhz: f,
    transfers_per_cycle: r,
    parallel_channels: n,
    efficiency: e,
  } = net
  const peak = f && r && n ? (net.payload_width_bits * f * r * n) / 8000 : null
  const effective = peak != null && e != null ? peak * e : null
  return {
    peak_GBps: peak,
    effective_GBps: effective,
    latency_cycles: net.latency_cycles ?? null,
    shortage:
      effective != null && net.required_GBps != null
        ? effective < net.required_GBps
        : null,
  }
}
