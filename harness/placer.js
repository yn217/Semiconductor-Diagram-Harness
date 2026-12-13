// Structure-aware placement (placement directive §1, §4). Produces a plan
// (centers, pins, group margins) from the Circuit IR alone; no per-sample
// coordinates. Steps:
//   1. pins: inputs left (ordered by driver position), feedback inputs on the
//      bottom, outputs right; gates keep their symbol pins.
//   2. functional groups become macro blocks laid out on their own, so
//      repeated lanes get identical internal geometry.
//   3. layered placement (feedback edges removed) with port alignment:
//      y comes from a weighted median of connected pins, legalised per layer
//      by isotonic regression with minimum separations.
//   4. broadcast sources without inputs and isolated (control-only)
//      resources go to a header row; a broadcast source feeds its trunk
//      from a bottom pin.
// Parameters (gaps, fold) are explored by the optimisation loop in auto.js.
import { boxSize, width, bus } from './layout.js'
import { gatePins } from './gates.js'
import { visible, key } from './model.js'
import { recognize } from './structure.js'

const GROUP_PAD = 7,
  HEADING = 15

function edgesOf(top) {
  return top.nets.filter(visible).flatMap((n) =>
    n.sinks.map((s) => ({
      net: n,
      from: n.source.instance_id,
      fromKey: key(n.source),
      to: s.instance_id,
      toKey: key(s),
      w: Math.max(1, Math.log2((n.weight_bits ?? n.physical_width_bits) + 1)),
    })),
  )
}

// Isotonic regression with minimum separations: minimise sum w (y - d)^2
// subject to y[i+1] - y[i] >= sep[i]. Pool-adjacent-violators on shifted
// targets.
function legalise(desired, weights, seps) {
  const shift = [0]
  for (const s of seps) shift.push(shift.at(-1) + s)
  const blocks = []
  desired.forEach((d, i) => {
    blocks.push({ sum: weights[i] * (d - shift[i]), w: weights[i], n: 1 })
    while (blocks.length > 1) {
      const b = blocks.at(-1),
        a = blocks.at(-2)
      if (a.sum / a.w <= b.sum / b.w) break
      blocks.splice(-2, 2, { sum: a.sum + b.sum, w: a.w + b.w, n: a.n + b.n })
    }
  })
  const out = []
  for (const b of blocks) for (let k = 0; k < b.n; k++) out.push(b.sum / b.w)
  return out.map((z, i) => Math.round(z + shift[i]))
}

// Straight-wire snapping: PAV centres a tight cluster between competing
// targets (both wires bent). Shift each cluster so that as many wires as
// possible become straight, breaking ties by total displacement.
function snap(ys, desired, weights, seps, targets) {
  let i = 0
  while (i < ys.length) {
    let j = i
    while (j + 1 < ys.length && ys[j + 1] - ys[j] === seps[j]) j++
    const lo = i ? ys[i - 1] + seps[i - 1] - ys[i] : -Infinity
    const hi = j + 1 < ys.length ? ys[j + 1] - seps[j] - ys[j] : Infinity
    const shifts = new Set([0])
    for (let k = i; k <= j; k++) for (const [t] of targets[k]) shifts.add(t - ys[k])
    let best = 0,
      score = null
    for (const t of shifts) {
      if (t < lo || t > hi) continue
      let straight = 0,
        cost = 0
      for (let k = i; k <= j; k++) {
        for (const [v, w] of targets[k]) {
          if (Math.abs(ys[k] + t - v) < 0.5) straight += w
          cost += w * Math.abs(ys[k] + t - v)
        }
      }
      if (!score || straight > score[0] + 1e-9 || (Math.abs(straight - score[0]) < 1e-9 && cost < score[1])) {
        best = t
        score = [straight, cost]
      }
    }
    for (let k = i; k <= j; k++) ys[k] += best
    i = j + 1
  }
}

// Generic layered placement of items {id, w, h, pin(key) -> [dx, dy] from
// centre, below: reserve} connected by edges {from, to, fromKey, toKey, w,
// feedback}. Returns centres relative to an arbitrary origin.
function layered(items, edges, opt) {
  const ids = items.map((i) => i.id)
  const byId = new Map(items.map((i) => [i.id, i]))
  const fwd = edges.filter((e) => !e.feedback && e.from !== e.to && byId.has(e.from) && byId.has(e.to))
  const layer = new Map(ids.map((id) => [id, 0]))
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false
    for (const e of fwd)
      if (layer.get(e.to) < layer.get(e.from) + 1) {
        layer.set(e.to, layer.get(e.from) + 1)
        changed = true
      }
    if (!changed) break
  }
  // Sources sit just before their earliest consumer.
  for (const id of ids) {
    if (fwd.some((e) => e.to === id)) continue
    const succ = fwd.filter((e) => e.from === id).map((e) => layer.get(e.to))
    if (succ.length) layer.set(id, Math.min(...succ) - 1)
  }
  const depth = Math.max(0, ...layer.values()) + 1
  const layers = Array.from({ length: depth }, () => [])
  for (const id of ids) layers[layer.get(id)].push(id)
  // Order: barycentre sweeps on neighbour index.
  const pos = new Map()
  const index = () => layers.forEach((L) => L.forEach((id, i) => pos.set(id, i)))
  index()
  for (let sweep = 0; sweep < 6; sweep++) {
    const order = sweep % 2 ? [...layers.keys()].reverse() : [...layers.keys()]
    for (const k of order) {
      const L = layers[k]
      const bary = new Map(
        L.map((id) => {
          const nb = fwd
            .filter((e) => (e.to === id && layer.get(e.from) !== k) || (e.from === id && layer.get(e.to) !== k))
            .map((e) => {
              const other = e.to === id ? e.from : e.to
              const it = byId.get(other)
              const off = it.pin(e.to === id ? e.fromKey : e.toKey)[1] / 100
              return pos.get(other) + off
            })
          return [id, nb.length ? nb.reduce((a, b) => a + b, 0) / nb.length : pos.get(id)]
        }),
      )
      L.sort((a, b) => bary.get(a) - bary.get(b) || ids.indexOf(a) - ids.indexOf(b))
      index()
    }
  }
  // x: columns, gap widened where a column receives an input from outside.
  const x = new Map()
  let cursor = 0
  layers.forEach((L, k) => {
    const colW = Math.max(...L.map((id) => byId.get(id).w))
    if (k) {
      const labels = fwd
        .filter((e) => layer.get(e.to) === k)
        .map((e) => width(bus(e.net), 11) + 2)
      let gap = Math.max(opt.gapX, Math.max(0, ...labels) + 30)
      if (L.some((id) => byId.get(id).external)) gap = Math.max(gap, opt.trunkGap)
      // Parallel inputs 16 px apart leave one side of each wire for its bus
      // label; the operation arrow (OP-003) then needs the other half of a
      // segment of at least 90 px.
      if (L.some((id) => byId.get(id).multi)) gap = Math.max(gap, opt.multiGap)
      cursor += gap
    }
    for (const id of L) x.set(id, cursor + colW / 2)
    cursor += colW
  })
  // y: port alignment sweeps.
  const y = new Map()
  for (const L of layers) {
    let c = 0
    for (const id of L) {
      const it = byId.get(id)
      y.set(id, c + it.h / 2)
      c += it.h + opt.gapY + (it.below ?? 0)
    }
  }
  const sep = (a, b) => {
    const A = byId.get(a),
      B = byId.get(b)
    return (A.h + B.h) / 2 + (A.below ?? 0) + (A.block || B.block ? opt.blockGap : opt.gapY)
  }
  // Exact-alignment targets of each node (one per connected pin).
  const aligned = (L) =>
    L.map((id) => {
      const it = byId.get(id)
      return fwd.flatMap((e) =>
        e.to === id
          ? [[y.get(e.from) + byId.get(e.from).pin(e.fromKey)[1] - it.pin(e.toKey)[1], e.w]]
          : e.from === id
            ? [[y.get(e.to) + byId.get(e.to).pin(e.toKey)[1] - it.pin(e.fromKey)[1], e.w]]
            : [],
      )
    })
  for (let sweep = 0; sweep < 12; sweep++) {
    const down = sweep % 2 === 0
    const order = down ? [...layers.keys()] : [...layers.keys()].reverse()
    for (const k of order) {
      const L = layers[k]
      const desired = [],
        weights = []
      for (const id of L) {
        const it = byId.get(id)
        const terms = []
        for (const e of fwd) {
          const useIn = e.to === id && (sweep >= 10 || down)
          const useOut = e.from === id && (sweep >= 10 || !down)
          if (useIn) terms.push([y.get(e.from) + byId.get(e.from).pin(e.fromKey)[1] - it.pin(e.toKey)[1], e.w])
          if (useOut) terms.push([y.get(e.to) + byId.get(e.to).pin(e.toKey)[1] - it.pin(e.fromKey)[1], e.w])
        }
        if (!terms.length) {
          desired.push(y.get(id))
          weights.push(0.01)
          continue
        }
        // weighted median
        terms.sort((a, b) => a[0] - b[0])
        const total = terms.reduce((s, t) => s + t[1], 0)
        let acc = 0,
          med = terms[0][0]
        for (const [v, w] of terms) {
          acc += w
          if (acc >= total / 2) {
            med = v
            break
          }
        }
        desired.push(med)
        weights.push(total)
      }
      const seps = L.slice(1).map((id, i) => sep(L[i], id))
      const ys = legalise(desired, weights, seps)
      if (sweep >= 10) snap(ys, desired, weights, seps, aligned(L))
      ys.forEach((v, i) => y.set(L[i], v))
    }
  }
  // Jog repair: a small misalignment (< 24 px) cannot be routed as a clean
  // Z. Shift the 1-in/1-out chain downstream (or upstream) of the link as a
  // rigid unit when the separations in every affected layer allow it.
  const outs = (id) => fwd.filter((e) => e.from === id)
  const ins = (id) => fwd.filter((e) => e.to === id)
  const chain = (start, dir) => {
    const ids = [start]
    let cur = start
    for (;;) {
      const next = dir > 0 ? outs(cur) : ins(cur)
      if (next.length !== 1) break
      const n = dir > 0 ? next[0].to : next[0].from
      if ((dir > 0 ? ins(n) : outs(n)).length !== 1 || ids.includes(n)) break
      ids.push(n)
      cur = n
    }
    return ids
  }
  const fits = (ids, d) =>
    ids.every((id) => {
      const L = layers[layer.get(id)]
      const i = L.indexOf(id)
      const v = y.get(id) + d
      const prev = L[i - 1],
        next = L[i + 1]
      return (
        (!prev || ids.includes(prev) || v - y.get(prev) >= sep(prev, id)) &&
        (!next || ids.includes(next) || y.get(next) - v >= sep(id, next))
      )
    })
  for (let pass = 0; pass < 3; pass++)
    for (const e of [...fwd].sort((a, b) => b.w - a.w)) {
      const d = y.get(e.from) + byId.get(e.from).pin(e.fromKey)[1] - (y.get(e.to) + byId.get(e.to).pin(e.toKey)[1])
      if (!d || Math.abs(d) >= 24) continue
      const down = ins(e.to).length === 1 ? chain(e.to, 1) : null
      const up = outs(e.from).length === 1 ? chain(e.from, -1) : null
      if (down && fits(down, d)) down.forEach((id) => y.set(id, y.get(id) + d))
      else if (up && fits(up, -d)) up.forEach((id) => y.set(id, y.get(id) - d))
    }
  return { x, y, layer, layers }
}

// Pin sides and offsets. Inputs are ordered by the y of their drivers when
// known (second pass), otherwise by declaration order.
function assignPins(top, edges, feedback, place = null, header = new Set(), prev = null, spread = false, wide = 32, cap = false) {
  // The wide-pitch candidates (48) also space a pair of pins by 32, leaving
  // room for an operation arrow between the two wires.
  const pitch = (count) => (count > 2 ? wide : wide >= 48 ? 32 : 16)
  // capPitch (a search option, VIEW-004): a pin column never stretches its
  // box beyond 4:1 against the text-only width (pitch not below 16 px).
  const pitchOf = (n, count) =>
    !cap || count < 2 ? pitch(count) : Math.min(pitch(count), Math.max(16, Math.floor((4 * boxSize(n, {}).w - 16) / (count - 1))))
  const pins = {}
  // Port alignment: a side whose pins reach 2+ different nodes takes the
  // heights of the pins at the other ends (min pitch 16), so the wires run
  // straight instead of fanning out from a dense pin column.
  // An external port group (type 'interface') always aligns its pins with the
  // data paths it feeds (v0.12 directive §10), whatever the spread option.
  const align = (n, keys, other) => {
    if (!(spread || n.type === 'interface') || !place || !prev || keys.length < 3) return null
    const ends = keys.map((k) => other(k))
    if (new Set(ends.map((e) => e.id)).size < 2 || ends.some((e) => !prev[e.key] || !['left', 'right'].includes(prev[e.key].side))) return null
    const cy = place.get(n.id)
    const want = ends.map((e) => place.get(e.id) + prev[e.key].offset - cy)
    const order = keys.map((k, i) => i).sort((a, b) => want[a] - want[b])
    const out = new Array(keys.length)
    let last = -Infinity
    for (const i of order) {
      out[i] = Math.max(want[i], last + pitch(keys.length))
      last = out[i]
    }
    // VIEW-004: alignment must not stretch the box far beyond its compact
    // pin column (a shared resource is not lengthened for the wiring); see
    // the check below.
    const shift = Math.round(((out[order[0]] + out[order.at(-1)]) / 2 - (want[order[0]] + want[order.at(-1)]) / 2))
    const res = out.map((v) => Math.round(v - Math.max(0, shift)))
    // The box is symmetric about its centre: its height follows the pin
    // farthest from the centre.
    if (2 * Math.max(...res.map(Math.abs)) > 1.5 * (keys.length - 1) * pitch(keys.length)) return null
    return res
  }
  for (const n of top.instances) {
    if (n.gate) {
      Object.assign(pins, gatePins(n, top.nets))
      continue
    }
    const ins = edges.filter((e) => e.to === n.id)
    const outs = [...new Set(edges.filter((e) => e.from === n.id).map((e) => e.fromKey))]
    const fb = [...new Set(ins.filter((e) => feedback.has(e.net.id + '>' + e.toKey)).map((e) => e.toKey))]
    const left = [...new Set(ins.filter((e) => !fb.includes(e.toKey)).map((e) => e.toKey))]
    const yOf = (k) => {
      const e = ins.find((x) => x.toKey === k)
      return place?.get(e.from) ?? (header.has(e.from) ? -1e6 : 0)
    }
    left.sort((a, b) => yOf(a) - yOf(b))
    const leftAt = align(n, left, (k) => {
      const e = ins.find((x) => x.toKey === k)
      return { id: e.from, key: e.fromKey }
    })
    left.forEach((k, i) => (pins[k] = { side: 'left', offset: leftAt ? leftAt[i] : left.length > 1 ? (i - (left.length - 1) / 2) * pitchOf(n, left.length) : 0 }))
    // A feedback input whose driver sits above the node enters from the top
    // (its return runs over the node), the others from the bottom.
    const above = (k) => {
      const e = ins.find((x) => x.toKey === k)
      return !!place && place.has(e.from) && place.get(e.from) < place.get(n.id) - 1
    }
    for (const [side, ks] of [['top', fb.filter(above)], ['bottom', fb.filter((k) => !above(k))]])
      ks.forEach((k, i) => (pins[k] = { side, offset: ks.length > 1 ? (i - (ks.length - 1) / 2) * 16 : 0 }))
    if (header.has(n.id)) outs.forEach((k) => (pins[k] = { side: 'bottom', offset: 0 }))
    else {
      // Outputs ordered by the mean height of their sinks (as inputs are by
      // their drivers), so wires to upper sinks leave from the upper pins.
      if (place) {
        const yOut = (k) => {
          const ys = edges.filter((x) => x.fromKey === k && place.has(x.to)).map((x) => place.get(x.to))
          return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0
        }
        outs.sort((a, b) => yOut(a) - yOut(b))
      }
      // An output feeding several sinks aligns with the first sink only.
      const outAt = align(n, outs, (k) => {
        const e = edges.find((x) => x.fromKey === k)
        return { id: e.to, key: e.toKey }
      })
      outs.forEach((k, i) => (pins[k] = { side: 'right', offset: outAt ? outAt[i] : outs.length > 1 ? (i - (outs.length - 1) / 2) * pitchOf(n, outs.length) : 0 }))
    }
  }
  return pins
}

// Jog removal: rounding in legalise() can leave a sink pin a few pixels off
// its driver (e.g. FF lanes on an odd pitch), a jog the router cannot draw.
// Move one end of such a wire together with the chain it is already aligned
// with (straight wires, at most `limit` boxes) when that increases the number
// of straight wires overall and keeps a clearance from every other box.
// Generic: no instance ids or coordinates.
function straighten(top, centers, pins, edges, maxJog = 8, pad = 6, limit = 8) {
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const rect = (id, c = centers[id]) => {
    const { w, h } = boxSize(inst.get(id), pins)
    return { x: c[0] - w / 2, y: c[1] - h / 2, w, h }
  }
  const horiz = edges.filter((e) => e.from !== e.to && centers[e.from] && centers[e.to] && pins[e.fromKey]?.side === 'right' && pins[e.toKey]?.side === 'left')
  const gap = (e, at = centers) => at[e.to][1] + pins[e.toKey].offset - (at[e.from][1] + pins[e.fromKey].offset)
  const count = (at) => horiz.filter((e) => Math.abs(gap(e, at)) < 0.5).length
  const chain = (start, skip) => {
    const seen = new Set([start])
    const todo = [start]
    while (todo.length) {
      const v = todo.pop()
      for (const e of horiz) {
        if (e === skip || Math.abs(gap(e)) >= 0.5) continue
        const w = e.from === v ? e.to : e.to === v ? e.from : null
        if (w && !seen.has(w)) {
          seen.add(w)
          todo.push(w)
        }
      }
    }
    return seen
  }
  const clear = (moved, at) =>
    [...moved].every((id) => {
      const r = rect(id, at[id])
      return Object.keys(centers).every((o) => {
        if (moved.has(o)) return true
        const q = rect(o)
        return r.x + r.w + pad <= q.x || q.x + q.w + pad <= r.x || r.y + r.h + pad <= q.y || q.y + q.h + pad <= r.y
      })
    })
  for (let pass = 0; pass < 4; pass++) {
    let moved = false
    for (const e of horiz) {
      const d = gap(e)
      if (Math.abs(d) < 0.5 || Math.abs(d) > maxJog) continue
      for (const [id, dy] of [[e.to, -d], [e.from, d]]) {
        const group = chain(id, e)
        if (group.size > limit || group.has(id === e.to ? e.from : e.to)) continue
        const at = { ...centers }
        for (const g of group) at[g] = [centers[g][0], centers[g][1] + dy]
        if (count(at) > count(centers) && clear(group, at)) {
          for (const g of group) centers[g] = at[g]
          moved = true
          break
        }
      }
    }
    if (!moved) break
  }
}

export function structuredPlan(top, plan, opt = {}) {
  opt = { gapX: 44, gapY: 24, blockGap: 26, trunkGap: 120, trunkOffset: 64, multiGap: 96, fbReserve: 34, fbRight: 26, headerGap: 44, pitch: 32, spread: false, ...opt }
  const s = recognize(top)
  const feedback = new Set(s.feedback.nets)
  const edges = edgesOf(top)
  edges.forEach((e) => (e.feedback = feedback.has(e.net.id + '>' + e.toKey)))
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const connected = new Set(edges.flatMap((e) => [e.from, e.to]))
  const isolated = top.instances.filter((n) => !connected.has(n.id)).map((n) => n.id)
  const owner = new Map()
  for (const g of top.groups) for (const id of g.member_ids) if (!owner.has(id)) owner.set(id, g.id)
  const blockOf = (id) => owner.get(id) ?? id
  // Header: input-free broadcast sources feeding >= 3 distinct blocks.
  const header = new Set(
    top.instances
      .filter((n) => !owner.has(n.id) && connected.has(n.id) && !edges.some((e) => e.to === n.id))
      .filter((n) => {
        // One output net whose sinks lie in 3+ distinct blocks (a broadcast).
        const out = edges.filter((e) => e.from === n.id)
        return new Set(out.map((e) => e.net.id)).size === 1 && new Set(out.map((e) => blockOf(e.to))).size >= 3
      })
      .map((n) => n.id),
  )
  const inFb = new Set(s.feedback.sccs.flat())
  let pins = assignPins(top, edges, feedback, null, header, null, false, opt.pitch, opt.capPitch)
  let centers, margins
  for (let pass = 0; pass < 4; pass++) {
    const size = (id) => boxSize(inst.get(id), pins)
    const pinOf = (id) => (k) => {
      const p = pins[k]
      if (!p) return [0, 0]
      const { w, h } = size(id)
      if (p.side === 'left') return [-w / 2, p.offset]
      if (p.side === 'right') return [w / 2, p.offset]
      return [p.offset, p.side === 'top' ? -h / 2 : h / 2]
    }
    const fbInputs = (id) => {
      const scc = s.feedback.sccs.find((c) => c.includes(id)) ?? [id]
      return new Set(edges.filter((e) => e.feedback && scc.includes(e.to)).map((e) => e.toKey)).size
    }
    const atom = (id) => ({
      id,
      ...size(id),
      pin: pinOf(id),
      // One return track per feedback input of the node's loop (SCC): the
      // returns of every loop pass below its lowest member.
      below: inFb.has(id) ? opt.fbReserve + 20 * Math.max(0, fbInputs(id) - 1) : 0,
      external: edges.some((e) => e.to === id && blockOf(e.from) !== blockOf(id)) && owner.has(id),
      multi: Object.entries(pins).filter(([k, p]) => k.startsWith(id + '.') && p.side === 'left' && edges.some((e) => e.toKey === k && !e.feedback)).length > 1,
    })
    // 1. Macro blocks.
    const local = new Map()
    const blocks = []
    margins = {}
    for (const g of top.groups) {
      // Control-only members (no visible wire) stay inside their group's
      // frame; only ungrouped ones go to the header row.
      const members = g.member_ids.filter((id) => owner.get(id) === g.id)
      if (!members.length) continue
      const items = members.map(atom)
      const inner = edges.filter((e) => owner.get(e.from) === g.id && owner.get(e.to) === g.id)
      const r = layered(items, inner, opt)
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity
      const hasFb = members.some((id) => inFb.has(id))
      for (const it of items) {
        x0 = Math.min(x0, r.x.get(it.id) - it.w / 2)
        x1 = Math.max(x1, r.x.get(it.id) + it.w / 2)
        y0 = Math.min(y0, r.y.get(it.id) - it.h / 2)
        y1 = Math.max(y1, r.y.get(it.id) + it.h / 2)
      }
      // Returns entering a member from the top run between the heading and
      // the content: one track each.
      const topReturns = Object.entries(pins).filter(([k, p]) => p.side === 'top' && members.some((id) => k.startsWith(id + '.')) && edges.some((e) => e.feedback && e.toKey === k)).length
      const topRoom = topReturns ? 12 + 16 * topReturns : 0
      y0 -= topRoom
      // Return tracks of feedback loops stay inside the frame (directive
      // item 7): reserve only what the loop needs below the content.
      const loopBottom = Math.max(-Infinity, ...items.filter((it) => inFb.has(it.id)).map((it) => r.y.get(it.id) + it.h / 2 + it.below))
      const margin = hasFb ? Math.max(0, loopBottom - y1) : 0
      const right = hasFb ? opt.fbRight : 0
      x1 += right
      const w = x1 - x0 + 2 * GROUP_PAD,
        h = 2 * Math.ceil((y1 - y0 + 2 * GROUP_PAD + HEADING + margin) / 2)
      // Offsets of members from the block centre.
      const cx = (x0 + x1) / 2,
        cyTop = y0 - GROUP_PAD - HEADING
      const rel = new Map(items.map((it) => [it.id, [r.x.get(it.id) - cx, r.y.get(it.id) - cyTop - h / 2]]))
      local.set(g.id, { rel, margin })
      margins[g.id] = { bottom: margin, right, ...(topRoom ? { top: topRoom } : {}) }
      blocks.push({
        id: g.id,
        w: Math.max(w, width(g.label, 11) + 14),
        h,
        block: true,
        pin: (k) => {
          const id = k.split('.')[0]
          const [dx, dy] = rel.get(id)
          const [px, py] = pinOf(id)(k)
          return [dx + px, dy + py]
        },
      })
    }
    for (const n of top.instances)
      if (!owner.has(n.id) && !header.has(n.id) && !isolated.includes(n.id)) blocks.push({ ...atom(n.id), external: false })
    const topEdges = edges
      .filter((e) => blockOf(e.from) !== blockOf(e.to) && !header.has(e.from))
      .map((e) => ({ ...e, from: blockOf(e.from), to: blockOf(e.to) }))
    // Block-level feedback: drop edges that close a cycle (DFS order).
    const adj = new Map()
    for (const e of topEdges) adj.set(e.from, [...(adj.get(e.from) ?? []), e])
    const state = new Map()
    const visit = (v) => {
      state.set(v, 1)
      for (const e of adj.get(v) ?? []) {
        if (state.get(e.to) === 1) e.feedback = true
        else if (!state.get(e.to)) visit(e.to)
      }
      state.set(v, 2)
    }
    for (const b of blocks) if (!state.get(b.id)) visit(b.id)
    const r = layered(blocks, topEdges, opt)
    centers = {}
    for (const b of blocks) {
      const bx = r.x.get(b.id),
        by = r.y.get(b.id)
      if (local.has(b.id)) for (const [id, [dx, dy]] of local.get(b.id).rel) centers[id] = [bx + dx, by + dy]
      else centers[b.id] = [bx, by]
    }
    // 2. Optional fold: a trailing single-file chain turns downwards under
    // its predecessor column (only offered as a candidate).
    if (opt.fold) {
      const L = r.layers
      let k = L.length - 1
      while (k > 0 && L[k].length === 1 && L[k - 1].length === 1) k--
      const tail = L.slice(k + 1).map((x) => x[0])
      if (tail.length >= 2) {
        const anchor = L[k][0]
        const ab = blocks.find((b) => b.id === anchor)
        let cy = centers[anchor]?.[1] ?? r.y.get(anchor)
        let bottom = cy + ab.h / 2
        const cx = r.x.get(anchor) + ab.w / 2 + opt.gapX + Math.max(...tail.map((id) => blocks.find((b) => b.id === id).w)) / 2
        tail.forEach((id, i) => {
          const b = blocks.find((x) => x.id === id)
          if (i === 0) centers[id] = [cx, cy]
          else {
            centers[id] = [cx, bottom + opt.gapY + 30 + b.h / 2]
          }
          bottom = centers[id][1] + b.h / 2
        })
      }
    }
    // 3. Header row.
    const boxes = Object.entries(centers).map(([id, [cx, cy]]) => ({ id, cx, cy, ...size(id) }))
    const topY = Math.min(...boxes.map((b) => b.cy - b.h / 2 - (owner.has(b.id) ? 0 : 0)))
    const groupTop = Math.min(
      topY,
      ...top.groups
        .filter((g) => g.member_ids.some((id) => centers[id]))
        .map((g) => Math.min(...g.member_ids.filter((id) => centers[id]).map((id) => centers[id][1] - size(id).h / 2)) - GROUP_PAD - HEADING),
    )
    const leftX = Math.min(...boxes.map((b) => b.cx - b.w / 2))
    const rowY = (h) => groupTop - opt.headerGap - h / 2
    const taken = []
    for (const id of header) {
      const sinks = edges.filter((e) => e.from === id)
      const xs = sinks.map((e) => {
        const [cx] = centers[e.to]
        return cx + pinOf(e.to)(e.toKey)[0]
      })
      const trunk = Math.min(...xs) - opt.trunkOffset
      const { w, h } = size(id)
      centers[id] = [trunk, rowY(h)]
      taken.push([trunk - w / 2, trunk + w / 2])
    }
    let cursor = leftX
    for (const id of isolated.filter((id) => !owner.has(id))) {
      const { w, h } = size(id)
      while (taken.some(([a, b]) => cursor < b + 16 && cursor + w > a - 16)) cursor += 8
      centers[id] = [cursor + w / 2, rowY(h)]
      taken.push([cursor, cursor + w])
      cursor += w + 24
    }
    // Second pass re-orders input pins by the placed driver positions.
    const ys = new Map(Object.entries(centers).map(([id, c]) => [id, c[1]]))
    const next = assignPins(top, edges, feedback, ys, header, pins, opt.spread, opt.pitch, opt.capPitch)
    if (JSON.stringify(next) === JSON.stringify(pins)) break
    pins = next
  }
  const group_margin = Object.fromEntries(Object.entries(margins).filter(([, v]) => v.bottom || v.right || v.top))
  if (!Object.keys(plan.centers ?? {}).length) straighten(top, centers, { ...pins, ...plan.pins }, edges)
  const round = (v) => Math.round(v)
  // LAY-007: user-fixed centres stay where they are. Translate the computed
  // placement onto the first fixed node, then pin every fixed node; any
  // resulting overlap is rejected by layout() like any other candidate.
  const locked = Object.keys(plan.centers ?? {})
  if (locked.length) {
    const [ax, ay] = centers[locked[0]]
    const [bx, by] = plan.centers[locked[0]]
    for (const id of Object.keys(centers)) centers[id] = [centers[id][0] + bx - ax, centers[id][1] + by - ay]
    for (const id of locked) centers[id] = [...plan.centers[id]]
  }
  const primary = {}
  for (const f of feedback) {
    const [net, sink] = f.split('>')
    primary[net] ??= sink
  }
  return {
    primary,
    ...plan,
    centers: Object.fromEntries(Object.entries(centers).map(([id, [x, y]]) => [id, [round(x), round(y)]])),
    pins: { ...pins, ...plan.pins },
    group_margin,
    via: plan.via ?? {},
  }
}
