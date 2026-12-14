// P2 smoke fixture: 4-lane streaming Softmax (two-pass, max-subtracted).
// Written by Claude to exercise the engine on reduction trees feeding back
// into parallel lanes; it is not an Astra independent-evaluation circuit.
// Widths, lane count and frequency are illustrative; no timing is claimed.
import { writeFileSync, mkdirSync } from 'node:fs'
const P = (id, direction, kind, w) => ({ id, direction, kind, width_bits: w })
const I = (id, type, label, detail, ports) => ({ id, type, label, ...(detail ? { detail } : {}), ports })
const N = (id, kind, w, src, sinks, mhz) => ({
  id, kind, payload_width_bits: w, physical_width_bits: w,
  source: { instance_id: src[0], port_id: src[1] },
  sinks: sinks.map(([i, p]) => ({ instance_id: i, port_id: p })),
  ...(mhz ? { clock_frequency_mhz: mhz, transfers_per_cycle: 1, parallel_channels: 1 } : {}),
})
const L = [0, 1, 2, 3]
const inst = [
  I('buf', 'memory', 'Score buffer', '64 x 4 x FP16', [P('in', 'in', 'data', 64), ...L.map((i) => P('x' + i, 'out', 'data', 16))]),
  I('mx01', 'compute', 'Max', '0,1', [P('a', 'in', 'data', 16), P('b', 'in', 'data', 16), P('y', 'out', 'data', 16)]),
  I('mx23', 'compute', 'Max', '2,3', [P('a', 'in', 'data', 16), P('b', 'in', 'data', 16), P('y', 'out', 'data', 16)]),
  I('mxr', 'compute', 'Max', 'running', [P('a', 'in', 'data', 16), P('b', 'in', 'data', 16), P('y', 'out', 'data', 16)]),
  I('mreg', 'register', 'Row max', 'FP16', [P('d', 'in', 'data', 16), P('q', 'out', 'data', 16)]),
  ...L.flatMap((i) => [
    I('sub' + i, 'compute', 'Subtract', 'x - max', [P('x', 'in', 'data', 16), P('m', 'in', 'data', 16), P('y', 'out', 'data', 16)]),
    I('exp' + i, 'compute', 'Exp', 'LUT + poly', [P('x', 'in', 'data', 16), P('y', 'out', 'data', 16)]),
    I('mul' + i, 'compute', 'Scale', 'e x 1/sum', [P('e', 'in', 'data', 16), P('r', 'in', 'data', 16), P('y', 'out', 'data', 16)]),
  ]),
  I('ad01', 'compute', 'Add', '0,1', [P('a', 'in', 'data', 16), P('b', 'in', 'data', 16), P('y', 'out', 'data', 16)]),
  I('ad23', 'compute', 'Add', '2,3', [P('a', 'in', 'data', 16), P('b', 'in', 'data', 16), P('y', 'out', 'data', 16)]),
  I('acc', 'compute', 'Accumulate', 'running sum', [P('a', 'in', 'data', 16), P('b', 'in', 'data', 16), P('y', 'out', 'data', 32)]),
  I('sreg', 'register', 'Row sum', 'FP32', [P('d', 'in', 'data', 32), P('q', 'out', 'data', 32)]),
  I('rcp', 'compute', 'Reciprocal', '1 / sum', [P('s', 'in', 'data', 32), P('r', 'out', 'data', 16)]),
]
const nets = [
  N('scores', 'data', 64, [null, 'scores'], [['buf', 'in']], 1000),
  N('x0', 'data', 16, ['buf', 'x0'], [['mx01', 'a'], ['sub0', 'x']]),
  N('x1', 'data', 16, ['buf', 'x1'], [['mx01', 'b'], ['sub1', 'x']]),
  N('x2', 'data', 16, ['buf', 'x2'], [['mx23', 'a'], ['sub2', 'x']]),
  N('x3', 'data', 16, ['buf', 'x3'], [['mx23', 'b'], ['sub3', 'x']]),
  N('m01', 'data', 16, ['mx01', 'y'], [['mxr', 'a']]),
  N('m23', 'data', 16, ['mx23', 'y'], [['mxr', 'b']]),
  N('mnext', 'data', 16, ['mxr', 'y'], [['mreg', 'd']]),
  N('max', 'data', 16, ['mreg', 'q'], L.map((i) => ['sub' + i, 'm'])),
  ...L.map((i) => N('d' + i, 'data', 16, ['sub' + i, 'y'], [['exp' + i, 'x']])),
  N('e0', 'data', 16, ['exp0', 'y'], [['ad01', 'a'], ['mul0', 'e']]),
  N('e1', 'data', 16, ['exp1', 'y'], [['ad01', 'b'], ['mul1', 'e']]),
  N('e2', 'data', 16, ['exp2', 'y'], [['ad23', 'a'], ['mul2', 'e']]),
  N('e3', 'data', 16, ['exp3', 'y'], [['ad23', 'b'], ['mul3', 'e']]),
  N('s01', 'data', 16, ['ad01', 'y'], [['acc', 'a']]),
  N('s23', 'data', 16, ['ad23', 'y'], [['acc', 'b']]),
  N('snext', 'data', 32, ['acc', 'y'], [['sreg', 'd']]),
  N('sum', 'data', 32, ['sreg', 'q'], [['rcp', 's']]),
  N('inv', 'data', 16, ['rcp', 'r'], L.map((i) => ['mul' + i, 'r'])),
  ...L.map((i) => N('p' + i, 'data', 16, ['mul' + i, 'y'], [[null, 'p' + i]], i === 0 ? 1000 : undefined)),
]
const circuit = {
  schema_version: '0.1',
  revision: 'softmax1',
  source: 'Synthetic P2 smoke fixture (Softmax) / Claude',
  assumptions: [
    'Illustrative: 4 lanes of FP16, row length 64, 1 GHz placeholder clock; no accuracy or timing is claimed.',
    'Two passes over the buffered row: pass 1 finds the row max, pass 2 forms exp(x - max), sums and scales.',
    'The running max and running sum registers are loaded and cleared by control (not drawn).',
  ],
  top_module_id: 'softmax',
  modules: [{
    id: 'softmax',
    name: 'Softmax   /   4 lanes, FP16',
    instances: inst,
    ports: [P('scores', 'in', 'data', 64), ...L.map((i) => P('p' + i, 'out', 'data', 16))],
    nets,
    groups: [
      { id: 'maxred', label: 'Max reduction', reason: 'Row maximum (pass 1)', member_ids: ['mx01', 'mx23', 'mxr', 'mreg'], parent_module_id: 'softmax' },
      { id: 'sumred', label: 'Sum reduction', reason: 'Sum of exponentials', member_ids: ['ad01', 'ad23', 'acc', 'sreg', 'rcp'], parent_module_id: 'softmax' },
    ],
  }],
}
mkdirSync('examples/softmax', { recursive: true })
writeFileSync('examples/softmax/circuit.json', JSON.stringify(circuit, null, 2) + '\n')
writeFileSync('examples/softmax/operations.json', JSON.stringify({
  Pass1: [['scores', 'Load row'], ['x0', 'Read lane values'], ['m01', 'Compare pairs'], ['max', 'Row maximum']],
  Pass2: [['d0', 'Subtract maximum'], ['e0', 'Exponential'], ['sum', 'Row sum'], ['inv', 'Reciprocal'], ['p0', 'Scaled output']],
}, null, 2) + '\n')
