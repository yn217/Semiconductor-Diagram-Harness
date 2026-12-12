import { check, key, visible } from './model.js'
import { segments, overlaps } from './geometry.js'

function distinct(items, what) {
  check(
    new Set(items.map((x) => x.id)).size === items.length,
    'duplicate ' + what,
  )
}
const length = ([x, y], [u, v]) => Math.abs(x - u) + Math.abs(y - v)
const eps = 1e-9

// A stage is a transfer interval, so k stages suggest k-1 intermediate
// registers. Do not change the circuit's declared latency or resources.
export function pipeline(mm, mhz, t) {
  check(Number.isFinite(mm) && mm >= 0, 'invalid distance')
  const delay_ps = mm * t.wire_ps_per_mm
  check(Number.isFinite(delay_ps), 'delay overflow')
  if (mhz == null)
    return {
      delay_ps,
      stages: null,
      intermediate_ff: null,
      transfer_ns: null,
      period_ps: null,
      budget_ps: null,
    }
  const period_ps = 1e6 / mhz,
    budget_ps = period_ps - t.overhead_ps
  check(
    Number.isFinite(budget_ps) && budget_ps > 0,
    'nonpositive timing budget',
  )
  const ratio = delay_ps / budget_ps
  const stages = Math.max(1, Math.ceil(ratio - Number.EPSILON * 4 * ratio))
  check(
    Number.isSafeInteger(stages) && stages <= 10000,
    'pipeline estimate out of range',
  )
  return {
    delay_ps,
    period_ps,
    budget_ps,
    stages,
    intermediate_ff: stages - 1,
    transfer_ns: (stages * period_ps) / 1000,
  }
}
function transform([a, b], { w, h }, orientation) {
  // Local coordinates use the upper-left origin, with positive y downward.
  switch (orientation) {
    case 'R0':
      return [a, b]
    case 'R90':
      return [h - b, a]
    case 'R180':
      return [w - a, h - b]
    case 'R270':
      return [b, w - a]
    case 'MX':
      return [a, h - b]
    case 'MY':
      return [w - a, b]
  }
}
function inside(box, die) {
  return (
    box.x >= -eps &&
    box.y >= -eps &&
    box.x + box.w <= die.w + eps &&
    box.y + box.h <= die.h + eps
  )
}
function mapMacros(top, physical, layout) {
  const { die, keepouts, macros } = physical
  const occupied = [...keepouts],
    result = []
  for (const id of Object.keys(layout.locations))
    check(
      macros.some((m) => m.id === id),
      'unknown macro ' + id,
    )
  for (const macro of macros) {
    const { id, w, h, halo, fixed } = macro
    const instance = top.instances.find((n) => n.id === id)
    check(instance, 'unknown instance ' + id)
    const loc = Object.hasOwn(layout.locations, id)
      ? layout.locations[id]
      : fixed
    check(loc, 'missing location ' + id)
    const { x, y, orientation } = loc
    check(macro.orientations.includes(orientation), 'illegal orientation ' + id)
    check(
      !fixed || ['x', 'y', 'orientation'].every((k) => loc[k] === fixed[k]),
      'fixed macro moved ' + id,
    )
    const rotated = ['R90', 'R270'].includes(orientation)
    const rect = { x, y, w: rotated ? h : w, h: rotated ? w : h }
    const clear = {
      x: x - halo,
      y: y - halo,
      w: rect.w + 2 * halo,
      h: rect.h + 2 * halo,
    }
    check(inside(clear, die), 'outside die ' + id)
    check(
      !occupied.some((o) =>
        overlaps(o, {
          x: clear.x + eps,
          y: clear.y + eps,
          w: clear.w - 2 * eps,
          h: clear.h - 2 * eps,
        }),
      ),
      'macro halo or keepout overlap ' + id,
    )
    occupied.push(clear)
    const pins = Object.create(null)
    for (const [port, p] of Object.entries(macro.pins)) {
      check(
        instance.ports.some((q) => q.id === port),
        'unknown pin ' + id + '.' + port,
      )
      const [a, b] = p
      check(
        a >= 0 &&
          a <= w &&
          b >= 0 &&
          b <= h &&
          (a === 0 || a === w || b === 0 || b === h),
        'pin not on edge ' + id + '.' + port,
      )
      const [u, v] = transform(p, macro, orientation)
      pins[port] = [x + u, y + v]
    }
    for (const name of Object.keys(macro.pin_clocks ?? {}))
      check(
        Object.hasOwn(pins, name),
        'clock on unmapped pin ' + id + '.' + name,
      )
    result.push({
      id,
      ...rect,
      orientation,
      halo,
      pins,
      pin_clocks: macro.pin_clocks ?? {},
      clock_domain: macro.clock_domain ?? null,
      power_domain: macro.power_domain ?? null,
    })
  }
  return result
}
function legal(path, die, blocks) {
  if (path.some(([x, y]) => x < 0 || y < 0 || x > die.w || y > die.h))
    return false
  for (const [[x, y], [u, v]] of segments(path)) {
    if (x !== u && y !== v) return false
    for (const r of blocks) {
      if (
        Math.max(x, u) > r.x + eps &&
        Math.min(x, u) < r.x + r.w - eps &&
        Math.max(y, v) > r.y + eps &&
        Math.min(y, v) < r.y + r.h - eps
      )
        return false
    }
  }
  return true
}
function atDistance(path, d) {
  for (const [a, b] of segments(path)) {
    const span = length(a, b)
    if (span >= d) return a.map((x, i) => x + Math.sign(b[i] - x) * d)
    d -= span
  }
  return path.at(-1)
}
function estimateLayout(top, physical, layout) {
  const macros = mapMacros(top, physical, layout)
  const { technology: t, die, units } = physical
  const mm = units === 'um' ? 0.001 : 1
  const blocks = [...macros, ...physical.keepouts]
  const pin = (end) =>
    macros.find((m) => m.id === end.instance_id)?.pins[end.port_id]
  function clock(end) {
    const m = macros.find((m) => m.id === end.instance_id)
    return Object.hasOwn(m.pin_clocks, end.port_id)
      ? m.pin_clocks[end.port_id]
      : m.clock_domain
  }
  const paths = []
  const used = new Set()
  for (const net of top.nets.filter(visible)) {
    for (const sink of net.sinks) {
      const id = net.id + '/' + key(sink)
      const a = pin(net.source),
        b = pin(sink)
      const base = {
        id,
        net: net.id,
        source: key(net.source),
        sink: key(sink),
        frequency_mhz: net.clock_frequency_mhz ?? null,
      }
      if (!a || !b) {
        paths.push({
          ...base,
          reason: 'unmapped pin',
          manhattan_mm: null,
          route_mm: null,
          timing: null,
        })
        continue
      }
      const specified = Object.hasOwn(layout.via, id)
      const choices = specified
        ? [[a, ...layout.via[id], b]]
        : [
            [a, [a[0], b[1]], b],
            [a, [b[0], a[1]], b],
          ]
      if (specified) used.add(id)
      const points = choices.find((path) => legal(path, die, blocks))
      const manhattan_mm = length(a, b) * mm
      if (!points) {
        check(!specified, 'illegal physical path ' + id)
        paths.push({
          ...base,
          reason: 'no clear elbow; specify via',
          manhattan_mm,
          route_mm: null,
          timing: null,
        })
        continue
      }
      const distance = segments(points).reduce(
        (sum, [p, q]) => sum + length(p, q),
        0,
      )
      const src = clock(net.source),
        dst = clock(sink)
      const cdc = src && dst ? src !== dst : null
      const timing = pipeline(
        distance * mm,
        cdc ? null : net.clock_frequency_mhz,
        t,
      )
      const locations = Array.from(
        { length: timing.intermediate_ff ?? 0 },
        (_, i) => atDistance(points, (distance * (i + 1)) / timing.stages),
      )
      const bits =
        timing.stages == null
          ? null
          : timing.intermediate_ff * net.physical_width_bits
      paths.push({
        ...base,
        manhattan_mm,
        route_mm: distance * mm,
        points,
        timing,
        locations,
        cdc,
        fanout: net.sinks.length,
        physical_width_bits: net.physical_width_bits,
        ff_bits: bits,
        ff_area_um2:
          bits == null || t.ff_area_um2 == null ? null : bits * t.ff_area_um2,
        ff_power_uw:
          bits == null || t.ff_power_uw == null ? null : bits * t.ff_power_uw,
      })
    }
  }
  for (const k of Object.keys(layout.via))
    check(used.has(k), 'unknown physical route ' + k)
  return {
    id: layout.id,
    macros,
    paths,
    die_area_mm2: die.w * die.h * mm * mm,
    macro_area_mm2: macros.reduce((n, m) => n + m.w * m.h * mm * mm, 0),
    congestion: null,
  }
}
export function estimate(top, physical) {
  const { technology, layouts, macros, keepouts, die } = physical
  check(
    technology.pvt !== null || technology.unknown_reason?.trim(),
    'missing PVT reason',
  )
  distinct(layouts, 'physical layout')
  distinct(macros, 'macro')
  for (const box of keepouts) check(inside(box, die), 'keepout outside die')
  return {
    status: 'estimate',
    level: 'L1',
    units: physical.units,
    technology,
    die,
    keepouts,
    layouts: layouts.map((layout) => estimateLayout(top, physical, layout)),
  }
}
