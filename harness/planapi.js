// Executor for a Layout Plan (docs/35 sections 1 and 2): validate the plan the
// Designer wrote, convert it to an engine placement, then lay out, route,
// render and check. The Executor adds no placement decisions of its own;
// route search and label search stay in the engine. Generic: the plan is the
// only source of coordinates, and the Circuit IR is only read.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { automatic } from './hierarchy.js'
import { inspect, project, hash, json, key, visible } from './model.js'
import { boxSize, bounds, overlaps, width } from './layout.js'
import { build, writeRun } from './run.js'

const SCHEMA = 'layout-plan/0.1'
const MODULE_KEYS = ['blocks', 'relative', 'groups', 'ports']
const TOP = ['schema', 'circuit_revision', 'module', 'candidate_id', 'parent', 'restart', 'strategy', 'intent', 'risk', 'blocks', 'relative', 'groups', 'ports', 'channels', 'route_order', 'view', 'modules']
const RELS = ['left_of', 'right_of', 'above', 'below', 'aligned_x', 'aligned_y']
const SIDES = ['left', 'right', 'top', 'bottom']
const PITCH = 16
// Fields that would change the circuit (ARP-001); named in the message.
const LOGICAL = ['nets', 'net', 'width', 'widths', 'width_bits', 'physical_width_bits', 'direction', 'members', 'member_ids', 'hierarchy', 'module_ref', 'ports_added', 'instances', 'modules', 'source', 'sinks', 'kind', 'type']

const num = (v) => typeof v === 'number' && Number.isFinite(v)
const obj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// Validates one module's blocks/relative/groups/ports (the same semantics for the
// top module and for entries of plan.modules). Returns { centers, pins } or null.
// ctx (top module only) collects boxes, frames and auto_placed for diagnostics.
function validateModule(plan, module, label, errors, ctx = null) {
  const before = errors.length
  const err = (id, message) => errors.push({ id: label + String(id), message: label ? label.replace(/\.$/, '') + ': ' + message : message })
  const unknownKeys = (o, allowed, id) => {
    for (const k of Object.keys(o))
      if (!allowed.includes(k))
        err(id + '.' + k, LOGICAL.includes(k) ? 'logical field "' + k + '" is not allowed in a Layout Plan (nets, widths, membership and direction belong to the Circuit IR)' : 'unknown field "' + k + '"')
  }
  const top = project(module)
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const groups = new Map(top.groups.map((g) => [g.id, g]))
  const active = new Set(top.nets.filter(visible).flatMap((n) => [n.source, ...n.sinks].map(key)))

  // blocks
  const pos = new Map() // id -> { x, y }
  if (plan.blocks !== undefined && !obj(plan.blocks)) err('blocks', 'blocks must be an object')
  for (const [id, b] of Object.entries(obj(plan.blocks) ? plan.blocks : {})) {
    if (!inst.has(id)) err(id, 'unknown instance id in blocks')
    else if (!obj(b) || !num(b.x) || !num(b.y)) err(id, 'block needs numeric x and y')
    else {
      unknownKeys(b, ['x', 'y'], 'blocks.' + id)
      pos.set(id, { x: b.x, y: b.y })
    }
  }

  // ports -> pins (16 px pitch, centred on the side, in "order")
  const pins = {}
  const sideGroups = new Map()
  if (plan.ports !== undefined && !obj(plan.ports)) err('ports', 'ports must be an object')
  for (const [name, p] of Object.entries(obj(plan.ports) ? plan.ports : {})) {
    const [instId] = [...inst.keys()].filter((i) => name.startsWith(i + '.')).sort((a, b) => b.length - a.length)
    if (!instId || !inst.get(instId).ports.some((q) => instId + '.' + q.id === name)) {
      err(name, 'unknown port')
      continue
    }
    if (!active.has(name)) {
      err(name, 'port has no drawn connection (hidden or unconnected net)')
      continue
    }
    if (!obj(p) || !SIDES.includes(p.side) || !Number.isInteger(p.order)) {
      err(name, 'port needs side (left|right|top|bottom) and integer order')
      continue
    }
    unknownKeys(p, ['side', 'order'], 'ports.' + name)
    const k = instId + '|' + p.side
    sideGroups.set(k, [...(sideGroups.get(k) ?? []), { name, order: p.order }])
  }
  for (const [k, list] of sideGroups) {
    const side = k.split('|')[1]
    list.sort((a, b) => a.order - b.order)
    for (let i = 1; i < list.length; i++)
      if (list[i].order === list[i - 1].order) err(list[i].name, 'order ' + list[i].order + ' is used twice on the same side')
    list.forEach(({ name }, i) => {
      pins[name] = { side, offset: (i - (list.length - 1) / 2) * PITCH }
    })
  }
  const size = (id) => boxSize(inst.get(id), pins)

  // relative constraints: each axis of an instance is resolved from placed ones
  const rel = Array.isArray(plan.relative) ? plan.relative : []
  if (plan.relative !== undefined && !Array.isArray(plan.relative)) err('relative', 'relative must be an array')
  const valid = []
  rel.forEach((r, i) => {
    const id = 'relative[' + i + ']'
    if (!obj(r) || !inst.has(r.a) || !inst.has(r.b) || !RELS.includes(r.rel) || r.a === r.b || (r.gap !== undefined && !(num(r.gap) && r.gap >= 0))) {
      err(id, !obj(r) ? 'not an object' : !inst.has(r.a) ? 'unknown instance ' + r.a : !inst.has(r.b) ? 'unknown instance ' + r.b : r.a === r.b ? 'a and b are the same instance' : !RELS.includes(r.rel) ? 'unknown rel ' + r.rel : 'gap must be a non-negative number')
      return
    }
    unknownKeys(r, ['a', 'rel', 'b', 'gap'], id)
    valid.push({ ...r, gap: r.gap ?? 40, id })
  })
  const coord = new Map([...pos].map(([id, p]) => [id, { ...p }]))
  const known = new Map([...pos].map(([id]) => [id, { x: true, y: true }]))
  const axisOf = (rl) => (['left_of', 'right_of', 'aligned_x'].includes(rl) ? 'x' : 'y')
  // value of a given b for the constraint, on the constraint's axis
  const target = (r) => {
    const A = size(r.a), B = size(r.b), b = coord.get(r.b)
    const half = (s, ax) => (ax === 'x' ? s.w : s.h) / 2
    const ax = axisOf(r.rel)
    if (r.rel === 'aligned_x') return b.x
    if (r.rel === 'aligned_y') return b.y
    const sign = r.rel === 'left_of' || r.rel === 'above' ? -1 : 1
    return b[ax] + sign * (half(B, ax) + r.gap + half(A, ax))
  }
  for (let pass = 0; pass <= valid.length; pass++)
    for (const r of valid) {
      const ax = axisOf(r.rel)
      const ka = known.get(r.a)?.[ax], kb = known.get(r.b)?.[ax]
      if (!kb && !ka) continue
      if (kb && !ka) {
        const c = coord.get(r.a) ?? {}
        c[ax] = target(r)
        coord.set(r.a, c)
        known.set(r.a, { ...(known.get(r.a) ?? {}), [ax]: true })
      } else if (ka && !kb && !['left_of', 'right_of', 'above', 'below'].includes(r.rel)) {
        // aligned_*: symmetric
        const c = coord.get(r.b) ?? {}
        c[ax] = coord.get(r.a)[ax]
        coord.set(r.b, c)
        known.set(r.b, { ...(known.get(r.b) ?? {}), [ax]: true })
      } else if (ka && !kb) {
        // directional with a placed and b not: resolve b from a (inverse)
        const inv = { left_of: 'right_of', right_of: 'left_of', above: 'below', below: 'above' }[r.rel]
        const c = coord.get(r.b) ?? {}
        const save = coord.get(r.a)
        // temporarily treat a as the anchor
        const A = size(r.b), B = size(r.a)
        const sign = inv === 'left_of' || inv === 'above' ? -1 : 1
        c[ax] = save[ax] + sign * ((ax === 'x' ? B.w : B.h) / 2 + r.gap + (ax === 'x' ? A.w : A.h) / 2)
        coord.set(r.b, c)
        known.set(r.b, { ...(known.get(r.b) ?? {}), [ax]: true })
      }
    }
  // every constraint must hold on the resolved coordinates
  for (const r of valid) {
    const a = coord.get(r.a), b = coord.get(r.b)
    const ax = axisOf(r.rel)
    if (!known.get(r.a)?.[ax] || !known.get(r.b)?.[ax]) continue // reported as unresolved below
    if (r.rel.startsWith('aligned')) {
      if (Math.abs(a[ax] - b[ax]) > 0.5) err(r.a + ',' + r.b, r.id + ' ' + r.rel + ' contradicts the other placement (' + a[ax] + ' vs ' + b[ax] + ')')
    } else {
      const want = target(r), sign = r.rel === 'left_of' || r.rel === 'above' ? -1 : 1
      // the gap is a minimum edge distance: a may be further away, not closer
      if (sign * (a[ax] - want) < -0.5) err(r.a + ',' + r.b, r.id + ' ' + r.rel + ' with gap ' + r.gap + ' is contradicted by the coordinates of ' + r.a + ' and ' + r.b)
    }
  }
  const drawn = (id) => inst.get(id).ports.some((q) => active.has(id + '.' + q.id))
  const autoIds = ctx ? [...inst.keys()].filter((id) => !known.get(id)?.x && !known.get(id)?.y && !drawn(id)) : []
  for (const id of inst.keys()) {
    const k = known.get(id)
    if (autoIds.includes(id)) continue
    if (ctx) for (const [i, c] of coord) if (known.get(i)?.x && known.get(i)?.y) ctx.boxes.set(i, { x: c.x - size(i).w / 2, y: c.y - size(i).h / 2, w: size(i).w, h: size(i).h })
    if (!k?.x || !k?.y) err(id, 'no position: ' + (!k?.x && !k?.y ? 'x and y' : !k?.x ? 'x' : 'y') + ' not given by blocks or relative')
  }

  // groups: shift all members (within-group relative layout is kept)
  const shift = new Map()
  if (plan.groups !== undefined && !obj(plan.groups)) err('groups', 'groups must be an object')
  for (const [gid, g] of Object.entries(obj(plan.groups) ? plan.groups : {})) {
    if (!groups.has(gid)) {
      err(gid, 'unknown group id')
      continue
    }
    if (!obj(g) || (g.dx !== undefined && !num(g.dx)) || (g.dy !== undefined && !num(g.dy))) {
      err(gid, 'group needs numeric dx and dy')
      continue
    }
    unknownKeys(g, ['dx', 'dy'], 'groups.' + gid)
    for (const id of groups.get(gid).member_ids) {
      if (shift.has(id)) err(id, 'instance is shifted by more than one group')
      shift.set(id, [g.dx ?? 0, g.dy ?? 0])
    }
  }

  // Omitted instances with no drawn net: free space next to the instance that
  // shares a net with them (a control net), nearest side first.
  const autoPlaced = []
  if (autoIds.length && errors.length === before) {
    const fin = (id) => {
      const [dx, dy] = shift.get(id) ?? [0, 0]
      return [coord.get(id).x + dx, coord.get(id).y + dy]
    }
    const taken = new Map()
    for (const id of inst.keys()) {
      if (autoIds.includes(id)) continue
      const [x, y] = fin(id), { w, h } = size(id)
      taken.set(id, { x: x - w / 2, y: y - h / 2, w, h })
    }
    const frames0 = top.groups.filter((g) => g.member_ids.every((m) => taken.has(m))).map((g) => ({ id: g.id, members: g.member_ids, r: bounds(g.member_ids.map((m) => taken.get(m)), 7) }))
    for (const id of autoIds) {
      const { w, h } = size(id)
      const partner = top.nets.flatMap((n) => {
        const ends = [n.source, ...n.sinks].map((e) => e.instance_id)
        return ends.includes(id) ? ends.filter((e) => e !== id && taken.has(e)) : []
      })[0]
      const free = (r) => {
        const pad = { x: r.x - 8, y: r.y - 8, w: r.w + 16, h: r.h + 16 }
        return ![...taken.values()].some((o) => overlaps(pad, o)) && !frames0.some((f) => !f.members.includes(id) && overlaps(pad, f.r))
      }
      let spot = null
      if (partner) {
        const P = taken.get(partner), cx = P.x + P.w / 2, cy = P.y + P.h / 2
        // outermost side first: it is the least likely to lie across wires
        const all = [...taken.values()]
        const mx = all.reduce((s, r) => s + r.x + r.w / 2, 0) / all.length, my = all.reduce((s, r) => s + r.y + r.h / 2, 0) / all.length
        for (const gap of [40, 80, 120, 200])
          for (const [x, y] of [[P.x + P.w + gap + w / 2, cy], [cx, P.y + P.h + gap + h / 2], [P.x - gap - w / 2, cy], [cx, P.y - gap - h / 2]].sort((a, b) => Math.hypot(b[0] - mx, b[1] - my) - Math.hypot(a[0] - mx, a[1] - my)))
            if (!spot && free({ x: x - w / 2, y: y - h / 2, w, h })) spot = [x, y]
      }
      if (!spot) {
        const all = bounds([...taken.values()], 0)
        spot = [all.x + all.w + 40 + w / 2, all.y + h / 2]
      }
      taken.set(id, { x: spot[0] - w / 2, y: spot[1] - h / 2, w, h })
      const [dx, dy] = shift.get(id) ?? [0, 0]
      coord.set(id, { x: spot[0] - dx, y: spot[1] - dy })
      known.set(id, { x: true, y: true })
      autoPlaced.push({ id, x: spot[0], y: spot[1], near: partner ?? null })
    }
    ctx.auto_placed = autoPlaced
  }

  if (errors.length > before) return null

  const centers = {}
  for (const id of inst.keys()) {
    const [dx, dy] = shift.get(id) ?? [0, 0]
    centers[id] = [coord.get(id).x + dx, coord.get(id).y + dy]
  }

  // overlap of node boxes, and of group frames with non-members
  const rects = new Map()
  for (const [id, [x, y]] of Object.entries(centers)) {
    const { w, h } = size(id)
    rects.set(id, { x: x - w / 2, y: y - h / 2, w, h })
  }
  if (ctx) for (const [id, r] of rects) ctx.boxes.set(id, r)
  const ids = [...rects.keys()]
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++)
      if (overlaps(rects.get(ids[i]), rects.get(ids[j]))) err(ids[i] + ',' + ids[j], 'boxes of ' + ids[i] + ' and ' + ids[j] + ' overlap after placement')
  const frames = []
  for (const g of top.groups) {
    const r = bounds(g.member_ids.map((id) => rects.get(id)), 7)
    r.y -= 15
    r.h += 15
    r.w = Math.max(r.w, width(g.label, 11) + 14)
    for (const [id, rect] of rects) if (!g.member_ids.includes(id) && overlaps(r, rect)) err(g.id + ',' + id, 'group frame ' + g.id + ' overlaps ' + id)
    for (const [o, other] of frames) if (overlaps(r, other)) err(g.id + ',' + o, 'group frames ' + g.id + ' and ' + o + ' intersect')
    frames.push([g.id, r])
    if (ctx) ctx.frames.push({ id: g.id, ...r })
  }
  if (errors.length > before) return null

  return { centers, pins }
}

// Returns { errors, engine, boxes, auto_placed, frames }: engine is the engine
// placement or null; boxes (id -> rect) are the boxes placed when validation
// stopped, for the diagnostic drawing; auto_placed lists instances the Executor
// placed because the plan omitted them (docs/35 section 1; top module only).
export function validatePlan(plan, circuit) {
  const ctx = { boxes: new Map(), auto_placed: [], frames: [] }
  const r = validateInner(plan, circuit, ctx)
  return { ...r, boxes: ctx.boxes, auto_placed: ctx.auto_placed, frames: ctx.frames }
}

function validateInner(plan, circuit, ctx) {
  const errors = []
  const err = (id, message) => errors.push({ id: String(id), message })
  if (!obj(plan)) return { errors: [{ id: 'plan', message: 'plan is not an object' }], engine: null }
  const unknownKeys = (o, allowed, id) => {
    for (const k of Object.keys(o))
      if (!allowed.includes(k))
        err(id + '.' + k, LOGICAL.includes(k) ? 'logical field "' + k + '" is not allowed in a Layout Plan (nets, widths, membership and direction belong to the Circuit IR)' : 'unknown field "' + k + '"')
  }
  unknownKeys(plan, TOP, 'plan')
  if (plan.schema !== SCHEMA) err('schema', 'schema must be "' + SCHEMA + '"')
  if (plan.circuit_revision !== circuit.revision) err('circuit_revision', 'circuit_revision "' + plan.circuit_revision + '" does not match the IR revision "' + circuit.revision + '"')
  if (plan.module !== circuit.top_module_id) err('module', 'module must be the top module "' + circuit.top_module_id + '"')
  if (typeof plan.candidate_id !== 'string' || !plan.candidate_id) err('candidate_id', 'candidate_id is required')
  if (plan.restart !== undefined && !['cold', 'warm'].includes(plan.restart)) err('restart', 'restart must be cold or warm')
  const module = circuit.modules.find((m) => m.id === circuit.top_module_id)
  if (!module) return { errors: [...errors, { id: 'module', message: 'top module missing' }], engine: null }
  const top = project(module)
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const placed = validateModule(plan, module, '', errors, ctx)

  // per-module plans (docs/35 section 1): same fields and checks as the top
  const subs = {}
  if (plan.modules !== undefined && !obj(plan.modules)) err('modules', 'modules must be an object')
  for (const [mid, part] of Object.entries(obj(plan.modules) ? plan.modules : {})) {
    const m = circuit.modules.find((x) => x.id === mid)
    if (!m || mid === circuit.top_module_id || m.black_box) {
      err('modules.' + mid, !m ? 'unknown module id in modules' : mid === circuit.top_module_id ? 'the top module is planned by the top-level fields, not by modules' : 'black box module cannot be planned')
      continue
    }
    if (!obj(part)) {
      err('modules.' + mid, 'module plan must be an object')
      continue
    }
    const label = 'modules.' + mid + '.'
    for (const k of Object.keys(part))
      if (!MODULE_KEYS.includes(k)) err(label + k, LOGICAL.includes(k) ? 'logical field "' + k + '" is not allowed in a Layout Plan (nets, widths, membership and direction belong to the Circuit IR)' : 'unknown field "' + k + '"')
    const r = validateModule(part, m, label, errors)
    if (r) subs[mid] = { ...automatic(circuit.revision), id: 'plan-' + mid, fixed: true, centers: r.centers, pins: r.pins }
  }

  // channels are obstacles for nets not listed in "for" (layout.js); route_order
  // orders the nets routed first; view is advisory. Top module only.
  const netIds = new Set(top.nets.map((n) => n.id))
  if (plan.channels !== undefined) {
    if (!Array.isArray(plan.channels)) err('channels', 'channels must be an array')
    else
      plan.channels.forEach((c, i) => {
        if (!obj(c) || !['x', 'y', 'w', 'h'].every((k) => num(c[k]))) err('channels[' + i + ']', 'channel needs numeric x, y, w, h')
        else if (c.for !== undefined && !Array.isArray(c.for)) err('channels[' + i + ']', 'channel "for" must be an array of net ids')
        else for (const n of c.for ?? []) if (!netIds.has(n)) err(n, 'channels[' + i + '] names an unknown net')
      })
  }
  if (plan.route_order !== undefined) {
    if (!Array.isArray(plan.route_order)) err('route_order', 'route_order must be an array of net ids')
    else for (const n of plan.route_order) if (!netIds.has(n)) err(n, 'route_order names an unknown net')
  }
  if (plan.view !== undefined) {
    if (!obj(plan.view) || !['detail', 'functional', 'interface'].includes(plan.view.mode)) err('view', 'view.mode must be detail, functional or interface')
    else for (const id of plan.view.expand ?? []) if (!inst.has(id)) err(id, 'view.expand names an unknown instance')
  }
  if (errors.length || !placed) return { errors, engine: null }

  return {
    errors,
    engine: {
      ...automatic(circuit.revision),
      id: 'plan-' + String(plan.candidate_id).replace(/[^A-Za-z0-9_-]/g, '_'),
      fixed: true,
      centers: placed.centers,
      pins: placed.pins,
      ...(Object.keys(subs).length ? { modules: subs } : {}),
      ...(plan.route_order?.length ? { route_order: plan.route_order, route_first: plan.route_order } : {}),
      ...(plan.channels?.length ? { channels: plan.channels.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h, for: c.for ?? [] })) } : {}),
    },
  }
}

// DIAGNOSTIC drawing of a failed route (e.diag). Never a result.
export function diagnosticSvg(diag, message, failure = null) {
  const rects = [...(diag.obstacles ?? []), ...(diag.wires ?? [])]
  const pts = [diag.start, diag.end].filter(Boolean)
  const xs = [...rects.flatMap((r) => [r.x, r.x + r.w]), ...pts.map((p) => p[0])]
  const ys = [...rects.flatMap((r) => [r.y, r.y + r.h]), ...pts.map((p) => p[1])]
  const [x0, y0] = [Math.min(...xs) - 30, Math.min(...ys) - 60]
  const [W, H] = [Math.max(...xs) + 30 - x0, Math.max(...ys) + 30 - y0]
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const box = (r, fill, stroke, label) =>
    '<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1"/>' +
    (label ? '<text x="' + (r.x + 2) + '" y="' + (r.y + 11) + '" font-size="10" fill="#333">' + esc(label) + '</text>' : '')
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [x0, y0, W, H].join(' ') + '" width="' + W + '" height="' + H + '">' +
    '<rect x="' + x0 + '" y="' + y0 + '" width="' + W + '" height="' + H + '" fill="#fff"/>' +
    '<text x="' + (x0 + 8) + '" y="' + (y0 + 22) + '" font-size="16" font-weight="bold" fill="#c00">DIAGNOSTIC - not a diagram: net ' + esc(diag.id) + ' cannot be routed</text>' +
    '<text x="' + (x0 + 8) + '" y="' + (y0 + 42) + '" font-size="11" fill="#555">' + esc(message) + '</text>' +
    (failure ? '<text x="' + (x0 + 8) + '" y="' + (y0 + 54) + '" font-size="11" fill="#555">' + esc('cause ' + failure.cause + '; blocking nets: ' + (failure.blocking_nets.join(', ') || '-') + '; demand ' + failure.channel_demand + ' / capacity ' + failure.channel_capacity + '; levels ' + failure.suggested_levels.join(',')) + '</text>' + '<rect x="' + failure.region.x + '" y="' + failure.region.y + '" width="' + failure.region.w + '" height="' + failure.region.h + '" fill="none" stroke="#c00" stroke-dasharray="6 3"/>' : '') +
    (diag.obstacles ?? []).map((r) => box(r, '#eee', '#888', r.id)).join('') +
    (diag.wires ?? []).filter((w) => !w.border).map((r) => box(r, '#cde', '#46a')).join('') +
    (diag.start ? '<circle cx="' + diag.start[0] + '" cy="' + diag.start[1] + '" r="5" fill="#0a0"/>' : '') +
    (diag.end ? '<circle cx="' + diag.end[0] + '" cy="' + diag.end[1] + '" r="5" fill="#c00"/>' : '') +
    (diag.start && diag.end ? '<line x1="' + diag.start[0] + '" y1="' + diag.start[1] + '" x2="' + diag.end[0] + '" y2="' + diag.end[1] + '" stroke="#c00" stroke-dasharray="4 3"/>' : '') +
    '</svg>\n'
  )
}

// docs/35 section 4.5: the structured reason a net could not be routed, from
// the router's diagnostic (e.diag) and the group frames. Estimates, not proofs.
const WINDOW = 40
const TRACK = 8
const near = (r, p, d) => r.x <= p[0] + d && p[0] - d <= r.x + r.w && r.y <= p[1] + d && p[1] - d <= r.y + r.h
const gapTo = (r, p) => Math.hypot(Math.max(r.x - p[0], 0, p[0] - r.x - r.w), Math.max(r.y - p[1], 0, p[1] - r.y - r.h))
export function routingFailure(diag, frames = []) {
  const { start, end } = diag
  const wires = (diag.wires ?? []).filter((w) => !w.border && w.id !== diag.id)
  const obstacles = diag.obstacles ?? []
  const isChannel = (o) => /^channel\d+$/.test(String(o.id))
  const pts = [start, end].filter(Boolean)
  const nets = (list) => [...new Set(list.map((w) => w.id))]
  const atStart = start ? wires.filter((w) => near(w, start, WINDOW)) : []
  const atEnd = end ? wires.filter((w) => near(w, end, WINDOW)) : []
  const x0 = Math.min(...pts.map((p) => p[0])) - WINDOW, y0 = Math.min(...pts.map((p) => p[1])) - WINDOW
  const region = { x: x0, y: y0, w: Math.max(...pts.map((p) => p[0])) + WINDOW - x0, h: Math.max(...pts.map((p) => p[1])) + WINDOW - y0 }
  const inRegion = (r) => r.x <= region.x + region.w && region.x <= r.x + r.w && r.y <= region.y + region.h && region.y <= r.y + r.h
  const corridor = wires.filter(inRegion)
  const blocks = obstacles.filter((o) => !isChannel(o) && !/^array-/.test(String(o.id)))
  const channels = obstacles.filter((o) => isChannel(o) && inRegion(o))
  let cause
  if (atEnd.length && atEnd.length >= atStart.length) cause = 'destination_port_congestion'
  else if (atStart.length) cause = 'source_port_congestion'
  else if (channels.length || corridor.length) cause = 'channel_full'
  else if (blocks.some(inRegion)) cause = 'blocked_by_block'
  else cause = 'no_escape'
  const blocking = nets(cause === 'destination_port_congestion' ? atEnd : cause === 'source_port_congestion' ? atStart : corridor)
  const nearest = (list) => list.map((o) => ({ id: o.id, d: Math.min(...pts.map((p) => gapTo(o, p))) })).sort((a, b) => a.d - b.d).slice(0, 3).map((o) => o.id)
  const demand = nets(corridor).length + 1
  const capacity = Math.max(0, Math.floor(Math.min(region.w, region.h) / TRACK))
  const levels = { destination_port_congestion: ['L2', 'L3'], source_port_congestion: ['L2', 'L3'], channel_full: ['L3', 'L4', 'L5'], blocked_by_block: ['L3', 'L4'], no_escape: ['L2', 'L3', 'L4'] }[cause]
  return {
    failed_net: diag.id,
    cause,
    blocking_nets: blocking,
    region: { ...region, nearest_blocks: nearest(blocks), nearest_groups: nearest(frames.map((f) => ({ ...f }))) },
    channel_demand: demand,
    channel_capacity: capacity,
    suggested_levels: levels,
  }
}

// DIAGNOSTIC drawing of a REJECTED plan: the boxes placed so far, with the
// boxes named by an error (its id, or the instance part of a port id) in red.
export function rejectedSvg(boxes, errors) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const named = new Set(errors.flatMap((e) => String(e.id).split(',').flatMap((s) => [s, s.split('.')[0]])))
  const rs = [...boxes]
  const xs = rs.flatMap(([, r]) => [r.x, r.x + r.w]), ys = rs.flatMap(([, r]) => [r.y, r.y + r.h])
  const x0 = Math.min(0, ...xs) - 30, y0 = Math.min(0, ...ys) - 30
  const W = Math.max(600, Math.max(0, ...xs) + 30 - x0)
  const lines = errors.slice(0, 12)
  const top = 30 + 14 * (lines.length + 1)
  const H = Math.max(...ys, 0) + 30 - y0 + top
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [x0, y0 - top, W, H].join(' ') + '" width="' + W + '" height="' + H + '">' +
    '<rect x="' + x0 + '" y="' + (y0 - top) + '" width="' + W + '" height="' + H + '" fill="#fff"/>' +
    '<text x="' + (x0 + 8) + '" y="' + (y0 - top + 22) + '" font-size="16" font-weight="bold" fill="#c00">DIAGNOSTIC - not a diagram: plan REJECTED</text>' +
    lines.map((e, i) => '<text x="' + (x0 + 8) + '" y="' + (y0 - top + 40 + 14 * i) + '" font-size="11" fill="#555">' + esc(e.id + ': ' + e.message) + '</text>').join('') +
    rs.map(([id, r]) => {
      const bad = named.has(id)
      return '<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h + '" fill="' + (bad ? '#fdd' : '#eee') + '" stroke="' + (bad ? '#c00' : '#888') + '" stroke-width="' + (bad ? 2 : 1) + '"/>' +
        '<text x="' + (r.x + 3) + '" y="' + (r.y + 12) + '" font-size="10" fill="#333">' + esc(id) + '</text>'
    }).join('') +
    '</svg>\n'
  )
}

// plan-apply INPUT_DIR PLAN.json OUT_DIR -> { status, validation }
export function planApply(dir, planFile, out) {
  if (existsSync(out)) throw new Error('output exists: ' + out)
  const circuitBytes = readFileSync(join(dir, 'circuit.json'))
  const planBytes = readFileSync(planFile)
  const ir_sha256 = hash(circuitBytes)
  const plan_sha256 = hash(planBytes)
  mkdirSync(out, { recursive: true })
  let plan
  const result = { candidate_id: null, status: 'REJECTED', errors: [], ir_sha256, plan_sha256, metrics: {} }
  const finish = (validation = null) => {
    // IR must be byte-identical after the operation.
    const after = hash(readFileSync(join(dir, 'circuit.json')))
    if (after !== ir_sha256) throw new Error('circuit.json changed during plan-apply')
    result.ir_sha256_after = after
    writeFileSync(join(out, 'plan-result.json'), json(result))
    return { status: result.status, validation }
  }
  try {
    plan = JSON.parse(planBytes)
  } catch (e) {
    result.errors.push({ id: 'plan', message: 'invalid JSON: ' + e.message })
    return finish()
  }
  result.candidate_id = typeof plan?.candidate_id === 'string' ? plan.candidate_id : null
  const circuit = JSON.parse(circuitBytes)
  const { errors, engine, boxes, auto_placed, frames } = validatePlan(plan, circuit)
  if (errors.length) {
    result.errors = errors
    writeFileSync(join(out, 'diagnostic.svg'), rejectedSvg(boxes, errors))
    return finish()
  }
  if (auto_placed.length) result.auto_placed = auto_placed
  // Fresh build directory: build() reads INPUT only; the engine plan overrides placement.json.
  let files
  try {
    inspect(circuit, engine) // schema + coverage check on the converted plan
    files = build(dir, undefined, 'plan', undefined, engine)
  } catch (e) {
    result.errors.push({ id: e.diag?.id ?? 'layout', message: e.message })
    if (e.diag) {
      result.status = 'UNROUTABLE'
      result.routing_failure = routingFailure(e.diag, frames)
      writeFileSync(join(out, 'diagnostic.svg'), diagnosticSvg(e.diag, e.message, result.routing_failure))
    }
    return finish()
  }
  const validation = JSON.parse(files['validation.json'])
  try {
    writeRun(out, files)
  } catch (e) {
    result.errors.push({ id: 'hard-gate', message: e.message })
    return finish()
  }
  writeFileSync(join(out, 'layout-plan.json'), planBytes)
  result.status = 'RENDERED'
  const mustFail = validation.rule_results.filter((r) => r.severity === 'MUST' && r.status === 'FAIL').map((r) => r.rule_id)
  result.metrics = {
    validation_status: validation.status,
    summary: validation.summary,
    must_fail: mustFail,
    unresolved: validation.unresolved,
    nodes: validation.metrics.nodes,
    bends: validation.metrics.bends,
    junctions: validation.metrics.junctions,
    wire_px: validation.metrics.wire_px,
    frame: validation.metrics.frame,
  }
  return finish(validation)
}
