// Source-authored structural obligations. Never infer a grant from a data edge.
export function verifyLinks(circuit, spec) {
  if (spec.revision !== circuit.revision || !spec.source || !spec.groups?.length)
    throw Error('missing or stale semantic evidence')
  const groups = []
  for (const { role, module, links, registers = [] } of spec.groups) {
    const m = circuit.modules.find(x => x.id === module)
    if (!role || !m || !links?.length) throw Error('invalid semantic group ' + role)
    for (const id of registers)
      if (!m.instances.some(i => i.id === id && i.type === 'register'))
        throw Error(role + ' missing register ' + id)
    for (const [id, kind, bits, source, ...sinks] of links) {
      const n = m.nets.find(x => x.id === id)
      const endpoint = (p, drive) => {
        const boundary = p.instance_id === null
        const owner = boundary ? m : m.instances.find(i => i.id === p.instance_id)
        const port = owner?.ports.find(v => v.id === p.port_id)
        if (!port || port.kind !== kind || port.width_bits !== bits ||
            port.direction !== (drive === boundary ? 'in' : 'out'))
          throw Error(role + ' invalid port on ' + id)
        return (p.instance_id ?? '@') + '.' + p.port_id
      }
      if (!n || n.kind !== kind || n.physical_width_bits !== bits ||
          endpoint(n.source, true) !== source || !sinks.length ||
          JSON.stringify(n.sinks.map(p => endpoint(p, false)).sort()) !== JSON.stringify(sinks.sort()))
        throw Error(role + ' semantic mismatch ' + module + '/' + id)
    }
    groups.push({ role, module, registers, nets: links.map(l => l[0]) })
  }
  return { scope: 'declared structural links only', source: spec.source, groups }
}
