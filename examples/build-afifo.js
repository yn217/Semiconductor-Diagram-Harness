// FC4 smoke fixture (docs/23): asynchronous FIFO with Gray-coded pointers and
// two-flop synchronisers. Written by Claude to exercise the harness engine; it
// is not an Astra independent-evaluation circuit. Widths and depth are
// illustrative; no timing is claimed (see assumptions).
import { writeFileSync } from 'node:fs'
const P = (id, direction, kind, w) => ({ id, direction, kind, width_bits: w })
const I = (id, type, label, detail, ports) => ({ id, type, label, ...(detail ? { detail } : {}), ports })
const N = (id, kind, w, src, sinks, mhz) => ({
  id, kind, payload_width_bits: w, physical_width_bits: w,
  source: { instance_id: src[0], port_id: src[1] },
  sinks: sinks.map(([i, p]) => ({ instance_id: i, port_id: p })),
  ...(mhz ? { clock_frequency_mhz: mhz, transfers_per_cycle: 1, parallel_channels: 1 } : {}),
})
const inst = [
  I('wptr', 'register', 'Write ptr', '5 bit bin', [P('next', 'in', 'data', 5), P('bin', 'out', 'data', 5)]),
  I('winc', 'compute', 'Increment', '+1', [P('bin', 'in', 'data', 5), P('next', 'out', 'data', 5)]),
  I('wgray', 'compute', 'Bin to Gray', null, [P('bin', 'in', 'data', 5), P('gray', 'out', 'data', 5)]),
  I('wgff', 'register', 'Gray FF W', '5 bit', [P('gray', 'in', 'data', 5), P('q', 'out', 'data', 5)]),
  I('ram', 'memory', 'FIFO RAM', '16 x 64  1W1R', [P('wdata', 'in', 'data', 64), P('waddr', 'in', 'address', 4), P('raddr', 'in', 'address', 4), P('rdata', 'out', 'data', 64)]),
  I('rs1', 'register', 'Sync FF 1', 'rclk', [P('d', 'in', 'data', 5), P('q', 'out', 'data', 5)]),
  I('rs2', 'register', 'Sync FF 2', 'rclk', [P('d', 'in', 'data', 5), P('q', 'out', 'data', 5)]),
  I('empty', 'compute', 'Empty compare', null, [P('wsync', 'in', 'data', 5), P('rgray', 'in', 'data', 5), P('empty', 'out', 'control', 1)]),
  I('rptr', 'register', 'Read ptr', '5 bit bin', [P('next', 'in', 'data', 5), P('bin', 'out', 'data', 5)]),
  I('rinc', 'compute', 'Increment', '+1', [P('bin', 'in', 'data', 5), P('next', 'out', 'data', 5)]),
  I('rgray', 'compute', 'Bin to Gray', null, [P('bin', 'in', 'data', 5), P('gray', 'out', 'data', 5)]),
  I('rgff', 'register', 'Gray FF R', '5 bit', [P('gray', 'in', 'data', 5), P('q', 'out', 'data', 5)]),
  I('ws1', 'register', 'Sync FF 1', 'wclk', [P('d', 'in', 'data', 5), P('q', 'out', 'data', 5)]),
  I('ws2', 'register', 'Sync FF 2', 'wclk', [P('d', 'in', 'data', 5), P('q', 'out', 'data', 5)]),
  I('full', 'compute', 'Full compare', null, [P('rsync', 'in', 'data', 5), P('wgray', 'in', 'data', 5), P('full', 'out', 'control', 1)]),
]
const nets = [
  N('wdata', 'data', 64, [null, 'wdata'], [['ram', 'wdata']], 800),
  N('wbin', 'data', 5, ['wptr', 'bin'], [['winc', 'bin'], ['wgray', 'bin']]),
  N('wnext', 'data', 5, ['winc', 'next'], [['wptr', 'next']]),
  N('wgr', 'data', 5, ['wgray', 'gray'], [['wgff', 'gray']]),
  N('wg', 'data', 5, ['wgff', 'q'], [['rs1', 'd'], ['full', 'wgray']]),
  N('wsa', 'data', 5, ['rs1', 'q'], [['rs2', 'd']]),
  N('wsync', 'data', 5, ['rs2', 'q'], [['empty', 'wsync']]),
  N('rbin', 'data', 5, ['rptr', 'bin'], [['rinc', 'bin'], ['rgray', 'bin']]),
  N('rnext', 'data', 5, ['rinc', 'next'], [['rptr', 'next']]),
  N('rgr', 'data', 5, ['rgray', 'gray'], [['rgff', 'gray']]),
  N('rg', 'data', 5, ['rgff', 'q'], [['ws1', 'd'], ['empty', 'rgray']]),
  N('rsa', 'data', 5, ['ws1', 'q'], [['ws2', 'd']]),
  N('rsync', 'data', 5, ['ws2', 'q'], [['full', 'rsync']]),
  N('rdata', 'data', 64, ['ram', 'rdata'], [[null, 'rdata']], 500),
  N('empty', 'control', 1, ['empty', 'empty'], [[null, 'empty']]),
  N('full', 'control', 1, ['full', 'full'], [[null, 'full']]),
]
// RAM addresses: the binary pointer's low bits (visible as address nets).
inst.find((i) => i.id === 'wptr').ports.push(P('addr', 'out', 'address', 4))
inst.find((i) => i.id === 'rptr').ports.push(P('addr', 'out', 'address', 4))
nets.push(N('waddr', 'address', 4, ['wptr', 'addr'], [['ram', 'waddr']]), N('raddr', 'address', 4, ['rptr', 'addr'], [['ram', 'raddr']]))
const circuit = {
  schema_version: '0.1',
  revision: 'afifo1',
  source: 'Synthetic FC4 smoke fixture (docs/23-flow-control-benchmark-spec.md) / Claude',
  assumptions: [
    'Illustrative: 16 entries x 64 bit, 5-bit pointers (one wrap bit). wclk 800 MHz, rclk 500 MHz are placeholders, not measured.',
    'Two-flop synchronisers in each direction; CDC MTBF, reset and clock relationship are not specified.',
    'Read and write increments are gated by push/pop and full/empty (control, not drawn).',
  ],
  top_module_id: 'afifo',
  modules: [{
    id: 'afifo',
    name: 'Async FIFO   /   16 x 64, Gray pointers',
    instances: inst,
    ports: [P('wdata', 'in', 'data', 64), P('rdata', 'out', 'data', 64), P('empty', 'out', 'control', 1), P('full', 'out', 'control', 1)],
    nets,
    groups: [
      { id: 'wdom', label: 'Write clock domain (wclk)', reason: 'Registers clocked by wclk', member_ids: ['wptr', 'winc', 'wgray', 'wgff', 'ws1', 'ws2', 'full'], parent_module_id: 'afifo' },
      { id: 'rdom', label: 'Read clock domain (rclk)', reason: 'Registers clocked by rclk', member_ids: ['rptr', 'rinc', 'rgray', 'rgff', 'rs1', 'rs2', 'empty'], parent_module_id: 'afifo' },
    ],
  }],
}
writeFileSync('examples/afifo/circuit.json', JSON.stringify(circuit, null, 2) + '\n')
writeFileSync('examples/afifo/operations.json', JSON.stringify({
  Write: [['wdata', 'Write entry'], ['wbin', 'Advance write pointer'], ['wg', 'Publish Gray pointer'], ['wsync', 'Synchronise into rclk']],
  Read: [['rdata', 'Read entry'], ['rbin', 'Advance read pointer'], ['rg', 'Publish Gray pointer'], ['rsync', 'Synchronise into wclk']],
}, null, 2) + '\n')
