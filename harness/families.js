// Net families for colour coding (design decision D06, user decision
// 2026-12-13). A family is the set of visible nets with the same source
// class and sink class, where an instance of a repeated definition (2+
// instances with one module_ref) counts as that definition and any other
// instance as itself (e.g. fill -> Bank x4). Families of 2+ nets get a
// colour, largest first, at most PALETTE.length; colours are used only when
// 2+ families qualify. Colour never carries meaning alone: the legend names
// each family and the bit-width label stays on every wire.
import { visible } from './model.js'

// Dark hues readable on white, distinct from the ink (#20344a) and the
// operation accent (#c54b09).
// Muted (lower saturation) after the second 2026-12-13 review.
export const PALETTE = ['#3b6e9c', '#4d7c47', '#77588f', '#3c7c80', '#96506d', '#7a6250']

export function netFamilies(top) {
  if (top.render?.color === 'mono') return { colors: new Map(), legend: [] }
  const refs = new Map()
  for (const n of top.instances) if (n.module_ref) refs.set(n.module_ref, (refs.get(n.module_ref) ?? 0) + 1)
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const cls = (id) => {
    const n = inst.get(id)
    return n?.module_ref && refs.get(n.module_ref) >= 2 ? { id: n.module_ref, label: n.module_ref, repeated: true } : { id, label: n?.label ?? id, repeated: false }
  }
  const fam = new Map()
  for (const net of top.nets.filter(visible)) {
    // An indexed bundle (view.js, IFB-007) is one function by construction:
    // one hub, every member of one array, one width and direction. Its trunk,
    // taps and heads share one colour.
    if (net.indexed) {
      const hub = inst.get(net.source.instance_id)
      const ref = inst.get(net.sinks[0].instance_id)?.module_ref ?? 'array'
      const label = (net.flow === 'reverse' ? ref + ' → ' + hub.label : hub.label + ' → ' + ref) + ' (' + net.sinks.length + ' × ' + net.channel_width_bits + 'b)'
      fam.set(net.id, { key: net.id, label, nets: [net.id], size: net.sinks.length, widths: new Set(), indexed: true })
      continue
    }
    if (net.kind === 'bundle') continue
    const a = cls(net.source.instance_id)
    const sinks = [...new Set(net.sinks.map((s) => cls(s.instance_id).id))]
    if (sinks.length !== 1) continue
    const b = cls(net.sinks[0].instance_id)
    if (!a.repeated && !b.repeated) continue // only families touching an array
    const k = a.id + '>' + b.id
    if (!fam.has(k)) fam.set(k, { key: k, label: a.label + ' \u2192 ' + b.label, nets: [], widths: new Set() })
    fam.get(k).nets.push(net.id)
    fam.get(k).widths.add(net.physical_width_bits)
  }
  const size = (f) => f.size ?? f.nets.length
  const list = [...fam.values()].filter((f) => size(f) >= 2).sort((a, b) => size(b) - size(a)).slice(0, PALETTE.length)
  if (list.length < 2) return { colors: new Map(), legend: [] }
  const colors = new Map()
  list.forEach((f, i) => {
    f.color = PALETTE[i]
    for (const id of f.nets) colors.set(id, f.color)
  })
  return { colors, legend: list.map((f) => ({ color: f.color, text: f.indexed ? f.label : f.label + ' (' + [...f.widths].join('/') + ' bit)' })) }
}
