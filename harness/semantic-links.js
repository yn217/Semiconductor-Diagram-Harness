import { elaborate } from './occurrences.js'

// Source-authored structural obligations. Never infer a grant from a data edge.
export function verifyLinks(circuit, spec) {
  if (spec.revision !== circuit.revision || !spec.source || !spec.groups?.length)
    throw Error('missing or stale semantic evidence')
  const groups = []
  for (const { role, module, links, resources = {}, registers = [] } of spec.groups) {
    const m = circuit.modules.find(x => x.id === module)
    if (!role || !m || !links?.length) throw Error('invalid semantic group ' + role)
    for (const [id, expected] of Object.entries(resources)) {
      const instance = m.instances.find(i => i.id === id)
      if (!instance || [instance.type, instance.module_ref].filter(Boolean).join(':') !== expected)
        throw Error(role + ' unexpected resource ' + id)
    }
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
    groups.push({ role, module, resources, registers, nets: links.map(l => l[0]) })
  }
  return { scope: 'declared structural links only', source: spec.source, groups, state_dependencies: dependencies(circuit, spec.states ?? []) }
}

// A role comes from the design description. The endpoints and every segment
// come from the elaborated circuit, including hidden controls across hierarchy.
function dependencies(circuit, states) {
  if (!states.length) return []
  const graph = elaborate(circuit)
  const paths = new Map()
  for (const p of graph.paths) {
    for (const [end, direction] of [[p.source, 'out'], [p.sink, 'in']]) {
      const key = end.instance_id + '.' + end.port_id + '/' + direction
      if (!paths.has(key)) paths.set(key, [])
      paths.get(key).push(p)
    }
  }
  const result = []
  for (const { module, resource, stores, ports, evidence } of states) {
    const owners = graph.modules.filter(m => m.definition === module)
    if (!owners.length || !stores || !evidence || !ports?.length)
      throw Error('incomplete state evidence ' + resource)
    for (const owner of owners) {
      const id = owner.path + '/' + resource
      const dependencies = ports.map(([port, direction, role]) => {
        const links = paths.get(id + '.' + port + '/' + direction)
        if (!role || !links) throw Error('unresolved state port ' + id + '.' + port)
        return { port, direction, role, links }
      })
      result.push({ id, stores, evidence, dependencies })
    }
  }
  return result
}
