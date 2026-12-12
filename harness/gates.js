import { check } from './model.js'
const kinds = { DFF: 'register', SEL: 'switch' }
// SYM-005: D flip-flop of the symbol library. Width:height = 1:1.15 (a
// project readability rule, not a value required by IEEE 91 / IEC 60617).
// D and Q at mid-height, clock wedge at the lower left, name at top centre.
export const DFF = { w: 40, h: 46, name_y: 9, dq_inset: 8, clock: 11 }
// SYM-006: every gate outline comes from this one table (docs/10). Height
// 32 for combinational gates and SEL; the extra 6 px of NAND/NOR/XOR is the
// bubble or the second input curve.
const widths = { SEL: 14, DFF: DFF.w, NOT: 34, NAND: 46, NOR: 46, XOR: 46 }
export const GATE_SIZES = Object.fromEntries(
  ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'NOT', 'SEL', 'DFF'].map((g) => [g, gateSize({ gate: g })]),
)
export function gateSize(n) {
  return { w: widths[n.gate] ?? 40, h: n.gate === 'DFF' ? DFF.h : 32 }
}

export function gatePins(n, nets) {
  const data = n.ports.filter((p) => p.kind === 'data')
  const inputs = data.filter((p) => p.direction === 'in')
  const outputs = data.filter((p) => p.direction === 'out')
  const count = ['DFF', 'NOT'].includes(n.gate) ? 1 : 2
  check(
    n.type === (kinds[n.gate] ?? 'compute') &&
      !n.detail &&
      inputs.length === count &&
      outputs.length === 1 &&
      data.every((p) => p.width_bits === data[0].width_bits),
    'gate signature ' + n.id,
  )
  check(
    n.ports.length === data.length + (n.gate === 'SEL' ? 1 : 0),
    'gate ports ' + n.id,
  )
  check(n.gate !== 'DFF' || n.clock_domain, 'DFF domain ' + n.id)
  if (n.gate === 'SEL') {
    const s = n.select
    const net = nets.find((net) => net.id === s?.signal)
    check(
      s &&
        s.meaning.trim() &&
        s.zero !== s.one &&
        [s.zero, s.one].every((id) => inputs.some((p) => p.id === id)) &&
        net?.kind === 'control' &&
        net.physical_width_bits === 1 &&
        net.sinks.some(
          (e) =>
            e.instance_id === n.id &&
            n.ports.some(
              (p) =>
                p.id === e.port_id &&
                p.direction === 'in' &&
                p.kind === 'control',
            ),
        ),
      'SEL truth table ' + n.id,
    )
  }
  return Object.fromEntries([
    ...inputs.map((p, i) => [
      n.id + '.' + p.id,
      { side: 'left', offset: count === 1 ? 0 : i ? 8 : -8 },
    ]),
    [n.id + '.' + outputs[0].id, { side: 'right', offset: 0 }],
  ])
}
export function symbolPlan(top, plan) {
  const pins = { ...plan.pins }
  for (const n of top.instances) {
    check(!n.select || n.gate === 'SEL', 'unexpected select ' + n.id)
    if (!n.gate) continue
    for (const [key, pin] of Object.entries(gatePins(n, top.nets))) {
      check(
        !Object.hasOwn(pins, key) ||
          (pins[key].side === pin.side && pins[key].offset === pin.offset),
        'incompatible gate pin ' + key,
      )
      pins[key] = pin
    }
  }
  return { ...plan, pins }
}

// Local grid: midline y=16. Drawing ratios follow the template in §7.1.
export function gateSymbol(n, r, ink, text, esc) {
  const k = n.gate
  const path = (d) =>
    '<path d="' +
    d +
    '" fill="white" stroke="' +
    ink +
    '" stroke-width="1.35"/>'
  let body = ''
  if (k === 'DFF') {
    const { w, h, name_y, dq_inset, clock } = DFF
    body =
      path(`M0 0H${w}V${h}H0Z M0 ${h - clock}L6 ${h - clock + 4}L0 ${h - clock + 8}`) +
      text(w / 2, name_y, 'FF' + (n.stage ?? '?'), 11) +
      text(dq_inset, h / 2, 'D', 10) +
      text(w - dq_inset, h / 2, 'Q', 10)
  } else if (k === 'SEL') {
    body = path('M0 0L14 6V26L0 32Z')
    for (const [i, p] of n.ports
      .filter((p) => p.kind === 'data' && p.direction === 'in')
      .entries())
      body += text(6.5, 8 + i * 16, p.id === n.select.zero ? '0' : '1', 10)
  } else if (k === 'NOT') {
    body = path('M0 0L28 16L0 32Z')
  } else if (k.endsWith('AND')) {
    body = path('M0 0H24A16 16 0 0 1 24 32H0Z')
  } else {
    const dx = k === 'XOR' ? 6 : 0
    body =
      path('M0 8H' + (3.4 + dx) + ' M0 24H' + (3.4 + dx)) +
      '<g transform="translate(' +
      dx +
      ' 0)">' +
      path('M0 0H12A32 32 0 0 1 40 16A32 32 0 0 1 12 32H0A32 32 0 0 0 0 0Z') +
      '</g>'
    if (dx) body += path('M0 0A32 32 0 0 1 0 32')
  }
  if (['NOT', 'NAND', 'NOR'].includes(k))
    body +=
      '<circle cx="' +
      (r.w - 3) +
      '" cy="16" r="3" fill="white" stroke="' +
      ink +
      '"/>'
  return (
    '<g id="node-' +
    n.id +
    '" data-gate="' +
    k +
    '" transform="translate(' +
    r.x +
    ' ' +
    r.y +
    ')"><title>' +
    esc(n.id + ' / ' + n.label + (n.select ? ' / ' + n.select.meaning : '')) +
    '</title>' +
    body +
    '</g>'
  )
}
