// Generic drawing operations: the designer decides layout, these functions do the typing.
// Nothing here places a block or chooses a circuit-specific layout; every result is derived from the item given
// (side, order, pitch, waypoints) and circuit.json. All generated geometry is ordinary pins/wires in the spec's terms.
export const SIDE_V = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] }
const epKey = (e) => (e.instance_id || 'top') + '.' + e.port_id
const round1 = (n) => Math.round(n * 10) / 10

// Ports of instance `inst` connected (by any net) to one of `partners` (instance ids), in circuit net order.
export function portsTo(IR, inst, partners) {
  const out = []
  for (const n of IR.mod.nets) {
    const eps = [n.source, ...n.sinks]
    const mine = eps.filter((e) => (e.instance_id || 'top') === inst)
    if (!mine.length || !eps.some((e) => (e.instance_id || 'top') !== inst && partners.includes(e.instance_id || 'top'))) continue
    for (const e of mine) if (!out.includes(e.port_id)) out.push(e.port_id)
  }
  return out
}

// pinlists: [{id, block|blocks, side, ports:[name | [group] | {to:inst|[inst]} | {rest:true}], start?, pitch?, gap?, align?, at?, label?, inside?, size?}]
// -> pin items {id, block, side, offset | at}. posOf(key) gives already known pin positions (for align).
export function expandPinlists(lists, { blocks, IR, posOf, issue, listed, onPin }) {
  const out = []
  const instOf = (b) => blocks[b]?.inst ?? b
  for (const L of lists) {
    const bl = L.blocks ?? (L.block ? [L.block] : [null])
    for (const bid of bl) {
      const B = bid ? blocks[bid] : null
      const tag = L.id + (bid ? '@' + bid : '')
      if (bid && !B) { issue('id', [bid], `pinlist ${tag}: no block "${bid}" on this sheet (blocks: ${Object.keys(blocks).slice(0, 20).join(', ')})`, { fix: 'pins' }); continue }
      if (!bid && !L.at) { issue('id', [L.id], `pinlist ${L.id}: give block(s) or "at":[x,y] for boundary pins`, { fix: 'pins' }); continue }
      if (!SIDE_V[L.side]) { issue('id', [L.id], `pinlist ${tag}: side must be L, R, T or B`, { fix: 'pins' }); continue }
      const inst = B?.inst
      // groups of full pin ids
      const groups = []; let cur = null
      const full = (p) => (p.includes('.') ? p : inst + '.' + p)
      const push = (g, p) => { if (!g.includes(full(p))) g.push(full(p)) }
      const items = Array.isArray(L.ports) ? L.ports : []
      for (const it of items) {
        if (typeof it === 'string') { if (!cur) groups.push((cur = [])); push(cur, it); continue }
        cur = null
        const g = []
        if (Array.isArray(it)) for (const p of it) push(g, p)
        else if (it?.to) for (const p of portsTo(IR, inst, [].concat(it.to).map(instOf))) push(g, p)
        else if (it?.rest) { for (const q of (IR.insts[inst]?.ports ?? [])) if (!listed.has(inst + '.' + q.id) && !items.flat().includes(q.id)) push(g, q.id) }
        if (g.length) groups.push(g)
      }
      if (L.reverse) for (const g of groups) g.reverse()   // reverse the order inside each group (rotated ribbons keep their lane order)
      const keys = groups.flat()
      if (!keys.length) { issue('pins', [L.id], `pinlist ${tag}: no ports resolved (ports: names, [group], {to:"inst"}, {rest:true})`, { fix: 'pins' }); continue }
      const horiz = L.side === 'L' || L.side === 'R'            // pins run along y
      const len = B ? (horiz ? B.rect[3] : B.rect[2]) : null
      const gapN = Math.max(0, groups.length - 1)
      let pitch = L.pitch, gap = L.gap ?? pitch ?? 0, start = L.start
      const slots = keys.length + gapN * (L.gap == null && pitch == null ? 1 : 0)
      let offs = []
      if (pitch == null) {                                   // evenly spaced over the side
        if (!len) { issue('pins', [L.id], `pinlist ${tag}: boundary pins need "pitch"`, { fix: 'pins' }); continue }
        const p = len / (slots + 1); pitch = p; gap = L.gap ?? p
        if (start == null) start = p
      }
      const span = (keys.length - 1) * pitch + gapN * (gap)
      if (start == null) start = len ? (len - span) / 2 : 0
      let o = start, i = 0
      for (const g of groups) { for (const k of g) { offs.push(o); o += pitch; i++ } o += gap }
      // align: take the coordinate of the partner pin the net goes to (straight wires)
      const partners = L.align ? [].concat(L.align) : null
      keys.forEach((k, j) => {
        let abs = null
        if (partners) {
          const pin = k.slice(k.indexOf('.') + 1)
          for (const n of IR.mod.nets) {
            const eps = [n.source, ...n.sinks]
            if (!eps.some((e) => epKey(e) === k)) continue
            for (const e of eps) { if (epKey(e) === k) continue; const ei = e.instance_id || 'top', okp = partners.some((x) => blocks[x]?.inst === ei || x === ei); const cand = okp ? posOf(epKey(e)) : null; if (cand) { abs = horiz ? cand.y : cand.x; break } }
            if (abs != null) break
          }
          void pin
        }
        const base = B ? (horiz ? B.rect[1] : B.rect[0]) : (horiz ? L.at[1] : L.at[0])
        const off = abs != null ? abs - base : offs[j] + (B ? 0 : 0)
        if (B && (off < -0.01 || off > len + 0.01)) issue('pins', [k], `pinlist ${tag}: pin ${k} at offset ${round1(off)} lies outside side ${L.side} of ${bid} (length ${len}); enlarge the block or shift the partner`, { fix: 'blocks' })
        const item = { id: k, side: L.side, ...(L.label !== undefined ? { label: L.label } : {}), ...(L.inside !== undefined ? { inside: L.inside } : {}), ...(L.size ? { size: L.size } : {}) }
        if (B) { item.block = bid; item.offset = round1(off) } else { item.outside = true; item.at = horiz ? [L.at[0], round1(base + off)] : [round1(base + off), L.at[1]] }
        out.push(item); listed.add(k); onPin?.(item)
      })
    }
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Orthogonal auto paths (never diagonal) with lanes per channel. Deterministic, simple (<= 3 segments), NOT a router:
// when no clean simple path exists the caller reports it and the designer gives waypoints (via).
// Conflict rules mirror scripts/check-direct-svg.mjs so that an accepted lane also passes the checker.
export const MIN_LANE = 14, STUB = 12
const hor = (a, b) => Math.abs(a[1] - b[1]) <= 0.5
const ovl = (a, b, c, d, k) => Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k])) - Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k]))
export function makeRouter({ boxes = [], pinPositions = () => [], minLane = MIN_LANE }) {
  const segs = []
  const add = (net, pts) => { for (let i = 0; i + 1 < pts.length; i++) segs.push({ net, a: pts[i], b: pts[i + 1] }) }
  // hard: collisions the checkers report; cross: crossings with other nets (soft, minimised)
  function score(net, pts, own = []) {
    let hard = 0, cross = 0
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], h = hor(a, b)
      for (const s of segs) {
        if (s.net === net) continue
        const sh = hor(s.a, s.b)
        if (h && sh) { const d = Math.abs(a[1] - s.a[1]); if (d < 1 ? ovl(a, b, s.a, s.b, 0) > 2 : d < minLane && ovl(a, b, s.a, s.b, 0) > 6) hard++ }
        else if (!h && !sh) { const d = Math.abs(a[0] - s.a[0]); if (d < 1 ? ovl(a, b, s.a, s.b, 1) > 2 : d < minLane && ovl(a, b, s.a, s.b, 1) > 6) hard++ }
        else {
          const [H, V] = h ? [[a, b], [s.a, s.b]] : [[s.a, s.b], [a, b]]
          const inX = V[0][0] > Math.min(H[0][0], H[1][0]) + 1 && V[0][0] < Math.max(H[0][0], H[1][0]) - 1
          const inY = H[0][1] > Math.min(V[0][1], V[1][1]) + 1 && H[0][1] < Math.max(V[0][1], V[1][1]) - 1
          if (inX && inY) cross++
          else { // endpoint of one lying on the other: looks like a junction of different nets
            const on = (p, q0, q1) => (hor(q0, q1) ? Math.abs(p[1] - q0[1]) < 1 && p[0] > Math.min(q0[0], q1[0]) + 1 && p[0] < Math.max(q0[0], q1[0]) - 1 : Math.abs(p[0] - q0[0]) < 1 && p[1] > Math.min(q0[1], q1[1]) + 1 && p[1] < Math.max(q0[1], q1[1]) - 1)
            if ([a, b].some((p) => on(p, s.a, s.b)) || [s.a, s.b].some((p) => on(p, a, b))) hard++
          }
        }
      }
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1])
      for (const bx of boxes) {
        if (own.includes(bx.inst)) continue
        if (x1 > bx.x + 1 && x0 < bx.x + bx.w - 1 && y1 > bx.y + 1 && y0 < bx.y + bx.h - 1) hard++
      }
      for (const p of pinPositions()) if (!(p.nets ?? []).includes(net) && p.x >= x0 - 1 && p.x <= x1 + 1 && p.y >= y0 - 1 && p.y <= y1 + 1 && (Math.abs(p.x - a[0]) < 1 || Math.abs(p.y - a[1]) < 1)) hard++
    }
    return { hard, cross }
  }
  return { add, score, segs }
}

// candidate track coordinates along one axis (multiples of step, nearest to the middle first)
function tracks(P1, nP, Q1, nQ, g, step) {
  let lo = -Infinity, hi = Infinity
  if (nP > 0) lo = Math.max(lo, P1 + g); else hi = Math.min(hi, P1 - g)
  if (nQ > 0) lo = Math.max(lo, Q1 + g); else hi = Math.min(hi, Q1 - g)
  if (lo > hi) return []
  const out = []
  if (isFinite(lo) && isFinite(hi)) {
    const mid = (lo + hi) / 2
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-6; v += step) out.push(v)
    if (!out.length) out.push(mid)
    out.sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid))
  } else if (isFinite(lo)) for (let v = Math.ceil(lo / step) * step, k = 0; k < 40; k++, v += step) out.push(v)
  else for (let v = Math.floor(hi / step) * step, k = 0; k < 40; k++, v -= step) out.push(v)
  return out.slice(0, 60)
}
const swap = (p) => [p[1], p[0]]

// One connection P -> Q. nP = unit vector pointing from pin P to where its wire lies (source leaves along it);
// nQ = same for the sink pin (the wire arrives travelling -nQ). Returns {pts, kind} or {fail}.
export function elbow(P, nP, Q, nQ, { router, net, own = [], fixed = null }) {
  const straight = nP[0] === -nQ[0] && nP[1] === -nQ[1] && ((nP[1] === 0 && Math.abs(P[1] - Q[1]) < 0.5 && (Q[0] - P[0]) * nP[0] > 0) || (nP[0] === 0 && Math.abs(P[0] - Q[0]) < 0.5 && (Q[1] - P[1]) * nP[1] > 0))
  if (straight) return { pts: [P, Q], kind: 'straight' }
  const opts = []
  if (nP[1] === 0 && nQ[1] === 0) opts.push(0)          // H-V-H
  else if (nP[0] === 0 && nQ[0] === 0) opts.push(1)     // V-H-V
  const cands = []
  for (const ax of opts) {
    const p = ax ? swap(P) : P, q = ax ? swap(Q) : Q
    const np = ax ? nP[1] : nP[0], nq = ax ? nQ[1] : nQ[0]
    const list = fixed != null ? [fixed] : tracks(p[0], np, q[0], nq, STUB, MIN_LANE)
    for (const v of list) {
      const m = [p, [v, p[1]], [v, q[1]], q]
      cands.push({ pts: m.map((x) => (ax ? swap(x) : x)).filter((x, i, a) => !i || x[0] !== a[i - 1][0] || x[1] !== a[i - 1][1]), kind: ax ? 'V-H-V' : 'H-V-H', v })
    }
  }
  if (!opts.length) { // L shape: one horizontal and one vertical leg
    const m = nP[1] === 0 ? [P, [Q[0], P[1]], Q] : [P, [P[0], Q[1]], Q]
    const dP = nP[1] === 0 ? (Q[0] - P[0]) * nP[0] : (Q[1] - P[1]) * nP[1]
    const dQ = nP[1] === 0 ? (Q[1] - P[1]) * -nQ[1] : (Q[0] - P[0]) * -nQ[0]
    if (dP >= STUB && dQ >= STUB) cands.push({ pts: m, kind: 'L' })
  }
  let best = null
  for (const c of cands) {
    const s = router.score(net, c.pts, own)
    if (s.hard) continue
    if (!best || s.cross < best.cross) best = { ...c, cross: s.cross }
    if (s.cross === 0) break
  }
  if (best) return { pts: best.pts, kind: best.kind, v: best.v, cross: best.cross }
  return { fail: cands.length ? 'every simple path collides (lanes taken, a block or a pin in the way)' : 'no simple path for these pin sides/positions (pins face away from each other)' }
}

// Sinks of one net that share the vertical track of an H-V-H path get identical leading vertices (branch points are
// vertices, so the renderer can put junction dots and the checker finds them). Straight sinks on the trunk row get the fork vertex too.
export function shareTrunk(paths) {
  const P = paths[0]?.[0]; if (!P) return paths
  const vs = [...new Set(paths.filter((p) => p.length === 4 && p[1][0] === p[2][0] && p[1][1] === P[1]).map((p) => p[1][0]))]
  for (const v of vs) {
    const mine = paths.filter((p) => p.length === 4 && p[1][0] === v && p[1][1] === P[1])
    for (const sgn of [-1, 1]) {
      const grp = mine.filter((p) => Math.sign(p[2][1] - P[1]) === sgn).sort((a, b) => Math.abs(a[2][1] - P[1]) - Math.abs(b[2][1] - P[1]))
      grp.forEach((p, i) => { const pre = grp.slice(0, i).map((q) => [v, q[2][1]]); p.splice(2, 0, ...pre) })
    }
    for (const p of paths) if (p.length === 2 && Math.abs(p[1][1] - P[1]) < 0.5 && (p[1][0] - P[0]) * (v - P[0]) > 0 && Math.abs(p[1][0] - P[0]) > Math.abs(v - P[0])) p.splice(1, 0, [v, P[1]])
  }
  return paths
}

// ---------------------------------------------------------------------------------------------
// Ribbons: all nets between two blocks as one bundle along designer waypoints. Lanes copy the pin spacing at the A end
// (no pitch is invented); every member keeps its own wire with data-net identity. Returns member paths + data for data-ifbundle.
const clean = (pts) => pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]).filter((p, i, a) => i === 0 || i === a.length - 1 || !((a[i - 1][0] === p[0] && p[0] === a[i + 1][0]) || (a[i - 1][1] === p[1] && p[1] === a[i + 1][1])))
export function orthoPath(S, via, E, startH) {
  const pts = [S]; let lastH = !startH // orientation of the last segment; the next one turns
  const targets = []; let prev = S
  for (const v of via) { const t = [v[0] ?? prev[0], v[1] ?? prev[1]]; targets.push(t); prev = t }
  targets.push(E)
  for (const T of targets) {
    const c = pts.at(-1)
    if (c[0] === T[0] && c[1] === T[1]) continue
    if (c[0] === T[0] || c[1] === T[1]) { pts.push(T); lastH = c[1] === T[1]; continue }
    const turnH = lastH ? false : true // next segment starts perpendicular to the last
    const corner = turnH ? [T[0], c[1]] : [c[0], T[1]]
    pts.push(corner, T); lastH = !turnH
  }
  return clean(pts)
}
export function offsetPath(C, dd) {
  const seg = C.slice(1).map((p, i) => { const a = C[i], dx = Math.sign(p[0] - a[0]), dy = Math.sign(p[1] - a[1]); return { h: dy === 0, n: [-dy, dx] } })
  return C.map((p, i) => {
    if (i === 0) return [p[0] + seg[0].n[0] * dd, p[1] + seg[0].n[1] * dd]
    if (i === C.length - 1) { const s = seg[i - 1]; return [p[0] + s.n[0] * dd, p[1] + s.n[1] * dd] }
    const s1 = seg[i - 1], s2 = seg[i], v = s1.h ? s2 : s1, h = s1.h ? s1 : s2
    return [p[0] + v.n[0] * dd, p[1] + h.n[1] * dd]
  })
}
export function buildRibbon(R, { IR, pins, blocks, issue, partial }) {
  const A = blocks[R.a]?.inst, B = blocks[R.b]?.inst
  if (!A || !B) { issue('id', [R.id], `ribbon ${R.id}: block "${!A ? R.a : R.b}" not on this sheet`, { fix: 'bundles' }); return null }
  let nets = IR.mod.nets.filter((n) => n.sinks.length === 1 && ((n.source.instance_id === A && n.sinks[0].instance_id === B) || (n.source.instance_id === B && n.sinks[0].instance_id === A)))
  const all = nets.map((n) => n.id)
  if (R.nets) nets = R.nets.map((id) => IR.nets[id]).filter(Boolean)
  if (!nets.length) { issue('id', [R.id], `ribbon ${R.id}: no nets between ${A} and ${B}${R.nets ? ' in the given list' : ''}`, { fix: 'bundles' }); return null }
  const mem = nets.map((n) => {
    const fwd = n.source.instance_id === A
    const ea = fwd ? n.source : n.sinks[0], eb = fwd ? n.sinks[0] : n.source
    return { net: n, dir: fwd ? 'a2b' : 'b2a', ka: epKey(ea), kb: epKey(eb), pa: pins[epKey(ea)], pb: pins[epKey(eb)] }
  })
  for (const m of mem) for (const [k, p] of [[m.ka, m.pa], [m.kb, m.pb]]) if (!p) { issue('pin', [R.id, k], `ribbon ${R.id}: pin ${k} is not defined on this sheet (pinlist {to:"${k.startsWith(A) ? B : A}"})`, { fix: 'pins' }); return null }
  const nwA = mem[0].pa.nw, nwB = mem[0].pb.nw, hA = nwA[1] === 0, hB = nwB[1] === 0
  const mean = (a, i) => a.reduce((s, x) => s + x, 0) / a.length
  const S = hA ? [mem[0].pa.x, mean(mem.map((m) => m.pa.y))] : [mean(mem.map((m) => m.pa.x)), mem[0].pa.y]
  const E = hB ? [mem[0].pb.x, mean(mem.map((m) => m.pb.y))] : [mean(mem.map((m) => m.pb.x)), mem[0].pb.y]
  const C = orthoPath(S, R.via ?? [], E, hA)
  if (C.length < 2) { issue('geometry', [R.id], `ribbon ${R.id}: empty path`, { fix: 'bundles' }); return null }
  const firstH = Math.abs(C[1][1] - C[0][1]) < 0.5, lastH = Math.abs(C.at(-1)[1] - C.at(-2)[1]) < 0.5
  if (firstH !== hA) issue('geometry', [R.id], `ribbon ${R.id}: the path leaves ${A} ${hA ? 'horizontally' : 'vertically'} but starts ${firstH ? 'horizontally' : 'vertically'}`, { fix: 'bundles' })
  if (lastH !== hB) issue('geometry', [R.id], `ribbon ${R.id}: the path must arrive at ${B} ${hB ? 'horizontally' : 'vertically'}; add a waypoint`, { fix: 'bundles' })
  const un = [Math.sign(C[1][0] - C[0][0]), Math.sign(C[1][1] - C[0][1])], n0 = [-un[1], un[0]]
  const members = mem.map((m) => {
    const d = firstH ? m.pa.y - S[1] : m.pa.x - S[0]
    const dd = d / (firstH ? n0[1] : n0[0])
    let pts = offsetPath(C, dd)
    pts[0] = [m.pa.x, m.pa.y]
    const end = pts.at(-1), q = [m.pb.x, m.pb.y]
    return { ...m, d, pts, end, q, mismatch: Math.abs(end[0] - q[0]) > 0.5 || Math.abs(end[1] - q[1]) > 0.5 }
  })
  // lanes that do not meet their pin at B jog near the pin; the lane that must travel furthest jogs first (nested, no crossings)
  const mis = members.filter((m) => m.mismatch)
  if (mis.length) {
    const key = (m) => (lastH ? m.q[1] - m.end[1] : m.q[0] - m.end[0])
    const co = (m) => (lastH ? m.end[1] : m.end[0])
    mis.sort((x, y) => (key(x) > 0 ? co(y) - co(x) : co(x) - co(y)))
    mis.forEach((m, k) => {
      const dist = STUB + MIN_LANE * (mis.length - 1 - k)
      const a = m.pts.at(-1), j = lastH ? m.q[0] + nwB[0] * dist : m.q[1] + nwB[1] * dist
      m.pts.pop(); m.pts.push(lastH ? [j, a[1]] : [a[0], j], lastH ? [j, m.q[1]] : [m.q[0], j], m.q)
      m.pts = clean(m.pts)
    })
  }
  for (const m of members) if (!m.mismatch) m.pts[m.pts.length - 1] = m.q
  const bits = { a2b: 0, b2a: 0 }
  for (const m of members) bits[m.dir] += m.net.payload_width_bits
  const complete = !R.nets || (all.length === nets.length && all.every((id) => nets.some((n) => n.id === id)))
  if (!complete) partial?.(R.id)
  const span = Math.max(...members.map((m) => Math.abs(m.d))) * 2 + MIN_LANE
  return { A, B, S, E, C, members, bits, complete, span }
}
