import { check, key, visible, json } from './model.js'
import { pipelines } from './pipeline.js'

function portCheck(p, params, path) {
  if (p.width_parameter)
    check(
      Object.hasOwn(params, p.width_parameter) &&
        params[p.width_parameter] === p.width_bits,
      'parameter width ' + path + '.' + p.id,
    )
  if (p.bit_map)
    check(
      p.bit_map.length === p.width_bits && p.bit_map.every((v, i) => v === i),
      'unsupported bit mapping ' + path + '.' + p.id,
    )
}

// Preserve directed boundary bindings. A child input is driven by the parent,
// while a child output is driven by the internal net. No local name is global.
export function elaborate(circuit) {
  const defs = new Map(circuit.modules.map((m) => [m.id, m]))
  const modules = [],
    leaves = [],
    nets = [],
    bindings = [],
    drivers = new Map(),
    root = circuit.top_module_id
  function descend(path, parent, m, instance, depth, chain) {
    check(!chain.includes(m.id), 'recursive definition ' + m.id)
    check(modules.length + leaves.length < 100000, 'occurrence expansion limit')
    const parameters = instance?.parameters ?? {}
    const item = {
      path,
      parent,
      depth,
      definition: m.id,
      generate_index: instance?.generate_index ?? null,
      parameters,
      black_box: !!m.black_box,
      ports: m.ports,
      count: 0,
    }
    modules.push(item)
    const netsAt = new Map()
    function endpoint(e) {
      return {
        instance_id: e.instance_id === null ? path : path + '/' + e.instance_id,
        port_id: e.port_id,
      }
    }
    for (const n of m.nets) {
      const net = {
        id: path + '/' + n.id,
        scope: path,
        kind: n.kind,
        physical_width_bits: n.physical_width_bits,
        source: endpoint(n.source),
        sinks: n.sinks.map(endpoint),
      }
      nets.push(net)
      for (const e of [n.source, ...n.sinks]) netsAt.set(key(e), net.id)
      for (const e of net.sinks) {
        check(!drivers.has(key(e)), 'multiple drivers ' + key(e))
        drivers.set(key(e), net)
      }
    }
    for (const p of m.ports) portCheck(p, parameters, path)
    for (const n of m.instances) {
      const id = path + '/' + n.id
      for (const p of n.ports) portCheck(p, n.parameters ?? {}, id)
      if (!n.module_ref) {
        leaves.push({
          ...n,
          id,
          parent: path,
          depth: depth + 1,
          definition: m.id,
        })
        item.count++
        continue
      }
      const def = defs.get(n.module_ref)
      const child = descend(id, path, def, n, depth + 1, [...chain, m.id])
      item.count += child.item.count
      for (const p of n.ports) {
        const inner = def.ports.find((port) => p.id === port.id)
        const out = netsAt.get(n.id + '.' + p.id),
          inside = child.netsAt.get('@.' + p.id)
        check(
          inner &&
            p.width_bits === inner.width_bits &&
            p.direction === inner.direction &&
            p.kind === inner.kind &&
            !!p.signed === !!inner.signed &&
            out &&
            (inside || def.black_box),
          'invalid binding ' + id + '.' + p.id,
        )
        bindings.push({
          port: id + '.' + p.id,
          parent_net: out,
          child_net: inside ?? null,
          direction: p.direction,
          kind: p.kind,
          width: p.width_bits,
          signed: p.signed ?? false,
          bits: [p.width_bits - 1, 0],
        })
      }
    }
    return { item, netsAt }
  }
  descend(root, null, defs.get(root), null, 0, [])
  const terminals = new Set([
    root,
    ...leaves.map((n) => n.id),
    ...modules.filter((m) => m.black_box).map((m) => m.path),
  ])
  const paths = []
  function resolve(to) {
    const trace = [],
      visited = new Set()
    let pin = to
    do {
      const net = drivers.get(key(pin))
      check(
        net && !visited.has(net.id),
        'broken or cyclic boundary ' + key(pin),
      )
      visited.add(net.id)
      trace.push(net.id)
      pin = net.source
    } while (!terminals.has(pin.instance_id))
    paths.push({
      source: pin,
      sink: to,
      segments: trace.reverse(),
      kind: drivers.get(key(to)).kind,
      width: drivers.get(key(to)).physical_width_bits,
    })
  }
  for (const net of nets)
    for (const e of net.sinks) if (terminals.has(e.instance_id)) resolve(e)
  const max_depth = Math.max(
    0,
    ...leaves.map((n) => n.depth),
    ...modules.map((n) => n.depth),
  )
  return { root, modules, leaves, nets, bindings, paths, max_depth }
}

export function comparisons(graph, specs) {
  const ids = new Set()
  const logical = graph.paths.filter(visible).map((p, i) => ({
    id: 'link' + i,
    kind: p.kind,
    source: p.source,
    sinks: [p.sink],
    segments: p.segments,
  }))
  const byId = new Map(logical.map((n) => [n.id, n]))
  return specs.map(({ inputs, ...spec }) => {
    check(
      !ids.has(spec.id) && new Set(inputs).size === inputs.length,
      'duplicate comparison or input ' + spec.id,
    )
    ids.add(spec.id)
    check(
      inputs.length === spec.launch_ports.length &&
        graph.modules.some((m) => m.path === spec.through),
      'invalid path contract ' + spec.id,
    )
    const nets = logical.filter(
      (n) =>
        n.sinks[0].instance_id !== spec.end ||
        inputs.includes(n.sinks[0].port_id),
    )
    check(
      nets.filter((n) => n.sinks[0].instance_id === spec.end).length ===
        inputs.length,
      'missing comparison input ' + spec.id,
    )
    const [report] = pipelines({
      id: graph.root,
      instances: graph.leaves,
      nets,
      pipelines: [spec],
    })
    for (const p of report.paths) {
      p.launch_port = byId.get(p.nets[0]).source.port_id
      p.nets = p.nets.flatMap((id) => byId.get(id).segments)
      if (!p.reasons.length)
        check(
          p.launch_port === spec.launch_ports[inputs.indexOf(p.port)] &&
            p.nets.some((id) => id.startsWith(spec.through + '/')) &&
            p.ff.every((id) => id.startsWith(spec.through + '/')),
          'wrong occurrence ' + spec.id + ' ' + p.port,
        )
    }
    return report
  })
}

export function occurrenceFiles(circuit, files) {
  const graph = elaborate(circuit)
  graph.comparisons = comparisons(graph, circuit.expansion.comparisons)
  files['occurrences.json'] = json(graph)
  return graph
}
