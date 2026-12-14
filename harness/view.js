// View Planning (docs/32): decide what the drawing shows before placement.
// The Circuit IR is never modified. The View IR is a module of the same shape
// (instances, nets, groups) plus `view_ir`, the map back to the Circuit IR, so
// the placer, router, renderer and hard gate run on it unchanged.
import { check, key, visible } from './model.js'
import { arrayOf } from './array.js'

export const MODES = ['detail', 'interface', 'functional', 'indexed']

// GL-007: a gate-level drawing (every resource is a gate, FF or SEL apart from
// external ports) shows direction by the symbols' input and output sides and
// draws no arrow heads. Other drawings end every sink in an arrow (FLOW-001).
// An explicit top.arrow_policy ('sink' | 'none') overrides the default.
export function arrowPolicy(top) {
  if (top.arrow_policy) return top.arrow_policy
  const core = top.instances.filter((n) => !['boundary', 'interface', 'port'].includes(n.type))
  return core.length && core.every((n) => n.gate) ? 'none' : 'sink'
}
export const BUNDLE_STROKE = 6
const TBD = 'TBD'
const UNKNOWN = 'Unknown'

// "interface:expand=a,b" -> { mode: 'interface', expand: ['a', 'b'] }
export function parseView(text) {
  if (!text) return { mode: 'detail', expand: [] }
  const [mode, ...opts] = text.split(':')
  check(MODES.includes(mode), 'unknown view mode ' + mode + ' (' + MODES.join('|') + ')')
  const spec = { mode, expand: [] }
  for (const o of opts) {
    const [k, v] = o.split('=')
    if (o === 'labels=boundary' && mode === 'detail') {
      spec.endpoints = true
      continue
    }
    check((k === 'expand' || k === 'color') && v, 'unknown view option ' + o)
    if (k === 'color') {
      check(['mono', 'family'].includes(v), 'unknown color option ' + v + ' (mono|family)')
      spec.color = v
    } else spec.expand.push(...v.split(',').filter(Boolean))
  }
  return spec
}

// Functional class of a net at a hierarchical endpoint: follow the port into
// the child definition and take the first child instance reached. Derived from
// the IR hierarchy only, never from port names.
function classOf(circuit, top, end, input) {
  const inst = top.instances.find((n) => n.id === end.instance_id)
  const child = inst?.module_ref && circuit.modules.find((m) => m.id === inst.module_ref)
  if (!child || child.black_box) return null
  const inner = child.nets.find((n) =>
    input
      ? n.source.instance_id === null && n.source.port_id === end.port_id
      : n.sinks.some((s) => s.instance_id === null && s.port_id === end.port_id),
  )
  const id = inner && (input ? inner.sinks.find((s) => s.instance_id !== null)?.instance_id : inner.source.instance_id)
  if (!id) return null
  const n = child.instances.find((x) => x.id === id)
  return { id, label: n?.label ?? id, via: child.id + '/' + id }
}

const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, '_')

// Group visible nets by (source instance, destination instance[, class]).
// A net is bundled only if all its sinks enter one destination instance;
// groups of one net stay individual.
export function inferBundles(circuit, top, mode) {
  const groups = new Map()
  for (const n of top.nets.filter(visible)) {
    const dst = [...new Set(n.sinks.map((s) => s.instance_id))]
    if (dst.length !== 1 || dst[0] === n.source.instance_id) continue
    let cls = null
    if (mode === 'functional')
      cls = classOf(circuit, top, n.sinks[0], true) ?? classOf(circuit, top, n.source, false)
    const k = [n.source.instance_id, dst[0], cls?.id ?? ''].join('\u0000')
    if (!groups.has(k)) groups.set(k, { source: n.source.instance_id, destination: dst[0], cls, nets: [] })
    groups.get(k).nets.push(n)
  }
  const label = (id) => top.instances.find((n) => n.id === id)?.label ?? id
  const domain = (id) => top.instances.find((n) => n.id === id)?.clock_domain
  return [...groups.values()]
    .filter((g) => g.nets.length >= 2)
    .map((g) => {
      const suffix = g.cls ? '_' + safe(g.cls.id) : ''
      const d = [domain(g.source), domain(g.destination)]
      return {
        id: 'ifb_' + safe(g.source) + '_' + safe(g.destination) + suffix,
        name: g.cls ? g.cls.label : 'IF',
        source: g.source,
        destination: g.destination,
        source_port: 'if_' + safe(g.destination) + suffix,
        destination_port: 'if_' + safe(g.source) + suffix,
        members: g.nets.map((n) => {
          // Per-signal class from the hierarchy, recorded in every mode.
          const c = classOf(circuit, top, n.sinks[0], true) ?? classOf(circuit, top, n.source, false)
          return {
            net_id: n.id,
            name: n.label_name ?? n.id,
            width_bits: n.physical_width_bits,
            direction: 'forward',
            function: c ? c.label : UNKNOWN,
          }
        }),
        function: g.cls ? g.cls.label : UNKNOWN,
        function_source: g.cls ? 'hierarchy:' + g.cls.via : null,
        protocol: TBD,
        clock_domain: d[0] && d[0] === d[1] ? d[0] : UNKNOWN,
        bandwidth: TBD,
        latency: TBD,
        bidirectional: false,
        expanded: false,
        title: label(g.source) + ' → ' + label(g.destination),
      }
    })
}

// IFB-007 (docs/32): an indexed interface bundle. One hub exchanges one
// independent net with every member of a regular array (array.js), all of one
// width and direction. The view draws them as one hollow trunk with a tap per
// member, labelled [i] (the member's index in the array) and once with
// "N × Wb". Display only: the member nets stay separate in the View IR record
// and in the Circuit IR; no net is merged, shortened or re-ended.
export function inferIndexed(top) {
  const arr = arrayOf(top)
  if (!arr) return []
  const nets = top.nets.filter(visible)
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const members = [...arr.members].sort((a, b) => (inst.get(a).generate_index ?? 0) - (inst.get(b).generate_index ?? 0) || arr.members.indexOf(a) - arr.members.indexOf(b))
  const out = []
  for (const hub of [...arr.drivers, ...arr.receivers]) {
    for (const flow of ['forward', 'reverse']) {
      const list = nets.filter((n) =>
        flow === 'forward'
          ? n.source.instance_id === hub && n.sinks.length === 1 && members.includes(n.sinks[0].instance_id)
          : members.includes(n.source.instance_id) && n.sinks.length === 1 && n.sinks[0].instance_id === hub,
      )
      const memberOf = (n) => (flow === 'forward' ? n.sinks[0] : n.source)
      const hubEnd = (n) => (flow === 'forward' ? n.source : n.sinks[0])
      const ids = list.map((n) => memberOf(n).instance_id)
      if (list.length !== members.length || new Set(ids).size !== members.length) continue
      if (new Set(list.map((n) => n.physical_width_bits)).size !== 1) continue
      const ref = inst.get(members[0]).module_ref ?? 'array'
      const id = 'ixb_' + safe(hub) + '_' + safe(ref) + (flow === 'reverse' ? '_in' : '_out')
      const w = list[0].physical_width_bits
      out.push({
        id,
        indexed: true,
        flow,
        name: inst.get(hub).label + (flow === 'forward' ? ' → ' : ' ← ') + ref + '[0:' + (members.length - 1) + ']',
        source: hub,
        destination: members.join(','),
        source_port: 'ix_' + safe(ref) + (flow === 'reverse' ? '_in' : '_out'),
        destination_port: null,
        channels: members.length,
        channel_width_bits: w,
        members: list
          .map((n) => ({
            net_id: n.id,
            name: n.label_name ?? n.id,
            width_bits: n.physical_width_bits,
            direction: 'forward',
            index: members.indexOf(memberOf(n).instance_id),
            member: memberOf(n).instance_id,
            member_port: memberOf(n).port_id,
            hub_port: hubEnd(n).port_id,
            function: UNKNOWN,
          }))
          .sort((a, b) => a.index - b.index),
        function: UNKNOWN,
        function_source: null,
        protocol: TBD,
        clock_domain: UNKNOWN,
        bandwidth: TBD,
        latency: TBD,
        bidirectional: false,
        expanded: false,
        title: inst.get(hub).label + (flow === 'forward' ? ' → ' : ' ← ') + ref,
      })
    }
  }
  return out
}

// VIEW-006: an external port group is an interface instance that the IR
// declares `external_ports: true`, with no hierarchy and data ports all
// pointing one way. It is a set of ports, not a resource: the view draws one
// port symbol per port. Never inferred from names or the type alone (an RX
// interface may be real receive logic).
export function portGroups(top) {
  return top.instances.filter((n) => {
    if (n.type !== 'interface' || n.module_ref || n.external_ports !== true) return false
    const data = n.ports.filter(visible)
    return data.length >= 1 && new Set(data.map((p) => p.direction)).size === 1
  })
}
function splitPorts(top) {
  const groups = portGroups(top)
  if (!groups.length) return { top, instance_map: {}, omitted: [] }
  const map = {} // view instance -> { instance, port }
  const omitted = []
  const ids = new Set(groups.map((g) => g.id))
  const instances = top.instances.flatMap((n) => {
    if (!ids.has(n.id)) return [n]
    return n.ports.filter(visible).map((p) => {
      const id = n.id + '__' + p.id
      map[id] = { instance: n.id, port: p.id }
      return { id, type: 'port', label: n.ports.filter(visible).length > 1 ? n.label + ' ' + p.id : n.label, direction: p.direction, port_group: n.id, ports: [p] }
    })
  })
  const viewId = (e) => (ids.has(e.instance_id) ? n2(e) : e)
  const n2 = (e) => ({ ...e, instance_id: e.instance_id + '__' + e.port_id })
  const nets = []
  for (const n of top.nets) {
    const ends = [n.source, ...n.sinks]
    if (!visible(n) && ends.some((e) => ids.has(e.instance_id))) {
      // Hidden control net of a split group (e.g. a SEL select): kept as in
      // the Circuit IR so control semantics stay checkable; never drawn.
      omitted.push(n.id)
      nets.push(n)
      continue
    }
    nets.push({ ...n, source: viewId(n.source), sinks: n.sinks.map(viewId) })
  }
  // No dashed frame: a group heading offsets the first port from its path
  // (placer limitation). Each port label carries the group name instead.
  return { top: { ...top, instances, nets }, instance_map: map, omitted }
}

// Build the View IR from the projected top module (model.project).
export function planView(circuit, top0, spec = { mode: 'detail', expand: [] }) {
  // Resolve original endpoint IDs before any display-only port splitting.
  if (spec.endpoints) {
    const boundary = new Set(top0.instances.filter(i => i.type === 'boundary').map(i => i.id))

    top0 = { ...top0, nets: top0.nets.map(n => {
      if (!visible(n) || n.sinks.length !== 1 || n.kind === 'bundle') return n
      const [sink] = n.sinks
      const externalIn = boundary.has(n.source.instance_id)
      if (externalIn === boundary.has(sink.instance_id)) return n
      return { ...n, label_name: key(externalIn ? sink : n.source) }
    }) }
  }
  const split = splitPorts(top0)
  // color=mono: the renderer draws every wire in ink (families.js).
  const style = spec.color ? { render: { color: spec.color } } : {}
  if (spec.mode === 'detail' && !Object.keys(split.instance_map).length) return spec.color ? { ...top0, ...style } : top0
  const top = split.top
  const bundles = spec.mode === 'detail' ? [] : spec.mode === 'indexed' ? inferIndexed(top) : inferBundles(circuit, top, spec.mode)
  for (const id of spec.expand) check(bundles.some((b) => b.id === id), 'unknown bundle ' + id)
  for (const b of bundles) b.expanded = spec.expand.includes(b.id)
  const collapsed = bundles.filter((b) => !b.expanded)
  const members = new Map(collapsed.flatMap((b) => b.members.map((m) => [m.net_id, b])))
  const nets = new Map(top.nets.map((n) => [n.id, n]))
  const portMap = {}
  const drop = new Map() // instance -> Set(port ids replaced by a bundle port)
  for (const b of collapsed.filter((b) => b.indexed))
    for (const m of b.members) {
      // Hub side: the bundle port. Member side: the member's own port.
      portMap[b.source + '.' + m.hub_port] = b.source + '.' + b.source_port
      portMap[m.member + '.' + m.member_port] = m.member + '.' + m.member_port
      if (!drop.has(b.source)) drop.set(b.source, new Set())
      drop.get(b.source).add(m.hub_port)
    }
  for (const b of collapsed.filter((b) => !b.indexed))
    for (const m of b.members) {
      const n = nets.get(m.net_id)
      for (const [e, port] of [[n.source, b.source_port], ...n.sinks.map((s) => [s, b.destination_port])]) {
        portMap[key(e)] = e.instance_id + '.' + port
        if (!drop.has(e.instance_id)) drop.set(e.instance_id, new Set())
        drop.get(e.instance_id).add(e.port_id)
      }
    }
  const instances = top.instances.map((n) => {
    const out = collapsed.filter((b) => b.source === n.id)
    const inn = collapsed.filter((b) => !b.indexed && b.destination === n.id)
    if (!out.length && !inn.length) return n
    const gone = drop.get(n.id) ?? new Set()
    return {
      ...n,
      ports: [
        ...n.ports.filter((p) => !gone.has(p.id)),
        ...inn.map((b) => ({ id: b.destination_port, direction: 'in', kind: 'bundle', width_bits: 0, bundle: b.id })),
        ...out.map((b) => ({ id: b.source_port, direction: b.flow === 'reverse' ? 'in' : 'out', kind: 'bundle', width_bits: 0, bundle: b.id, ...(b.indexed ? { channels: b.channels } : {}) })),
      ],
    }
  })
  const viewNets = [
    ...top.nets.filter((n) => !members.has(n.id)),
    ...collapsed.map((b) => ({
      id: b.id,
      kind: 'bundle',
      physical_width_bits: 0,
      payload_width_bits: 0,
      label_name: b.name,
      members: b.members.map((m) => m.net_id),
      // Placement weight only: a bundle attracts like its strongest member.
      weight_bits: Math.max(...b.members.map((m) => m.width_bits)),
      source: { instance_id: b.source, port_id: b.source_port },
      sinks: b.indexed ? b.members.map((m) => ({ instance_id: m.member, port_id: m.member_port })) : [{ instance_id: b.destination, port_id: b.destination_port }],
      ...(b.indexed ? { indexed: true, flow: b.flow, channel_width_bits: b.channel_width_bits } : {}),
    })),
  ]
  for (const n of top.nets.filter((n) => visible(n) && !members.has(n.id)))
    for (const e of [n.source, ...n.sinks]) portMap[key(e)] = key(e)
  return {
    ...top,
    ...style,
    instances,
    nets: viewNets,
    view_ir: {
      schema_version: '0.1',
      mode: spec.mode,
      expand: spec.expand,
      circuit_module: top.id,
      bundles,
      net_map: Object.fromEntries([
        ...collapsed.map((b) => [b.id, b.members.map((m) => m.net_id)]),
        ...top.nets.filter((n) => visible(n) && !members.has(n.id)).map((n) => [n.id, [n.id]]),
      ]),
      port_map: Object.fromEntries(
        Object.entries(portMap).map(([k, v]) => {
          // Port-map keys are Circuit IR ports: undo the port-group split.
          const [inst, ...rest] = k.split('.')
          const m = split.instance_map[inst]
          return [m ? m.instance + '.' + rest.join('.') : k, v]
        }),
      ),
      instance_map: split.instance_map,
      omitted_hidden_nets: split.omitted,
    },
  }
}

const REQUIRED = ['id', 'name', 'source', 'destination', 'members', 'function', 'protocol', 'clock_domain', 'bandwidth', 'latency', 'expanded']

// IFB-001..IFB-005: the View IR against the Circuit IR (projected top).
export function viewCheck(top, view0) {
  const v = []
  const add = (rule, id, message) => v.push({ rule, id, message })
  const ir = view0.view_ir
  if (!ir) return { legal: true, violations: [] }
  // Compare in Circuit IR terms: a split port symbol stands for its group.
  const im = ir.instance_map ?? {}
  const back = (e) => (im[e.instance_id] ? { ...e, instance_id: im[e.instance_id].instance } : e)
  const view = {
    ...view0,
    instances: view0.instances,
    nets: view0.nets.map((n) => ({ ...n, source: back(n.source), sinks: n.sinks.map(back) })),
  }
  const nets = new Map(top.nets.map((n) => [n.id, n]))
  const viewNets = new Map(view.nets.map((n) => [n.id, n]))
  const bundles = new Map(ir.bundles.map((b) => [b.id, b]))
  // IFB-001 attributes
  for (const b of ir.bundles) {
    for (const f of REQUIRED) if (b[f] === undefined || b[f] === null || b[f] === '') add('IFB-001', b.id, '属性 ' + f + ' がない（不明なら TBD/Unknown）')
    for (const m of b.members) for (const f of ['net_id', 'name', 'width_bits', 'direction']) if (m[f] === undefined) add('IFB-001', b.id, 'Member ' + (m.net_id ?? '?') + ' の ' + f + ' がない')
  }
  // IFB-002 every visible net drawn once: individually or in one bundle
  const seen = new Map()
  const note = (id, where) => seen.set(id, [...(seen.get(id) ?? []), where])
  for (const n of view.nets.filter((n) => visible(n) || n.kind === 'bundle')) {
    if (n.kind === 'bundle') {
      const b = bundles.get(n.id)
      if (!b) add('IFB-002', n.id, 'Bundle 定義のない集約配線')
      for (const id of n.members ?? []) note(id, n.id)
      if (b && JSON.stringify([...(n.members ?? [])].sort()) !== JSON.stringify(b.members.map((m) => m.net_id).sort()))
        add('IFB-002', n.id, '集約配線の Member が Bundle 定義と一致しない')
    } else if (!nets.has(n.id)) add('IFB-002', n.id, 'Circuit IR にない Net')
    else note(n.id, n.id)
  }
  for (const n of top.nets.filter(visible)) {
    const w = seen.get(n.id) ?? []
    if (!w.length) add('IFB-002', n.id, 'Net が個別にも Bundle にも描かれていない（欠落）')
    if (w.length > 1) add('IFB-002', n.id, 'Net が複数回登録されている: ' + w.join(', '))
  }
  for (const b of ir.bundles) {
    const ids = b.members.map((m) => m.net_id)
    if (new Set(ids).size !== ids.length) add('IFB-002', b.id, 'Member Net の重複登録')
  }
  // IFB-003 / IFB-004 endpoints and direction
  for (const b of ir.bundles) {
    for (const m of b.members) {
      const n = nets.get(m.net_id)
      if (!n) {
        add('IFB-003', b.id, 'Member ' + m.net_id + ' が Circuit IR にない')
        continue
      }
      if (b.indexed) {
        // IFB-007: each channel joins the hub and exactly its own member.
        const hubEnd = b.flow === 'forward' ? n.source : n.sinks[0]
        const memEnd = b.flow === 'forward' ? n.sinks[0] : n.source
        if (n.sinks.length !== 1 || hubEnd.instance_id !== b.source || hubEnd.port_id !== m.hub_port || memEnd.instance_id !== m.member || memEnd.port_id !== m.member_port)
          add('IFB-007', b.id, 'Channel ' + m.net_id + ' の端点が記録と一致しない（誤結合）')
        if (m.width_bits !== n.physical_width_bits) add('IFB-003', b.id, 'Member ' + m.net_id + ' の幅の記録が IR と一致しない')
        continue
      }
      const fwd = n.source.instance_id === b.source && n.sinks.every((s) => s.instance_id === b.destination)
      const rev = n.source.instance_id === b.destination && n.sinks.every((s) => s.instance_id === b.source)
      if (!fwd && !rev) add('IFB-003', b.id, 'Member ' + m.net_id + ' の端点が Bundle の端点と異なる（誤結合）')
      if (rev && !b.bidirectional) add('IFB-004', b.id, 'Member ' + m.net_id + ' が逆方向（双方向 Interface として宣言されていない）')
      if ((fwd && m.direction !== 'forward') || (rev && m.direction !== 'reverse')) add('IFB-004', b.id, 'Member ' + m.net_id + ' の方向の記録が IR と一致しない')
      if (m.width_bits !== undefined && m.width_bits !== n.physical_width_bits) add('IFB-003', b.id, 'Member ' + m.net_id + ' の幅の記録が IR と一致しない')
    }
    const vn = viewNets.get(b.id)
    if (b.indexed) {
      if (!b.expanded && vn && (vn.source.instance_id !== b.source || JSON.stringify(vn.sinks.map((s) => s.instance_id + '.' + s.port_id)) !== JSON.stringify(b.members.map((m) => m.member + '.' + m.member_port))))
        add('IFB-007', b.id, '集約配線の Tap が Channel の Member と一致しない')
      if (new Set(b.members.map((m) => m.index)).size !== b.members.length) add('IFB-007', b.id, 'Channel 番号の重複')
      continue
    }
    if (!b.expanded && vn && (vn.source.instance_id !== b.source || vn.sinks.some((s) => s.instance_id !== b.destination)))
      add('IFB-003', b.id, '集約配線の端点が Bundle の端点と異なる')
    if (b.expanded && vn) add('IFB-005', b.id, '展開済みの Bundle が集約配線として残っている')
  }
  // IFB-005 expansion round trip and port map
  const pairs = (list) => list.flatMap((n) => n.sinks.map((s) => key(n.source) + '>' + key(s))).sort()
  const want = pairs(top.nets.filter(visible))
  const got = pairs(
    view.nets
      .filter((n) => visible(n) || n.kind === 'bundle')
      .flatMap((n) => (n.kind === 'bundle' ? (n.members ?? []).map((id) => nets.get(id)).filter(Boolean) : [n])),
  )
  if (JSON.stringify(want) !== JSON.stringify(got)) {
    const a = new Set(want),
      b = new Set(got)
    for (const p of want) if (!b.has(p)) add('IFB-005', p, '展開すると Circuit IR の接続が欠ける')
    for (const p of got) if (!a.has(p)) add('IFB-005', p, '展開すると Circuit IR にない接続が現れる')
  }
  for (const n of view.nets.filter((n) => visible(n) && n.kind !== 'bundle')) {
    const c = nets.get(n.id)
    if (c && pairs([c]).join() !== pairs([n]).join()) add('IFB-005', n.id, '個別 Net の端点が Circuit IR と異なる')
  }
  const viewPorts = new Set(view.instances.flatMap((n) => n.ports.map((p) => n.id + '.' + p.id)))
  const ownerOf = (to) => {
    const inst = to.split('.')[0]
    return im[inst]?.instance ?? inst
  }
  for (const n of top.nets.filter(visible))
    for (const e of [n.source, ...n.sinks]) {
      const to = ir.port_map[key(e)]
      if (!to) add('IFB-005', key(e), 'Circuit IR の Port が View Port に対応付けられていない')
      else if (!viewPorts.has(to) || ownerOf(to) !== e.instance_id) add('IFB-005', key(e), '対応先の View Port ' + to + ' が同じ Instance にない')
    }
  return { legal: v.length === 0, violations: v }
}

// IFB-006 on the drawing: bundle routes use the capped hollow stroke and a
// net-count label, never a width.
export function bundleDrawingCheck(view, l, svgSource) {
  const v = []
  const bundles = new Set(view.nets.filter((n) => n.kind === 'bundle').map((n) => n.id))
  for (const r of l.routes.filter((r) => bundles.has(r.net_id))) {
    if (!view.nets.find((n) => n.id === r.net_id).indexed && r.stroke !== BUNDLE_STROKE) v.push({ rule: 'IFB-006', id: r.net_id, message: 'Bundle の線幅が ' + r.stroke + '（上限 ' + BUNDLE_STROKE + '）' })
    const g = svgSource.match(new RegExp('<g id="net-' + r.net_id + (r.sink ? '\.' + r.sink.instance_id + '\.' + r.sink.port_id : '') + '"[^>]*>(.*?)</g>'))
    const indexed = view.nets.find((n) => n.id === r.net_id).indexed
    // IFB-007: single line (no hollow core), the bundle mark on the trunk and
    // an open tap mark (never a junction dot) on every tap.
    if (indexed && g && /data-inner="1"/.test(g[1])) v.push({ rule: 'IFB-007', id: r.net_id, message: 'Indexed Bundle が二重線で描かれている（単線とする）' })
    if (indexed && !r.junction && !svgSource.includes('data-bundle-mark="' + r.net_id + '"')) v.push({ rule: 'IFB-007', id: r.net_id, message: '幹線に Bundle 記号がない' })
    if (indexed && r.junction && !svgSource.includes('data-tap="' + r.net_id + '" d="M' + r.junction[0] + ' ' + (r.junction[1] - 4) + 'L')) v.push({ rule: 'IFB-007', id: r.net_id, message: 'Tap に分岐記号がない ' + r.junction.join(',') })
    if (!indexed && (!g || !/data-inner="1"/.test(g[1]))) v.push({ rule: 'IFB-006', id: r.net_id, message: 'Bundle が中抜きの二重線で描かれていない' })
    const t = g?.[1].match(/<text[^>]*>([^<]*)<\/text>/)?.[1] ?? ''
    const net = view.nets.find((n) => n.id === r.net_id)
    if (net.indexed) {
      // IFB-007: every tap names its channel; the trunk names N × width once.
      const texts = [...(g?.[1] ?? '').matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1])
      const i = net.sinks.findIndex((s) => s.instance_id === r.sink?.instance_id && s.port_id === r.sink?.port_id)
      if (!texts.includes('[' + i + ']')) v.push({ rule: 'IFB-007', id: r.net_id, message: 'Tap ' + (r.sink?.instance_id ?? '?') + ' に Channel 番号 [' + i + '] がない' })
      if (r.bundle_label && !texts.includes(net.sinks.length + ' × ' + net.channel_width_bits + 'b'))
        v.push({ rule: 'IFB-007', id: r.net_id, message: '幹線に Channel 数と幅（N × Wb）がない' })
      continue
    }
    if (!/\d+ nets$/.test(t)) v.push({ rule: 'IFB-006', id: r.net_id, message: 'Bundle のラベルが Net 数を示していない: ' + t })
  }
  for (const r of l.routes.filter((r) => !bundles.has(r.net_id))) {
    const g = svgSource.match(new RegExp('<g id="net-' + r.net_id + '[."][^>]*>(.*?)</g>'))
    if (g && /data-inner="1"/.test(g[1])) v.push({ rule: 'IFB-006', id: r.net_id, message: '通常の Net が Bundle の線種で描かれている' })
  }
  return v
}

// VIEW-004: boxes whose size is set by port pitch rather than by their text.
export function portDrivenShapes(top, l, textSize, limit = 4) {
  const out = []
  for (const n of top.instances) {
    if (n.gate || n.type === 'boundary' || n.physical_macro) continue
    const r = l.node_rects[n.id]
    if (!r) continue
    const t = textSize(n)
    const grown = r.h > t.h + 0.5 || r.w > t.w + 0.5
    const ratio = Math.max(r.w / r.h, r.h / r.w)
    if (grown && ratio > limit) out.push({ id: n.id, ratio: Math.round(ratio * 10) / 10, w: r.w, h: r.h, ports: n.ports.length })
  }
  return out
}
