import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const instances = []
const nets = []
const pipelines = []
const groups = []
const p = (id, direction, width_bits, kind = 'data') => ({ id, direction, width_bits, kind })
const add = (id, type, label, ports, extra = {}) => instances.push({ id, type, label, ports, ...extra })
const net = (id, width, source, sinks, kind = 'data') => nets.push({
  id, kind, physical_width_bits: width, payload_width_bits: width,
  source: { instance_id: source[0], port_id: source[1] },
  sinks: sinks.map(([instance_id, port_id]) => ({ instance_id, port_id })),
})

const launchPorts = []
for (let i = 0; i < 8; i++) launchPorts.push(p(`a${i}`, 'out', 1), p(`b${i}`, 'out', 1))
launchPorts.push(p('op0', 'out', 1, 'control'), p('op1', 'out', 1, 'control'))
add('Launch', 'interface', 'Input / operation controls', launchPorts)
const sinkPorts = Array.from({ length: 8 }, (_, i) => p(`y${i}`, 'in', 1))
add('Sink', 'interface', 'Result bits', sinkPorts)

for (let bit = 0; bit < 8; bit++) {
  const slice = []
  const ff = (id, label) => {
    add(id, 'register', label, [p('d', 'in', 1), p('q', 'out', 1)], { gate: 'DFF', clock_domain: 'core' })
    slice.push(id)
  }
  ff(`a_ff${bit}`, `A[${bit}] stage 0`)
  ff(`b_ff${bit}`, `B[${bit}] stage 0`)
  const gate = (id, name, op, inputIds) => {
    const ports = inputIds.map((_, idx) => p(op === 'NOT' ? 'd' : String.fromCharCode(97 + idx), 'in', 1))
    ports.push(p('q', 'out', 1))
    add(id, 'compute', `${name}[${bit}]`, ports, { gate: op })
    slice.push(id)
  }
  gate(`and${bit}`, 'AND', 'AND', ['a','b'])
  gate(`or${bit}`, 'OR', 'OR', ['a','b'])
  gate(`xor${bit}`, 'XOR', 'XOR', ['a','b'])
  gate(`not${bit}`, 'NOT A', 'NOT', ['a'])
  for (const source of ['and','or','xor','not']) ff(`${source}_ff${bit}`, `${source.toUpperCase()}[${bit}] stage 1`)
  const mux = (id, name, signal, one, zero) => {
    add(id, 'switch', `${name}[${bit}]`, [p('sel', 'in', 1, 'control'), p('one', 'in', 1), p('zero', 'in', 1), p('q', 'out', 1)], {
      gate: 'SEL', select: { signal, meaning: signal === 'op0_control' ? '1 selects OR / NOT; 0 selects AND / XOR' : '1 selects XOR / NOT group; 0 selects AND / OR group', one: 'one', zero: 'zero' },
    })
    slice.push(id)
  }
  mux(`muxlo${bit}`, 'low op select', 'op0_control', `or_ff${bit}`, `and_ff${bit}`)
  mux(`muxhi${bit}`, 'high op select', 'op0_control', `not_ff${bit}`, `xor_ff${bit}`)
  mux(`muxfinal${bit}`, 'operation group select', 'op1_control', `muxhi${bit}`, `muxlo${bit}`)
  ff(`y_ff${bit}`, `Y[${bit}] stage 2`)
  groups.push({ id: `slice${bit}`, label: `Bit slice ${bit}`, parent_module_id: 'alu8', member_ids: slice, reason: 'Replicated one-bit Boolean datapath and pipeline registers' })

  net(`a_in${bit}`, 1, ['Launch', `a${bit}`], [[`a_ff${bit}`, 'd']])
  net(`b_in${bit}`, 1, ['Launch', `b${bit}`], [[`b_ff${bit}`, 'd']])
  net(`a_q${bit}`, 1, [`a_ff${bit}`, 'q'], [['and'+bit, 'a'], ['or'+bit, 'a'], ['xor'+bit, 'a'], ['not'+bit, 'd']])
  net(`b_q${bit}`, 1, [`b_ff${bit}`, 'q'], [['and'+bit, 'b'], ['or'+bit, 'b'], ['xor'+bit, 'b']])
  for (const [op, ffid] of [['and','and'], ['or','or'], ['xor','xor'], ['not','not']]) net(`${op}_d${bit}`, 1, [`${op}${bit}`, 'q'], [[`${ffid}_ff${bit}`, 'd']])
  net(`and_q${bit}`, 1, [`and_ff${bit}`, 'q'], [[`muxlo${bit}`, 'zero']])
  net(`or_q${bit}`, 1, [`or_ff${bit}`, 'q'], [[`muxlo${bit}`, 'one']])
  net(`xor_q${bit}`, 1, [`xor_ff${bit}`, 'q'], [[`muxhi${bit}`, 'zero']])
  net(`not_q${bit}`, 1, [`not_ff${bit}`, 'q'], [[`muxhi${bit}`, 'one']])
  net(`lo_q${bit}`, 1, [`muxlo${bit}`, 'q'], [[`muxfinal${bit}`, 'zero']])
  net(`hi_q${bit}`, 1, [`muxhi${bit}`, 'q'], [[`muxfinal${bit}`, 'one']])
  net(`y_d${bit}`, 1, [`muxfinal${bit}`, 'q'], [[`y_ff${bit}`, 'd']])
  net(`y_out${bit}`, 1, [`y_ff${bit}`, 'q'], [['Sink', `y${bit}`]])
  pipelines.push({ id: `latency_bit${bit}`, start: 'Launch', end: `muxfinal${bit}`, clock_domain: 'core', condition: 'Synchronous reset inactive; operation controls sampled with data', transaction: `Bit slice ${bit} candidate paths to final operation select`, expected: 2 })
}

for (const op of ['op0','op1']) {
  net(`${op}_control`, 1, ['Launch', op], Array.from({ length: 8 }, (_, bit) => [`${op === 'op0' ? 'muxlo'+bit : 'muxfinal'+bit}`, 'sel']).concat(op === 'op0' ? Array.from({ length: 8 }, (_, bit) => [`muxhi${bit}`, 'sel']) : []), 'control')
}

const circuit = {
  schema_version: '0.1', revision: 'gate-simd8-v1', source: 'Synthetic 8-bit bit-sliced logic pipeline evaluation fixture; not RTL verified',
  assumptions: ['8 explicit one-bit slices form one 8-bit logical word; slice index is the bit position.', 'Each slice computes AND, OR, XOR, and NOT A in parallel, registers all four candidates, selects one result through two MUX levels, and captures the output.', 'Three data-register boundaries: input A/B capture, Boolean result capture, and selected output capture. Operation controls are external and stable for the transaction.', 'Positive-edge core clock; no reset port and no clock-enable. Pipeline contents are undefined after power-up; consumer must ignore output until the pipeline is primed with valid inputs.', 'Truth-table select: op1=0 selects AND/OR group, op1=1 selects XOR/NOT group; op0=0 selects AND or XOR, op0=1 selects OR or NOT.', 'All logic is bitwise and slices are independent; cross-bit carry/shift logic is intentionally absent. This is a gate-level layout probe, not a general ALU.'],
  top_module_id: 'alu8', modules: [{ id: 'alu8', name: '8-bit bit-sliced Boolean pipeline', instances, ports: [], nets, groups, pipelines }],
}
fs.writeFileSync(path.join(dir, 'circuit.json'), JSON.stringify(circuit, null, 2) + '\n')
const stages = {
  'Capture inputs': [Array.from({ length: 8 }, (_, bit) => `a_in${bit} b_in${bit}`).join(' '), 'A/B bit inputs'],
  'Evaluate bit slices': [Array.from({ length: 8 }, (_, bit) => `a_q${bit} b_q${bit}`).join(' '), 'Replicated Boolean gate inputs'],
  'Register logic candidates': [Array.from({ length: 8 }, (_, bit) => `and_d${bit} or_d${bit} xor_d${bit} not_d${bit}`).join(' '), 'Parallel candidate results'],
  'Select operation': [Array.from({ length: 8 }, (_, bit) => `and_q${bit} or_q${bit} xor_q${bit} not_q${bit} lo_q${bit} hi_q${bit}`).join(' '), 'Registered op selection through two MUX levels'],
  'Capture outputs': [Array.from({ length: 8 }, (_, bit) => `y_d${bit} y_out${bit}`).join(' '), 'Stage 2 registered result'],
}
fs.writeFileSync(path.join(dir, 'operations.json'), JSON.stringify(stages, null, 2) + '\n')
console.log(JSON.stringify({ instances: instances.length, nets: nets.length, groups: groups.length, pipelines: pipelines.length, by_type: Object.fromEntries([...new Set(instances.map(x => x.type))].map(t => [t, instances.filter(i => i.type === t).length])) }))
