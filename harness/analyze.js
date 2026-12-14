// Wiring analysis for a Designer, BEFORE boxes are placed. Facts only: it never
// decides positions or routes. Everything is derived from the Circuit IR
// structure (module, ports, kinds, widths, peers), never from names alone.
// Interface groupings are CANDIDATES; the Designer decides.
import { verifyLinks } from './semantic-links.js'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { json, boundaryId } from './model.js'
import { measureModule } from './measure.js'
import { validatePlan } from './planapi.js'

const TRACK = 8 // docs/35 4.5: channel capacity = short side / 8 px track
const isPayload = (n) => n.kind === 'data' || n.kind === 'address'
const drawn = (n) => ['data', 'address', 'bundle'].includes(n.kind)
const bits = (n) => n.physical_width_bits ?? n.payload_width_bits
const epId = (e) => e.instance_id ?? boundaryId(e.port_id)
const epName = (e) => (e.instance_id ? e.instance_id + '.' + e.port_id : boundaryId(e.port_id))
const uniq = (a) => [...new Set(a)]

// ---- 1. connections --------------------------------------------------------
function connections(nets) {
  const pairs = new Map()
  const fanout = []
  for (const n of nets) {
    const src = epId(n.source)
    const sinks = uniq(n.sinks.map(epId))
    if (sinks.length > 1) {
      fanout.push({ net: n.id, kind: n.kind, bits: bits(n), from: src, to: sinks, sink_pins: n.sinks.length })
      continue
    }
    const [a, b] = [src, sinks[0]].sort()
    const k = a + '|' + b
    if (!pairs.has(k)) pairs.set(k, { a, b, a_to_b: [], b_to_a: [] })
    pairs.get(k)[src === a ? 'a_to_b' : 'b_to_a'].push(n)
  }
  const side = (list) => {
    const sum = (f) => list.filter(f).reduce((s, n) => s + bits(n), 0)
    return { nets: list.map((n) => n.id), count: list.length, total_bits: sum(() => true), data: { count: list.filter(isPayload).length, bits: sum(isPayload) }, control: { count: list.filter((n) => !isPayload(n)).length, bits: sum((n) => !isPayload(n)) } }
  }
  const list = [...pairs.values()].map((p) => ({ a: p.a, b: p.b, a_to_b: side(p.a_to_b), b_to_a: side(p.b_to_a), count: p.a_to_b.length + p.b_to_a.length, _nets: [...p.a_to_b, ...p.b_to_a] }))
  return { list, fanout }
}

// ---- 2. interface candidates ----------------------------------------------
function interfaces(conn, fanout, netById) {
  const out = []
  for (const c of conn) {
    if (c.a === c.b || c.count < 2) continue
    const ns = c._nets
    const payload = ns.filter(isPayload)
    const comp = ns.filter((n) => !isPayload(n) && bits(n) === 1)
    const wide = ns.filter((n) => !isPayload(n) && bits(n) !== 1)
    if (!payload.length && comp.length < 2) continue
    if (payload.length && !comp.length) continue
    const dir = (n) => (epId(n.source) === c.a ? c.a + '>' + c.b : c.b + '>' + c.a)
    const ref = dir(payload[0] ?? comp[0])
    const role = (n) => (isPayload(n) ? 'payload' : dir(n) === ref ? 'companion_same_direction' : 'companion_opposite_direction')
    const members = [...payload, ...comp].map((n) => ({ net: n.id, direction: dir(n), width_bits: bits(n), kind: n.kind, role: role(n) }))
    const ev = ['all members are point-to-point nets between the same two endpoints ' + c.a + ' and ' + c.b]
    if (payload.length) ev.push('payload: ' + payload.map((n) => n.id + ' ' + bits(n) + 'b').join(', '))
    if (comp.some((n) => dir(n) === ref)) ev.push('1-bit companion(s) in the payload direction: ' + comp.filter((n) => dir(n) === ref).map((n) => n.id).join(', '))
    if (comp.some((n) => dir(n) !== ref)) ev.push('1-bit companion(s) in the opposite direction (handshake back): ' + comp.filter((n) => dir(n) !== ref).map((n) => n.id).join(', '))
    const ambiguity = []
    if (payload.length > 1) ambiguity.push(payload.length + ' payload nets share ' + comp.length + ' companion(s); which companion belongs to which payload is not decidable from structure')
    const related = fanout.filter((f) => (f.from === c.a && f.to.includes(c.b)) || (f.from === c.b && f.to.includes(c.a))).map((f) => f.net)
    out.push({
      id: 'if' + (out.length + 1), candidate: true, endpoints: [c.a, c.b], type: payload.length ? 'payload_with_companions' : 'control_group', members,
      not_merged: wide.map((n) => ({ net: n.id, direction: dir(n), width_bits: bits(n), reason: 'control net wider than 1 bit; kept separate' })),
      related_fanout_nets: related, evidence: ev, ambiguity, total_bits: members.reduce((s, m) => s + m.width_bits, 0),
    })
  }
  return out
}

// ---- 3. repetition ---------------------------------------------------------
const portStruct = (p) => p.direction + ':' + p.kind + ':' + p.width_bits
function repetition(module, nets, ifaceOf) {
  const insts = module.instances
  const byId = new Map(insts.map((i) => [i.id, i]))
  const sig = (i) => [i.module_ref ?? i.type, i.gate ?? '', ...[...i.ports].map(portStruct).sort(), '#' + i.ports.map((p) => p.id).sort().join(',')].join('|')
  const portNet = new Map() // inst.port -> net
  for (const n of nets) for (const e of [n.source, ...n.sinks]) if (e.instance_id) portNet.set(e.instance_id + '.' + e.port_id, n)
  const peerDesc = (e) => {
    const p = byId.get(e.instance_id)
    return 'I:' + sig(p) + ':' + portStruct(p.ports.find((q) => q.id === e.port_id))
  }
  const desc = (inst, port) => {
    const n = portNet.get(inst.id + '.' + port.id)
    if (!n) return 'unconnected'
    const mine = port.direction === 'out' ? n.source : n.sinks.find((s) => s.instance_id === inst.id && s.port_id === port.id)
    const others = [n.source, ...n.sinks].filter((e) => e !== mine)
    const d = others.map((e) => (e.instance_id ? (e.instance_id === inst.id ? 'self' : peerDesc(e)) : 'B:' + (e === n.source ? 'in' : 'out') + ':' + n.kind + ':' + bits(n))).sort()
    return n.kind + ':' + bits(n) + '>' + d.join(',')
  }
  const groups = new Map()
  for (const i of insts) groups.set(sig(i), [...(groups.get(sig(i)) ?? []), i])
  const sets = []
  const irregular = []
  for (const g of groups.values()) {
    if (g.length < 2) continue
    const parts = new Map()
    for (const i of g) {
      const k = JSON.stringify(i.ports.map((p) => [p.id, desc(i, p)]).sort())
      parts.set(k, [...(parts.get(k) ?? []), i])
    }
    if (parts.size > 1)
      irregular.push({ signature_of: g[0].module_ref ?? g[0].type, members: g.map((i) => i.id), status: 'IRREGULAR', partitions: [...parts.values()].map((p) => p.map((i) => i.id)), note: 'instances of the same module/type whose neighbours differ structurally (' + parts.size + ' patterns); repetition only where a partition has 2+ members' })
    for (const members of parts.values()) {
      if (members.length < 2) continue
      const ports = {}
      const ambiguity = []
      const families = [] // shared peers: peer instance -> per member peer port
      for (const p of members[0].ports) {
        const nl = members.map((m) => portNet.get(m.id + '.' + p.id))
        const peers = members.map((m, k) => {
          const n = nl[k]
          if (!n) return null
          const others = [n.source, ...n.sinks].filter((e) => !(e.instance_id === m.id && e.port_id === p.id))
          return others.map(epName).join(' + ')
        })
        ports[p.id] = { nets: nl.map((n) => n?.id ?? null), peers }
        // shared peer instance with one distinct port per member -> an index family
        const single = nl.every((n, k) => n && [n.source, ...n.sinks].filter((e) => !(e.instance_id === members[k].id && e.port_id === p.id)).length === 1)
        if (single) {
          const eps = nl.map((n, k) => [n.source, ...n.sinks].find((e) => !(e.instance_id === members[k].id && e.port_id === p.id)))
          if (eps.every((e) => e.instance_id && e.instance_id === eps[0].instance_id)) {
            const order = byId.get(eps[0].instance_id).ports.map((q) => q.id)
            const pos = eps.map((e) => order.indexOf(e.port_id))
            families.push({ port: p.id, peer: eps[0].instance_id, pos })
            if (new Set(pos).size < pos.length) ambiguity.push('port ' + p.id + ': members reach the same port of ' + eps[0].instance_id)
            else if (!pos.every((v, k) => k === 0 || v > pos[k - 1])) ambiguity.push('port ' + p.id + ': member order is not the declaration order of ' + eps[0].instance_id + ' ports (' + eps.map((e) => e.port_id).join(', ') + '); index k follows the member order, not the peer order')
          }
        }
      }
      for (let x = 0; x < families.length; x++)
        for (let y = x + 1; y < families.length; y++) {
          const rank = (a) => a.map((v) => a.filter((w) => w < v).length).join(',')
          if (rank(families[x].pos) !== rank(families[y].pos)) ambiguity.push('ports ' + families[x].port + ' and ' + families[y].port + ' order their shared peers (' + families[x].peer + ', ' + families[y].peer + ') differently; one index k cannot be assigned from structure')
        }
      const netIds = new Set(Object.values(ports).flatMap((p) => p.nets).filter(Boolean))
      sets.push({
        id: 'rep' + (sets.length + 1), module: members[0].module_ref ?? members[0].type, status: ambiguity.length ? 'AMBIGUOUS' : 'REGULAR',
        members: members.map((m) => m.id), index_basis: 'declaration order of the instances (k = 0..' + (members.length - 1) + '); correspondence of nets is by identical port of the same module',
        ports, nets_per_index: members.map((m, k) => Object.values(ports).map((p) => p.nets[k]).filter(Boolean)), net_count: netIds.size,
        interface_candidates_per_index: members.map((m) => uniq(m.ports.map((p) => ifaceOf.get(portNet.get(m.id + '.' + p.id)?.id)).filter(Boolean))),
        ambiguity, linked_sets: [],
      })
    }
  }
  // sets whose k-th member connects to exactly the k-th (or a permuted) member of another set
  for (const s of sets)
    for (const t of sets) {
      if (s === t || s.members.length !== t.members.length) continue
      const map = s.members.map((m) => uniq(nets.filter((n) => [n.source, ...n.sinks].some((e) => e.instance_id === m)).flatMap((n) => [n.source, ...n.sinks].map((e) => e.instance_id)).filter((id) => t.members.includes(id))).map((id) => t.members.indexOf(id)))
      if (map.every((a) => a.length === 1) && new Set(map.map((a) => a[0])).size === t.members.length)
        s.linked_sets.push({ with: t.id, index_map: map.map((a) => a[0]), aligned: map.every((a, k) => a[0] === k) })
    }
  return { sets, irregular }
}

// ---- 5. feedback -----------------------------------------------------------
function feedback(module, nets) {
  const ids = [...module.instances.map((i) => i.id), ...module.ports.map((p) => boundaryId(p.id))]
  const edges = []
  for (const n of nets) for (const s of uniq(n.sinks.map(epId))) edges.push({ net: n.id, kind: n.kind, from: epId(n.source), to: s })
  // main data direction: reverse post-order of a DFS over data/address nets, started at input boundaries
  const adj = new Map(ids.map((i) => [i, []]))
  for (const e of edges) if (e.kind === 'data' || e.kind === 'address') adj.get(e.from).push(e.to)
  const inb = module.ports.filter((p) => p.direction === 'in').map((p) => boundaryId(p.id))
  const seen = new Set(), post = []
  const dfs = (u) => { seen.add(u); for (const v of adj.get(u)) if (!seen.has(v)) dfs(v); post.push(u) }
  for (const u of [...inb, ...ids]) if (!seen.has(u)) dfs(u)
  const rank = new Map(post.reverse().map((u, i) => [u, i]))
  const back = edges.filter((e) => e.from === e.to || rank.get(e.to) < rank.get(e.from))
  // layers: longest path over forward edges
  const layer = new Map(ids.map((i) => [i, 0]))
  for (const u of post) for (const e of edges) if (e.from === u && rank.get(e.to) > rank.get(u)) layer.set(e.to, Math.max(layer.get(e.to), layer.get(u) + 1))
  // strongly connected components (cycles)
  const out = new Map(ids.map((i) => [i, []]))
  for (const e of edges) out.get(e.from).push(e.to)
  let idx = 0
  const st = [], on = new Set(), low = new Map(), num = new Map(), comps = []
  const strong = (v) => {
    num.set(v, idx); low.set(v, idx++); st.push(v); on.add(v)
    for (const w of out.get(v)) {
      if (!num.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))) } else if (on.has(w)) low.set(v, Math.min(low.get(v), num.get(w)))
    }
    if (low.get(v) === num.get(v)) { const c = []; let w; do { w = st.pop(); on.delete(w); c.push(w) } while (w !== v); if (c.length > 1) comps.push(c.reverse()) }
  }
  for (const v of ids) if (!num.has(v)) strong(v)
  const rec = (e) => ({ net: e.net, from: e.from, to: e.to, kind: e.kind })
  return {
    basis: 'forward = along a DFS order over data/address nets started at input ports; back edge = net whose sink precedes its source in that order. Control nets (ready, full, grant) pointing back are normal.',
    layers: Object.fromEntries([...layer].filter(([i]) => i)),
    data_back_edges: back.filter((e) => e.kind !== 'control').map(rec),
    control_back_edges: back.filter((e) => e.kind === 'control').map(rec),
    cycles: comps.map((c) => ({ instances: c, size: c.length })),
  }
}

// ---- 4. hubs ---------------------------------------------------------------
function hubs(module, nets, measured, unitOf) {
  const rows = []
  for (const i of module.instances) {
    const id = i.id
    const mine = nets.filter((n) => [n.source, ...n.sinks].some((e) => epId(e) === id))
    const outN = mine.filter((n) => epId(n.source) === id)
    const inN = mine.filter((n) => n.sinks.some((s) => epId(s) === id))
    const peers = (list, f) => uniq(list.flatMap(f).filter((x) => x !== id))
    const m = measured[id]
    const pins = { left: 0, right: 0, top: 0, bottom: 0 }
    const units = { left: new Set(), right: new Set(), top: new Set(), bottom: new Set() }
    if (m) for (const [pk, q] of Object.entries(m.pins)) {
      if (!q.drawn) continue
      const side = q.side ?? q.side_default
      pins[side]++
      const n = nets.find((x) => [x.source, ...x.sinks].some((e) => epId(e) === id && e.port_id === pk))
      units[side].add(n ? unitOf.get(n.id) : pk)
    }
    const cap = m?.pin_capacity_per_side
    rows.push({
      instance: id, fan_in_nets: inN.length, fan_out_nets: outN.length, fan_in_peers: peers(inN, (n) => [epId(n.source)]).length, fan_out_peers: peers(outN, (n) => n.sinks.map(epId)).length,
      drawn_nets: mine.filter(drawn).length, total_nets: mine.length,
      pins_needed_per_side: pins, pins_if_interfaces_per_side: Object.fromEntries(Object.entries(units).map(([k, v]) => [k, v.size])),
      pin_capacity_per_side: cap ?? null, box: m ? { w: m.w, h: m.h } : null,
      pin_side_basis: m && Object.values(m.pins).some((q) => q.side) ? 'plan' : 'default (in=left, out=right)',
      overflow: cap ? { left: pins.left > cap.left_right, right: pins.right > cap.left_right, top: pins.top > cap.top_bottom, bottom: pins.bottom > cap.top_bottom } : null,
    })
  }
  return rows.sort((a, b) => b.drawn_nets - a.drawn_nets || b.total_nets - a.total_nets)
}

// ---- 6. cuts (needs a plan) ------------------------------------------------
function cuts(boxes, nets, unitOf) {
  const ids = Object.keys(boxes)
  const gaps = (lo, hi, axis) => {
    const iv = ids.map((i) => [boxes[i][lo], boxes[i][lo] + boxes[i][hi]]).sort((a, b) => a[0] - b[0])
    const res = []
    let end = iv[0]?.[1]
    for (const [s, e] of iv.slice(1)) { if (s > end) res.push({ axis, from: end, to: s }); end = Math.max(end, e) }
    return res
  }
  const centre = (id, axis) => (axis === 'x' ? boxes[id].x + boxes[id].w / 2 : boxes[id].y + boxes[id].h / 2)
  const list = []
  for (const g of [...gaps('x', 'w', 'x'), ...gaps('y', 'h', 'y')]) {
    const mid = (g.from + g.to) / 2
    const cross = nets.filter((n) => {
      const e = [epId(n.source), ...n.sinks.map(epId)]
      if (!e.every((i) => boxes[i])) return false
      const side = e.map((i) => centre(i, g.axis) < mid)
      return side.some((s) => s !== side[0])
    })
    const width = g.to - g.from
    const capacity = Math.floor(width / TRACK)
    const dr = cross.filter(drawn)
    list.push({
      kind: g.axis === 'x' ? 'vertical_cut' : 'horizontal_cut', at: mid, free_gap_px: width, free_lanes: capacity,
      crossing_nets_drawn: dr.length, crossing_nets_all: cross.length, crossing_units_drawn: uniq(dr.map((n) => unitOf.get(n.id))).length,
      overflow_if_drawn_individually: dr.length > capacity, overflow_all_nets: cross.length > capacity, nets_drawn: dr.map((n) => n.id),
    })
  }
  return list
}

// Boxes of a plan for the module: top module through the plan validator (relative
// constraints resolved); other modules only from explicit blocks.
function planBoxes(circuit, module, plan, measured) {
  if (!plan) return null
  const top = module.id === circuit.top_module_id
  if (top) {
    const r = validatePlan(plan, circuit)
    const boxes = {}
    for (const [id, b] of r.boxes) boxes[id] = { x: b.x, y: b.y, w: b.w, h: b.h }
    if (Object.keys(boxes).length) return { boxes, basis: r.errors.length ? 'partial: plan has ' + r.errors.length + ' error(s); boxes placed before the first failure' : 'validated plan (relative constraints resolved)' }
  }
  const part = top ? plan : plan.modules?.[module.id]
  if (!part?.blocks) return null
  const boxes = {}
  for (const [id, b] of Object.entries(part.blocks)) if (measured[id]) boxes[id] = { x: b.x - measured[id].w / 2, y: b.y - measured[id].h / 2, w: measured[id].w, h: measured[id].h }
  return Object.keys(boxes).length ? { boxes, basis: 'explicit blocks only (relative constraints not resolved)' } : null
}

export function analyzeModule(circuit, module, plan = null) {
  const nets = module.nets
  const netById = new Map(nets.map((n) => [n.id, n]))
  const { list: conn, fanout } = connections(nets)
  const ifs = interfaces(conn, fanout, netById)
  const unitOf = new Map(nets.map((n) => [n.id, n.id]))
  const ifaceOf = new Map()
  for (const f of ifs) for (const m of f.members) { unitOf.set(m.net, f.id); ifaceOf.set(m.net, f.id) }
  const part = module.id === circuit.top_module_id ? plan : plan?.modules?.[module.id]
  const projected = { ...module, instances: [...module.instances, ...module.ports.filter(drawn).map((p) => ({ id: boundaryId(p.id), type: 'boundary', label: p.id, detail: '', ports: [{ ...p, direction: p.direction === 'in' ? 'out' : 'in' }] }))] }
  // measure.js reads project(); the module itself is passed so box sizes are the engine's
  const measured = measureModule(module, part)
  const rep = repetition(module, nets, ifaceOf)
  const hubRows = hubs(projected, nets, measured, unitOf)
  const pb = planBoxes(circuit, module, plan, measured)
  const units = uniq([...unitOf.values()])
  const unitsDrawn = uniq(nets.filter(drawn).map((n) => unitOf.get(n.id)))
  const out = {
    instances: module.instances.length, nets: nets.length,
    connections: conn.map(({ _nets, ...c }) => c),
    fanout_nets: fanout,
    interface_candidates: ifs,
    repetition: rep.sets, repetition_irregular: rep.irregular,
    hubs: hubRows,
    feedback: feedback(module, nets),
    demand: {
      individual: { nets: nets.length, drawn_nets: nets.filter(drawn).length, total_bits: nets.reduce((s, n) => s + bits(n), 0), drawn_bits: nets.filter(drawn).reduce((s, n) => s + bits(n), 0) },
      as_interfaces: { units: units.length, drawn_units: unitsDrawn.length, interface_candidates: ifs.length, nets_inside_candidates: ifaceOf.size, unmerged_nets: nets.length - ifaceOf.size },
      top_hubs: hubRows.slice(0, 5).map((h) => ({ instance: h.instance, drawn_nets: h.drawn_nets, total_nets: h.total_nets })),
      cuts: pb ? { basis: pb.basis, boxes: pb.boxes, list: cuts(pb.boxes, nets, unitOf) } : null,
    },
  }
  return out
}

const ASSUMPTIONS = [
  'Prediction, not a routing result. Nothing here places or routes anything.',
  'Interface candidates group nets between the same two instances only; boundary ports are separate endpoints; nets with several sink instances are listed as fanout_nets and never merged.',
  'Repetition compares module/type, port structure and peer structure (peer module, port direction/kind/width); the index k is the declaration order of the members. Peer ports of equal structure but different function cannot be told apart.',
  'Cuts: a vertical (horizontal) cut is a gap between box x (y) intervals that no box overlaps; a net crosses it when its endpoints lie on both sides (box centres). Free lanes = gap / 8 px track. Detours around the cut are not modelled, so a crossing count above the lane count means likely congestion, not a certain failure.',
  'Pin capacity is that of the box at its text-only size (measure.js); a box with more pins grows, so "overflow" marks pin-driven boxes, not an error. Side defaults: in=left, out=right unless a plan gives sides.',
  'Drawn nets are data/address nets (the default view draws no control nets); crossing_nets_all includes control nets for views that draw them.',
]

// analyze INPUT_DIR OUT_DIR [PLAN.json] -> OUT_DIR/analysis.json, analysis.md
export function analyze(dir, out, planFile) {
  const circuit = JSON.parse(readFileSync(join(dir, 'circuit.json')))
  const plan = planFile ? JSON.parse(readFileSync(planFile)) : null
  const modules = {}
  for (const m of circuit.modules) if (!m.black_box) modules[m.id] = { top: m.id === circuit.top_module_id, ...analyzeModule(circuit, m, plan) }
  const result = { schema: 'analysis-wiring/0.1', circuit_revision: circuit.revision, plan: planFile ?? null, assumptions: ASSUMPTIONS, modules }
  const evidence = join(dir, 'semantic-links.json')
  if (existsSync(evidence)) result.semantic_links = verifyLinks(circuit, JSON.parse(readFileSync(evidence)))
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'analysis.json'), json(result))
  writeFileSync(join(out, 'analysis.md'), markdown(result))
  return result
}

export function markdown(r) {
  const L = ['# Wiring analysis (' + r.circuit_revision + ')', '', ...r.assumptions.map((a) => '- ' + a), '']
  for (const [id, m] of Object.entries(r.modules)) {
    L.push('## ' + id + (m.top ? ' (top)' : ''), '', m.instances + ' instances, ' + m.nets + ' nets. Wires individually: ' + m.demand.individual.nets + ' (drawn ' + m.demand.individual.drawn_nets + '); as interfaces: ' + m.demand.as_interfaces.units + ' units (drawn ' + m.demand.as_interfaces.drawn_units + ', ' + m.demand.as_interfaces.interface_candidates + ' candidates).', '')
    L.push('Top hubs: ' + m.demand.top_hubs.map((h) => h.instance + ' (' + h.drawn_nets + ' drawn / ' + h.total_nets + ' nets)').join(', '), '')
    if (m.interface_candidates.length) L.push('Interface candidates:', ...m.interface_candidates.slice(0, 12).map((f) => '- ' + f.id + ' ' + f.endpoints.join(' <-> ') + ': ' + f.members.map((x) => x.net + '(' + x.width_bits + 'b ' + x.direction + ')').join(', ') + (f.ambiguity.length ? ' [AMBIGUOUS]' : '')), '')
    if (m.repetition.length || m.repetition_irregular.length) L.push('Repetition:', ...m.repetition.map((s) => '- ' + s.id + ' ' + s.module + ' [' + s.members.join(', ') + '] ' + s.status + (s.ambiguity.length ? ': ' + s.ambiguity.join('; ') : '') + (s.linked_sets.length ? ' / linked ' + s.linked_sets.map((l) => l.with + (l.aligned ? ' aligned' : ' permuted')).join(', ') : '')), ...m.repetition_irregular.map((s) => '- IRREGULAR ' + s.signature_of + ' [' + s.members.join(', ') + ']'), '')
    L.push('Feedback: ' + m.feedback.data_back_edges.length + ' data back edges, ' + m.feedback.control_back_edges.length + ' control back edges, ' + m.feedback.cycles.length + ' cycles.', '')
    const hot = m.hubs.filter((h) => h.overflow && Object.values(h.overflow).some(Boolean))
    if (hot.length) L.push('Pins exceed the capacity of the text-only box (the box then grows with its pins; these boxes become pin-driven): ' + hot.map((h) => h.instance).join(', '), '')
    if (m.demand.cuts) L.push('Cuts (' + m.demand.cuts.basis + '):', ...m.demand.cuts.list.map((c) => '- ' + c.kind + ' @' + c.at + ': drawn ' + c.crossing_nets_drawn + ' vs ' + c.free_lanes + ' lanes' + (c.overflow_if_drawn_individually ? ' CONGESTED' : '')), '')
  }
  return L.join('\n') + '\n'
}

// Compact view for the Tool Registry.
export function compact(r, moduleId) {
  const id = moduleId ?? Object.keys(r.modules).find((k) => r.modules[k].top)
  const m = r.modules[id]
  if (!m) return null
  return {
    ...(r.semantic_links ? { semantic_links: r.semantic_links } : {}),
    module: id, instances: m.instances, nets: m.nets, assumptions: r.assumptions.slice(0, 2),
    connections: m.connections.sort((a, b) => b.count - a.count).slice(0, 15).map((c) => c.a + '<->' + c.b + ': ' + c.a_to_b.count + '>/' + c.b_to_a.count + '< nets, ' + (c.a_to_b.data.bits + c.b_to_a.data.bits) + 'b data'),
    fanout_nets: m.fanout_nets.slice(0, 20).map((f) => f.net + ' ' + f.from + '->' + f.to.join(',') + ' ' + f.bits + 'b'),
    interface_candidates: m.interface_candidates.slice(0, 20).map((f) => ({ id: f.id, between: f.endpoints, members: f.members.map((x) => x.net + ':' + x.direction + ':' + x.width_bits + 'b:' + x.role), ambiguity: f.ambiguity.length ? f.ambiguity : undefined })),
    repetition: m.repetition.map((s) => ({ id: s.id, module: s.module, members: s.members, status: s.status, ambiguity: s.ambiguity.length ? s.ambiguity : undefined, nets_per_index: s.nets_per_index, linked: s.linked_sets.length ? s.linked_sets : undefined })),
    repetition_irregular: m.repetition_irregular,
    hubs: m.hubs.slice(0, 8).map((h) => ({ instance: h.instance, fan_in: h.fan_in_nets, fan_out: h.fan_out_nets, drawn_nets: h.drawn_nets, pins: h.pins_needed_per_side, pins_if_interfaces: h.pins_if_interfaces_per_side, capacity: h.pin_capacity_per_side, overflow: h.overflow && Object.entries(h.overflow).filter(([, v]) => v).map(([k]) => k) })),
    feedback: { data_back_edges: m.feedback.data_back_edges, control_back_edge_count: m.feedback.control_back_edges.length, control_back_edges: m.feedback.control_back_edges.slice(0, 20), cycles: m.feedback.cycles, layers: m.feedback.layers },
    demand: { ...m.demand, cuts: m.demand.cuts && { basis: m.demand.cuts.basis, list: m.demand.cuts.list.map(({ nets_drawn, ...c }) => c) } },
  }
}
