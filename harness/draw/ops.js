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
        if (B) { item.block = bid; item.offset = round1(off) } else item.at = horiz ? [L.at[0], round1(base + off)] : [round1(base + off), L.at[1]]
        out.push(item); listed.add(k); onPin?.(item)
      })
    }
  }
  return out
}
