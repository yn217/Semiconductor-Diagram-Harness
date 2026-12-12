// Fixture authoring only. No coordinates, routing, validators or renderer.
import { writeFileSync } from 'node:fs'
export function design(id, title, freq = 1000) {
  const modules = [],
    ops = {},
    root = 'samples/results/' + id + '/'
  function module(name, label) {
    const m = {
      id: name,
      name: label,
      ports: [],
      instances: [],
      nets: [],
      groups: [],
    }
    modules.push(m)
    const ports = new Map([['@', m.ports]])
    function node(id, type, label, detail) {
      const n = { id, type, label, ports: [] }
      if (detail) n.detail = detail
      if (type === 'register') n.clock_domain = 'core'
      if (type === 'fifo') n.timing = 'variable'
      if (type.startsWith('/')) {
        n.type = 'module'
        n.module_ref = type.slice(1)
      }
      m.instances.push(n)
      ports.set(id, n.ports)
      return n
    }
    function net(id, w, from, to, kind = 'data') {
      function pin(s, out) {
        const [n, p = id] = s.split('.')
        const dir = (n === '@') !== out ? 'out' : 'in'
        ports.get(n).push({ id: p, direction: dir, kind, width_bits: w })
        return { instance_id: n === '@' ? null : n, port_id: p }
      }
      const n = {
        id,
        kind,
        payload_width_bits: w,
        physical_width_bits: w,
        source: pin(from, true),
        sinks: to.split(' ').map((s) => pin(s, false)),
      }
      if (kind !== 'control')
        Object.assign(n, {
          clock_frequency_mhz: freq,
          transfers_per_cycle: 1,
          parallel_channels: 1,
        })
      m.nets.push(n)
      return n
    }
    function group(id, label, members) {
      m.groups.push({
        id,
        parent_module_id: name,
        label,
        member_ids: members.split(' '),
        reason: label,
      })
    }
    function op(label, ...steps) {
      ops[(name === id ? '' : name + '/') + label] = steps.map((s) =>
        s.split('|'),
      )
    }
    return { node, net, group, op }
  }
  function save() {
    const c = {
      schema_version: '0.1',
      revision: id + '-1',
      source: 'samples/results/' + id + '/spec.md',
      assumptions: [
        title,
        'Synthetic design, constraints in spec.md. Peak widths include packet metadata.',
      ],
      top_module_id: id,
      modules,
    }
    for (const [file, data] of Object.entries({ circuit: c, operations: ops }))
      writeFileSync(root + file + '.json', JSON.stringify(data, null, 2) + '\n')
    const inventory = [
      '# ' + title,
      '',
      '|定義|資源ID|種別または子定義|表示名|属性|',
      '|---|---|---|---|---|',
    ]
    const edges = ['scope,net,kind,bits,from,to']
    for (const m of modules) {
      for (const n of m.instances)
        inventory.push(
          '|' +
            [m.id, n.id, n.module_ref ?? n.type, n.label, n.detail ?? ''].join(
              '|',
            ) +
            '|',
        )
      const fmt = (p) => (p.instance_id ?? '@') + '.' + p.port_id
      for (const n of m.nets)
        for (const t of n.sinks)
          edges.push(
            [
              m.id,
              n.id,
              n.kind,
              n.physical_width_bits,
              fmt(n.source),
              fmt(t),
            ].join(','),
          )
    }
    writeFileSync(root + 'inventory.md', inventory.join('\n') + '\n')
    writeFileSync(root + 'connections.csv', edges.join('\n') + '\n')
  }
  return { module, save }
}
