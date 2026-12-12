import { mkdirSync, writeFileSync } from 'node:fs'
import { json } from '../harness/model.js'
const top = {
  id: 'readFabric',
  name: 'Read fabric   /   Two SRAM banks',
  ports: [],
  instances: [],
  nets: [],
  groups: [],
}
function node(id, type, label, detail) {
  top.instances.push({ id, type, label, detail, ports: [] })
}
node('bank0', 'memory', 'SRAM 0', '512 x 576  1R')
node('bank1', 'memory', 'SRAM 1', '512 x 576  1R')
node('mux', 'switch', 'Read MUX', '2 to 1')
node('cdc', 'fifo', 'Async FIFO', '576 x 8')
node('host', 'interface', 'Host RX', '576 bit')
function bus(id, a, b, mhz, efficiency, required, cycles) {
  function terminal(instance_id, direction) {
    const port_id = direction + '_' + id
    top.instances
      .find((n) => n.id === instance_id)
      .ports.push({ id: port_id, direction, width_bits: 576, kind: 'data' })
    return { instance_id, port_id }
  }
  top.nets.push({
    id,
    kind: 'data',
    source: terminal(a, 'out'),
    sinks: [terminal(b, 'in')],
    payload_width_bits: 512,
    physical_width_bits: 576,
    clock_frequency_mhz: mhz,
    efficiency,
    parallel_channels: 1,
    transfers_per_cycle: 1,
    required_GBps: required,
    latency_cycles: cycles,
  })
}
bus('read0', 'bank0', 'mux', 2000, 0.8, 48, 1)
bus('read1', 'bank1', 'mux', 2000, 0.8, 48, 1)
bus('shared', 'mux', 'cdc', 2000, 0.6, 64, 1)
bus('hostData', 'cdc', 'host', 1500, 0.8, 64, 2)
top.groups.push({
  id: 'storage',
  parent_module_id: top.id,
  label: 'Operand banks',
  member_ids: ['bank0', 'bank1'],
  reason: 'Independent source banks',
})
const circuit = {
  schema_version: '0.1',
  revision: 'memory1',
  source: 'Synthetic architecture example / docs 02',
  assumptions: [
    'All frequencies, utilization factors and transfer cycles are assumptions. Each beat carries 512 payload bits and 64 check bits.',
    'The 64 GB/s sustained output requirement is distinct from the simultaneous 96 GB/s input scenario.',
    'FIFO internal CDC delay and arbitration are not included in transfer cycles.',
  ],
  top_module_id: top.id,
  modules: [top],
}
const placement = {
  schema_version: '0.1',
  circuit_revision: circuit.revision,
  id: 'logical',
  auto: true,
  centers: {
    bank0: [0, 0],
    bank1: [0, 120],
    mux: [180, 60],
    cdc: [335, 60],
    host: [480, 60],
  },
  pins: {
    'mux.in_read0': { side: 'left', offset: -12 },
    'mux.in_read1': { side: 'left', offset: 12 },
  },
  via: {},
}
const loc = (x, y, orientation = 'R0') => ({ x, y, orientation })
const analysis = {
  schema_version: '0.1',
  circuit_revision: circuit.revision,
  module_id: top.id,
  source: 'Synthetic floorplan study',
  assumptions: [
    'Sustained payload demands, no compression. Placement coordinates are hypothetical. Net transfer delays exclude queueing and logic.',
  ],
  merges: ['simultaneous', 'exclusive'].map((concurrency) => ({
    id: concurrency,
    instance_id: 'mux',
    inputs: ['read0', 'read1'],
    output: 'shared',
    concurrency,
    reason:
      concurrency === 'exclusive'
        ? 'Only one bank is active.'
        : 'Both banks continuously request 48 GB/s.',
  })),
  physical: {
    units: 'mm',
    die: { w: 12, h: 6 },
    keepouts: [{ x: 6.5, y: 0.25, w: 1.5, h: 0.5 }],
    technology: {
      source: 'Illustrative assumption from docs/02 PHY-005',
      model_version: 'linear-1',
      pvt: null,
      unknown_reason: 'No PDK or corner supplied.',
      metal: 'unspecified',
      wire_ps_per_mm: 180,
      overhead_ps: 180,
    },
    macros: [
      ...[0, 1].map((i) => ({
        id: 'bank' + i,
        w: 1,
        h: 1,
        halo: 0.1,
        orientations: ['R0', 'MY'],
        pins: { ['out_read' + i]: [1, 0.5] },
        clock_domain: 'core',
      })),
      {
        id: 'mux',
        w: 1,
        h: 3,
        halo: 0.1,
        orientations: ['R0'],
        fixed: loc(6.5, 1.5),
        pins: { in_read0: [0, 0.5], in_read1: [0, 2.5], out_shared: [1, 1.5] },
        clock_domain: 'core',
      },
      {
        id: 'cdc',
        w: 1,
        h: 1.5,
        halo: 0.1,
        orientations: ['R0'],
        fixed: loc(8.5, 2.25),
        pins: { in_shared: [0, 0.75], out_hostData: [1, 0.75] },
        pin_clocks: { in_shared: 'core', out_hostData: 'host' },
      },
      {
        id: 'host',
        w: 1,
        h: 1,
        halo: 0.1,
        orientations: ['R0'],
        fixed: loc(10.5, 2.5),
        pins: { in_hostData: [0, 0.5] },
        clock_domain: 'host',
      },
    ],
    layouts: [
      {
        id: 'central',
        locations: { bank0: loc(0.5, 1.5), bank1: loc(0.5, 3.5) },
        via: {},
      },
      {
        id: 'local',
        locations: { bank0: loc(4.5, 1.5), bank1: loc(4.5, 3.5) },
        via: {},
      },
      {
        id: 'mirrored',
        locations: { bank0: loc(4.5, 1.5, 'MY'), bank1: loc(4.5, 3.5, 'MY') },
        via: {
          'read0/mux.in_read0': [
            [4, 2],
            [4, 1],
            [6, 1],
            [6, 2],
          ],
          'read1/mux.in_read1': [
            [4, 4],
            [4, 5],
            [6, 5],
            [6, 4],
          ],
        },
      },
    ],
  },
}
const ops = {
  Read0: [
    ['read0', 'Select bank 0'],
    ['shared', 'Accept selected data'],
    ['hostData', 'Transfer in host clock domain'],
  ],
}
const dir = new URL('memory/', import.meta.url)
mkdirSync(dir, { recursive: true })
for (const [name, v] of Object.entries({
  circuit,
  placement,
  analysis,
  operations: ops,
}))
  writeFileSync(new URL(name + '.json', dir), json(v))
