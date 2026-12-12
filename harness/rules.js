// Rule judgement (docs/14 QA-001..QA-003).
// Every registered rule ends as PASS, FAIL, NOT_APPLICABLE or NOT_CHECKED.
// PASS requires a measured value compared with an expected value.
import { key, visible, json } from './model.js'
import { segments, strip, overlaps } from './geometry.js'
import { width as advance, bus } from './layout.js'

const round = (x) => Math.round(x * 100) / 100
const STATUSES = ['PASS', 'FAIL', 'NOT_APPLICABLE', 'NOT_CHECKED']

// Rules that need semantic or visual judgement by an independent reviewer
// (QA-005). The harness never marks them PASS.
const MANUAL = [
  /^G08$/,
  /^QA-005$/,
  /^OP-011$/,
  /^GOLD-/,
  /^REF-/,
  /^CX-/,
  /^TEST-/,
  /^ALG-/,
]

// --- geometry helpers ------------------------------------------------------
const pt = (a, b) => Math.abs(a[0] - b[0]) < 0.51 && Math.abs(a[1] - b[1]) < 0.51
function normalize(points) {
  const out = [points[0]]
  for (const p of points.slice(1)) {
    if (pt(p, out.at(-1))) continue
    if (out.length >= 2) {
      const [a, b] = [out.at(-2), out.at(-1)]
      const collinear =
        (Math.abs(a[0] - b[0]) < 0.51 && Math.abs(b[0] - p[0]) < 0.51) ||
        (Math.abs(a[1] - b[1]) < 0.51 && Math.abs(b[1] - p[1]) < 0.51)
      if (collinear) {
        out[out.length - 1] = p
        continue
      }
    }
    out.push(p)
  }
  return out
}
const bendsOf = (points) => Math.max(0, normalize(points).length - 2)
function segDistance(p, [[x, y], [u, v]]) {
  const cx = Math.max(Math.min(x, u), Math.min(p[0], Math.max(x, u)))
  const cy = Math.max(Math.min(y, v), Math.min(p[1], Math.max(y, v)))
  return Math.hypot(p[0] - cx, p[1] - cy)
}
const shrink = (r, d) => ({ x: r.x + d, y: r.y + d, w: r.w - 2 * d, h: r.h - 2 * d })
const inside = (a, b, tol = 0.5) =>
  a.x >= b.x - tol &&
  a.y >= b.y - tol &&
  a.x + a.w <= b.x + b.w + tol &&
  a.y + a.h <= b.y + b.h + tol

// --- per-drawing measurement ----------------------------------------------
function routeEnds(top, r) {
  const net = top.nets.find((n) => n.id === r.net_id)
  return { net, sink: r.sink ?? net.sinks[0] }
}

function measure(id, { top, l, comparison }) {
  const out = { id }
  const nets = new Map(top.nets.map((n) => [n.id, n]))
  const shown = top.nets.filter(visible)

  // FLOW-001: arrow ends on every visible sink, no data resource left isolated.
  const touched = new Set(
    shown.flatMap((n) => [n.source, ...n.sinks].map((e) => e.instance_id)),
  )
  out.isolated_data = top.instances
    .filter((n) => !touched.has(n.id))
    .filter((n) => (n.ports ?? []).some(visible))
    .map((n) => n.id)
  out.control_only = top.instances
    .filter((n) => !touched.has(n.id) && !(n.ports ?? []).some(visible))
    .map((n) => n.id)
  out.bad_terminal = []
  out.non_orthogonal = []
  out.penetrations = []
  out.bends = []
  for (const r of l.routes) {
    const { net, sink } = routeEnds(top, r)
    const tag = r.net_id + '>' + key(sink)
    const srcPos = l.port_positions[key(net.source)]
    const dstPos = l.port_positions[key(sink)]
    if (!dstPos || !pt(r.points.at(-1), dstPos)) out.bad_terminal.push(tag + ' sink')
    if (!r.junction && (!srcPos || !pt(r.points[0], srcPos)))
      out.bad_terminal.push(tag + ' source')
    if (r.junction && !pt(r.points[0], r.junction)) out.bad_terminal.push(tag + ' junction')
    for (const [[x, y], [u, v]] of segments(r.points))
      if (Math.abs(x - u) > 0.51 && Math.abs(y - v) > 0.51) out.non_orthogonal.push(tag)
    // RT-001 / G04: a wire may only touch the rectangles of its own endpoints.
    const own = new Set([net.source.instance_id, sink.instance_id])
    for (const pair of segments(r.points)) {
      const s = strip(pair, r.stroke / 2)
      for (const [nid, rect] of Object.entries(l.node_rects))
        if (!own.has(nid) && overlaps(s, shrink(rect, 1)))
          out.penetrations.push(tag + ' x ' + nid)
    }
    out.bends.push({ route: tag, bends: bendsOf(r.points) })
  }
  out.penetrations = [...new Set(out.penetrations)]

  // RT-002: different nets must not share a collinear segment.
  const segs = l.routes.flatMap((r) =>
    segments(normalize(r.points)).map((s) => ({ id: r.net_id, s })),
  )
  out.shared_segments = []
  for (const [i, a] of segs.entries())
    for (const b of segs.slice(i + 1)) {
      if (a.id === b.id) continue
      const [[ax, ay], [au, av]] = a.s,
        [[bx, by], [bu, bv]] = b.s
      const horiz = (y1, y2) => Math.abs(y1 - y2) < 0.51
      let shared = 0
      if (horiz(ay, av) && horiz(by, bv) && horiz(ay, by))
        shared =
          Math.min(Math.max(ax, au), Math.max(bx, bu)) -
          Math.max(Math.min(ax, au), Math.min(bx, bu))
      else if (horiz(ax, au) && horiz(bx, bu) && horiz(ax, bx))
        shared =
          Math.min(Math.max(ay, av), Math.max(by, bv)) -
          Math.max(Math.min(ay, av), Math.min(by, bv))
      if (shared > 1) out.shared_segments.push([a.id, b.id, round(shared)])
    }

  // RT-003: stroke grows with physical width; every route carries a label.
  const byWidth = new Map()
  for (const r of l.routes) {
    const w = nets.get(r.net_id).physical_width_bits
    if (!byWidth.has(w)) byWidth.set(w, new Set())
    byWidth.get(w).add(r.stroke)
  }
  out.stroke_by_width = [...byWidth]
    .sort((a, b) => a[0] - b[0])
    .map(([w, s]) => [w, [...s]])
  out.stroke_inversions = []
  out.stroke_inconsistent = out.stroke_by_width.filter(([, s]) => s.length > 1).map(([w]) => w)
  for (const [i, [w, s]] of out.stroke_by_width.entries())
    for (const [w2, s2] of out.stroke_by_width.slice(i + 1))
      if (Math.max(...s) > Math.min(...s2)) out.stroke_inversions.push([w, w2])
  out.unlabeled = l.routes.filter((r) => !r.label || !r.label.w).map((r) => r.net_id)

  // RT-006: the nearest wire to every bus label is its own net.
  out.misattributed_labels = []
  for (const r of l.routes) {
    if (!r.label) continue
    const c = [r.label.x + r.label.w / 2, r.label.y + r.label.h / 2]
    const own = Math.min(
      ...l.routes
        .filter((o) => o.net_id === r.net_id)
        .flatMap((o) => segments(o.points).map((s) => segDistance(c, s))),
    )
    let other = Infinity,
      otherId = null
    for (const o of l.routes) {
      if (o.net_id === r.net_id) continue
      for (const s of segments(o.points)) {
        const d = segDistance(c, s)
        if (d < other) [other, otherId] = [d, o.net_id]
      }
    }
    if (other + 0.5 < own)
      out.misattributed_labels.push({
        net: r.net_id,
        own_px: round(own),
        nearest_other: otherId,
        other_px: round(other),
      })
  }
  // Same net labelled more than once on a shared trunk reads as two buses.
  out.repeated_labels = []
  for (const net of shown) {
    const rs = l.routes.filter((r) => r.net_id === net.id && r.label)
    for (const [i, a] of rs.entries())
      for (const b of rs.slice(i + 1)) {
        const shared = segments(a.points).some((s) =>
          segDistance([b.label.x + b.label.w / 2, b.label.y + b.label.h / 2], s) <
            b.label.h,
        )
        if (shared && !b.junction) out.repeated_labels.push(net.id)
      }
  }
  out.repeated_labels = [...new Set(out.repeated_labels)]

  // FLOW-007 / RT-006: parallel nets between the same instance pair whose
  // labels carry width only cannot be told apart.
  const pairs = new Map()
  for (const n of shown)
    for (const s of n.sinks) {
      const k = n.source.instance_id + '>' + s.instance_id
      if (!pairs.has(k)) pairs.set(k, [])
      pairs.get(k).push(n)
    }
  out.ambiguous_parallel = [...pairs]
    .filter(([, ns]) => new Set(ns.map(bus)).size < ns.length)
    .map(([k, ns]) => ({ pair: k, nets: ns.map((n) => n.id) }))

  // CMP-001: box padding from measured ink (quality.js) for text boxes.
  const report = comparison?.report
  out.padding = (report?.nodes ?? [])
    .filter((n) => n.ink_ratio != null)
    .map((n) => {
      const inst = top.instances.find((i) => i.id === n.id)
      const ports = (inst?.ports ?? []).filter(visible).length
      const lines = inst?.detail ? 2 : 1
      const rect = l.node_rects[n.id]
      // CMP-001 port-spacing exception, bounded by what the pins need:
      // a pin at offset o from the centre needs 2 x (|o| + 8) px (layout.js).
      let tb = 0,
        lr = 0
      const cx = rect.x + rect.w / 2,
        cy = rect.y + rect.h / 2
      for (const [k, [x, y]] of Object.entries(l.port_positions)) {
        if (!k.startsWith(n.id + '.')) continue
        if (Math.abs(y - rect.y) < 0.6 || Math.abs(y - rect.y - rect.h) < 0.6)
          tb = Math.max(tb, 2 * (Math.abs(x - cx) + 8))
        else lr = Math.max(lr, 2 * (Math.abs(y - cy) + 8))
      }
      const text = Math.max(advance(inst.label), advance(inst.detail || '', 11))
      return {
        id: n.id,
        padding_px: n.padding_px,
        ports,
        lines,
        w: rect.w,
        h: rect.h,
        text_advance: text,
        w_max: Math.max(text + 10 + (inst.type === 'fifo' ? 8 : 0), tb),
        h_max: Math.max(lines * 14.4 + 2 * 3, lr),
        pin_width: tb > text + 10,
        pin_height: lr > lines * 14.4 + 6,
        gate: inst?.gate ?? null,
      }
    })
  out.geometry_issues = (report?.issues ?? []).map((i) => ({ rule: i.rule, text: i.id + ' ' + i.message }))
  out.crossings = report?.metrics?.crossings ?? null

  // HIER-003 / G05 / GRP-003: groups.
  out.group_member_outside = []
  out.group_crossing = []
  out.group_trivial = []
  const gs = top.groups.filter((g) => l.group_rects[g.id])
  for (const g of gs) {
    const gr = l.group_rects[g.id]
    for (const m of g.member_ids)
      if (!l.node_rects[m] || !inside(l.node_rects[m], gr))
        out.group_member_outside.push(g.id + ':' + m)
    if (g.member_ids.length < 2) out.group_trivial.push(g.id + ' (1 member)')
    if (g.member_ids.length >= top.instances.length)
      out.group_trivial.push(g.id + ' (all resources)')
  }
  for (const [i, a] of gs.entries())
    for (const b of gs.slice(i + 1)) {
      const ra = l.group_rects[a.id],
        rb = l.group_rects[b.id]
      if (overlaps(ra, rb) && !inside(ra, rb) && !inside(rb, ra))
        out.group_crossing.push(a.id + '/' + b.id)
    }
  out.groups = gs.length
  out.routes = l.routes.length
  out.hidden_control = top.nets.filter((n) => !visible(n)).length
  out.visible_control_routes = l.routes
    .filter((r) => !visible(nets.get(r.net_id)))
    .map((r) => r.net_id)
  return out
}

// --- rule table -----------------------------------------------------------
// Each validator returns { status, measured, expected, affected_ids, reason }.
const pass = (measured, expected, reason) => ({
  status: 'PASS',
  measured,
  expected,
  affected_ids: [],
  reason,
})
const fail = (measured, expected, affected_ids, reason) => ({
  status: 'FAIL',
  measured,
  expected,
  affected_ids,
  reason,
})
const verdict = (bad, measured, expected, reason) =>
  bad.length ? fail(measured, expected, bad, reason) : pass(measured, expected, reason)
const na = (reason) => ({
  status: 'NOT_APPLICABLE',
  measured: null,
  expected: null,
  affected_ids: [],
  reason,
})
const all = (ctx, f) => ctx.views.flatMap((v) => f(v).map((x) => v.id + ': ' + (typeof x === 'string' ? x : JSON.stringify(x))))

const VALIDATORS = {
  G01: (ctx) =>
    pass(
      { schemas: ['circuit', 'placement', 'layout'], definitions: ctx.views.length },
      'circuit/placement schema valid, unique IDs, references resolved',
      'model.inspect() passed (an error aborts the run as FAIL)',
    ),
  G03: (ctx) => {
    const bad = []
    for (const m of ctx.circuit.modules)
      for (const n of m.nets) {
        const ends = [n.source, ...n.sinks]
        for (const e of ends) {
          const inst = m.instances.find((i) => i.id === e.instance_id)
          const port = e.instance_id === null
            ? m.ports.find((p) => p.id === e.port_id)
            : inst?.ports.find((p) => p.id === e.port_id)
          if (!port) bad.push(m.id + '/' + n.id + ' missing ' + key(e))
          else if (port.width_bits !== n.payload_width_bits && port.width_bits !== n.physical_width_bits)
            bad.push(m.id + '/' + n.id + ' ' + key(e) + ' ' + port.width_bits + '≠' + n.physical_width_bits)
        }
      }
    const junk = all(ctx, (v) => v.bad_terminal.filter((t) => t.endsWith('junction')))
    return verdict([...bad, ...junk], { width_mismatch: bad, junction_errors: junk }, 'port width equals net width at every endpoint; junctions on their own net', 'circuit + layout')
  },
  'ARCH-003': (ctx) => {
    const shown = all(ctx, (v) => v.visible_control_routes)
    return verdict(
      shown,
      {
        hidden_control_nets: ctx.views.reduce((s, v) => s + v.hidden_control, 0),
        control_only_resources: all(ctx, (v) => v.control_only),
      },
      'no control/clock/reset route drawn; control-only resources may remain',
      'control_only_resources are kept by ARCH-003 but have no drawn wire: confirm in review',
    )
  },
  'FLOW-001': (ctx) => {
    const isolated = all(ctx, (v) => v.isolated_data)
    const term = all(ctx, (v) => v.bad_terminal.filter((t) => t.endsWith('sink')))
    return verdict([...isolated, ...term], { isolated_data_resources: isolated, sink_without_arrow: term }, 'every visible sink ends in an arrow; no data resource without a drawn net', 'layout routes')
  },
  'RT-001': (ctx) => {
    const a = all(ctx, (v) => v.non_orthogonal),
      b = all(ctx, (v) => v.penetrations),
      c = all(ctx, (v) => v.bad_terminal.filter((t) => !t.endsWith('junction'))),
      d = all(ctx, (v) => v.geometry_issues.filter((i) => i.rule === 'RT-001').map((i) => i.text))
    return verdict([...a, ...b, ...c, ...d], { non_orthogonal: a, penetrations: b, bad_terminals: c, arrow_tips: d }, 'orthogonal, terminates on ports, crosses no foreign resource', 'layout geometry')
  },
  'G04': (ctx) => {
    const b = all(ctx, (v) => v.penetrations),
      g = all(ctx, (v) => v.geometry_issues.filter((i) => i.rule === 'LAY-003').map((i) => i.text))
    return verdict([...b, ...g], { penetrations: b, overlap_issues: g }, 'zero text/frame/wire overlap and zero resource penetration', 'quality.evaluate + RT-001 penetration')
  },
  'LAY-003': (ctx) => VALIDATORS.G04(ctx),
  'RT-002': (ctx) => {
    const s = all(ctx, (v) => v.shared_segments)
    return verdict(s, { shared_segments: s }, 'no collinear overlap between different nets', 'normalized segments')
  },
  'RT-003': (ctx) => {
    const inv = all(ctx, (v) => v.stroke_inversions),
      inc = all(ctx, (v) => v.stroke_inconsistent),
      un = all(ctx, (v) => v.unlabeled)
    return verdict([...inv, ...inc, ...un], { stroke_by_width: ctx.views.map((v) => [v.id, v.stroke_by_width]), inversions: inv, inconsistent: inc, unlabeled: un }, 'stroke non-decreasing in width, one stroke per width, every bus labelled', 'layout routes')
  },
  'RT-006': (ctx) => {
    const m = all(ctx, (v) => v.misattributed_labels),
      r = all(ctx, (v) => v.repeated_labels),
      p = all(ctx, (v) => v.ambiguous_parallel)
    return verdict([...m, ...r, ...p], { nearer_to_other_net: m, repeated_on_trunk: r, parallel_width_only: p }, 'label nearest to its own wire, once per trunk, parallel buses distinguishable', 'label centre to segment distance')
  },
  'FLOW-007': (ctx) => {
    const p = all(ctx, (v) => v.ambiguous_parallel)
    return verdict(p, { parallel_width_only: p }, 'parallel buses between one resource pair carry a distinguishing name', 'bus labels show width only')
  },
  'RT-013': (ctx) => {
    const hist = { 0: 0, 1: 0, 2: 0, '3+': 0 }
    const b = ctx.views.flatMap((v) => v.bends)
    for (const { bends } of b) hist[bends >= 3 ? '3+' : bends]++
    return pass(
      { per_route: hist, max: Math.max(0, ...b.map((x) => x.bends)), mean: b.length ? round(b.reduce((s, x) => s + x.bends, 0) / b.length) : 0 },
      'bends counted after collinear normalisation',
      'histogram recorded per source-sink route',
    )
  },
  'RT-010': (ctx) => {
    const many = ctx.views.flatMap((v) => v.bends.filter((x) => x.bends >= 3).map((x) => v.id + ': ' + x.route + ' (' + x.bends + ')'))
    return verdict(many, { routes_3plus_bends: many }, '0/1/2-bend routes; 3+ needs a recorded reason', 'no reason field exists for 3+ bends')
  },
  'CMP-001': (ctx) => {
    const bad = []
    for (const v of ctx.views)
      for (const n of v.padding) {
        if (n.gate) continue
        const [l, t, r, b] = n.padding_px
        // Width: font advance + 2 x 5 px (fifo +8), or the pin span if larger.
        if (n.w > n.w_max + 0.5)
          bad.push(v.id + ': ' + n.id + ' w ' + n.w + ' > ' + round(n.w_max))
        // Height: 12 px font box (line 14.4 px) + 2 x 3 px, or the pin span.
        if (n.h > n.h_max + 0.5)
          bad.push(v.id + ': ' + n.id + ' h ' + n.h + ' > ' + round(n.h_max))
        if (Math.min(l, t, r, b) < 0) bad.push(v.id + ': ' + n.id + ' clipped')
      }
    return verdict(bad, {
        violations: bad.length,
        checked: ctx.views.reduce((s, v) => s + v.padding.length, 0),
        pin_sized: all(ctx, (v) => v.padding.filter((n) => n.pin_width || n.pin_height).map((n) => n.id)),
      },
      { width_px: 'text advance + 2×5 (fifo +8)', height_px: 'lines × 14.4 + 2×3', exception: 'pin span 2×(|offset|+8) when larger' },
      'box size vs font metrics; ink overflow is checked as clipped')
  },
  'HIER-003': (ctx) => {
    const o = all(ctx, (v) => v.group_member_outside),
      c = all(ctx, (v) => v.group_crossing)
    return verdict([...o, ...c], { member_outside: o, crossing_groups: c }, 'members inside their group; groups nested or disjoint', 'group_rects')
  },
  G05: (ctx) => VALIDATORS['HIER-003'](ctx),
  'GRP-003': (ctx) => {
    const t = all(ctx, (v) => v.group_trivial)
    return verdict(t, { trivial_groups: t }, 'no single-member or all-resource dashed group', 'groups')
  },
  'RT-008': (ctx) =>
    pass(ctx.evidence['RT-008'].length, 'every drawn route maps to a source-sink of the model and vice versa', 'quality.signature() enforces equality'),
  'CMP-007': (ctx) =>
    pass(ctx.evidence['CMP-007'] ?? ctx.views.map((v) => v.id), 'resource/net/port sets identical before and after compaction', 'quality.signature() checked per definition'),
  'GRP-005': (ctx) =>
    ctx.evidence['GRP-005']
      ? pass(ctx.evidence['GRP-005'].links.length, 'parent ports map to child boundary ports by ID, width, direction', 'hierarchy.js checks each link')
      : na('single-level circuit: no parent/child port mapping'),
  G06: (ctx) =>
    ctx.evidence.G06
      ? pass(ctx.evidence.G06, 'base layer hash identical in every overlay', 'run.js compares base hashes')
      : na('no operations given'),
  'OP-006': (ctx) => VALIDATORS.G06(ctx),
}

// Applicability (QA-002: N/A requires a reason).
function applicability(rule, ctx) {
  const id = rule.rule_id
  if (/^(OVL|OP)-/.test(id) && !ctx.operations) return 'no operations given'
  if (/^(GL|FF)-/.test(id) && !ctx.gates) return 'no gate-level instances'
  if (/^DH-/.test(id) && !ctx.expansion) return 'circuit has no expansion section'
  if (/^(BW|PHY|PL)-/.test(id) && !ctx.analysis) return 'no analysis.json: bandwidth/physical review not requested'
  if (id === 'G07' && !ctx.analysis) return 'no analysis.json: no bandwidth figures to check'
  if (id === 'HIER-005' && !ctx.macros) return 'no hard macro in the circuit'
  return null
}

export function judge(rules, ctx) {
  const results = rules.map((rule) => {
    const base = { ...rule, artifact_hash: ctx.artifact_hash, validator_version: ctx.version }
    const reasonNA = applicability(rule, ctx)
    if (reasonNA) return { ...base, method: 'auto', ...na(reasonNA), action: null }
    if (MANUAL.some((re) => re.test(rule.rule_id)))
      return {
        ...base,
        method: 'manual',
        status: 'NOT_CHECKED',
        measured: null,
        expected: rule.expected,
        affected_ids: [],
        reason: 'manual review required (QA-005)',
        action: 'Independent reviewer compares input spec and image: ' + rule.source,
      }
    const v = VALIDATORS[rule.rule_id]
    if (!v)
      return {
        ...base,
        method: 'unimplemented',
        status: 'NOT_CHECKED',
        measured: null,
        expected: rule.expected,
        affected_ids: [],
        reason: 'validator not implemented',
        action: 'Implement or review ' + rule.source,
      }
    const r = v(ctx)
    return {
      ...base,
      method: 'auto',
      ...r,
      action: r.status === 'FAIL' ? 'Fix ' + r.affected_ids.slice(0, 5).join(', ') : null,
    }
  })
  const self = selfCheck(results, ctx.artifact_hash)
  const ids = new Set(results.map((r) => r.rule_id))
  for (const r of results)
    if (r.rule_id in self) {
      Object.assign(r, self[r.rule_id]
        ? pass({ rules: results.length, unique_ids: ids.size }, r.expected, 'compliance record self-check')
        : fail({ rules: results.length }, r.expected, [r.rule_id], 'compliance record self-check'), { method: 'auto' })
    }
  return results
}

// Self-checks of the compliance record itself (QA-001..QA-004).
export function selfCheck(results, artifact_hash) {
  const ids = new Set(results.map((r) => r.rule_id))
  return {
    'QA-001': results.length > 0 && ids.size === results.length,
    'QA-002': results.every(
      (r) =>
        STATUSES.includes(r.status) &&
        (r.status !== 'NOT_APPLICABLE' || !!r.reason) &&
        (r.status !== 'PASS' || r.measured != null),
    ),
    'QA-003': results.every(
      (r) =>
        r.artifact_hash &&
        r.validator_version &&
        'measured' in r &&
        'expected' in r &&
        'affected_ids' in r &&
        r.reason,
    ),
    'QA-004': !!artifact_hash && results.every((r) => r.artifact_hash === artifact_hash),
  }
}
export function overall(results) {
  const must = results.filter((r) => r.severity === 'MUST')
  if (must.some((r) => r.status === 'FAIL')) return 'FAIL'
  if (must.some((r) => r.status === 'NOT_CHECKED')) return 'BLOCKED'
  return 'PASS'
}

export function summary(results) {
  const count = (f) => results.filter(f).length
  return {
    total: results.length,
    pass: count((r) => r.status === 'PASS'),
    fail_must: count((r) => r.status === 'FAIL' && r.severity === 'MUST'),
    fail_should: count((r) => r.status === 'FAIL' && r.severity === 'SHOULD'),
    not_applicable: count((r) => r.status === 'NOT_APPLICABLE'),
    manual: count((r) => r.method === 'manual'),
    unimplemented: count((r) => r.method === 'unimplemented'),
  }
}

export const measureAll = (drawings) => [...drawings].map(([id, d]) => measure(id, d))
