import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const out = path.dirname(fileURLToPath(import.meta.url))
const instances = []
const nets = []
const widths = new Map()
const port = (id, direction, width_bits, kind = 'data') => ({ id, direction, width_bits, kind })
const add = (id, label, type, ports, detail = '') => instances.push({ id, label, type, ports, ...(detail ? { detail } : {}) })
const net = (id, width, source, sinks, kind = 'data') => {
  nets.push({ id, kind, physical_width_bits: width, payload_width_bits: width, source: { instance_id: source[0], port_id: source[1] }, sinks: sinks.map(([instance_id, port_id]) => ({ instance_id, port_id })) })
  widths.set(id, width)
}

add('coeff', 'Weight register', 'register', [port('d', 'in', 16), port('q', 'out', 16)])
add('scheduler', 'Lane / accumulator control', 'register', [port('lane_enable', 'out', 1, 'control'), port('acc_clear', 'out', 1, 'control'), port('bank_sel', 'out', 1, 'control')])
for (let i = 0; i < 8; i++) {
  add(`act${i}`, `Activation SRAM ${i}`, 'memory', [port('q', 'out', 16)], 'local operand store')
  add(`resid${i}`, `Residual SRAM ${i}`, 'memory', [port('q', 'out', 16)], 'local operand store')
  add(`opmux${i}`, `Operand MUX ${i}`, 'switch', [port('a', 'in', 16), port('b', 'in', 16), port('q', 'out', 16), port('sel', 'in', 1, 'control')])
  add(`mul${i}`, `Signed MUL ${i}`, 'compute', [port('operand', 'in', 16), port('weight', 'in', 16), port('enable', 'in', 1, 'control'), port('q', 'out', 32)], '16 x 16 -> 32, 2-stage pipeline')
  add(`prod${i}`, `Product FF ${i}`, 'register', [port('d', 'in', 32), port('q', 'out', 32)])
  add(`accadd${i}`, `Accumulator ADD ${i}`, 'compute', [port('product', 'in', 32), port('feedback', 'in', 40), port('q', 'out', 40)], 'signed extend + accumulate')
  add(`acc${i}`, `Accumulator FF ${i}`, 'register', [port('d', 'in', 40), port('q', 'out', 40), port('clear', 'in', 1, 'control')])
  net(`act${i}`, 16, [`act${i}`, 'q'], [[`opmux${i}`, 'a']])
  net(`resid${i}`, 16, [`resid${i}`, 'q'], [[`opmux${i}`, 'b']])
  net(`operand${i}`, 16, [`opmux${i}`, 'q'], [[`mul${i}`, 'operand']])
  net(`product${i}`, 32, [`mul${i}`, 'q'], [[`prod${i}`, 'd']])
  net(`product_q${i}`, 32, [`prod${i}`, 'q'], [[`accadd${i}`, 'product']])
  net(`acc_next${i}`, 40, [`accadd${i}`, 'q'], [[`acc${i}`, 'd']])
  net(`acc_feedback${i}`, 40, [`acc${i}`, 'q'], [[`accadd${i}`, 'feedback'], [`reduce_l0_${i >> 1}`, i % 2 ? 'b' : 'a']])
}
net('weight_broadcast', 16, ['coeff', 'q'], Array.from({ length: 8 }, (_, i) => [`mul${i}`, 'weight']))
net('lane_enable', 1, ['scheduler', 'lane_enable'], Array.from({ length: 8 }, (_, i) => [`mul${i}`, 'enable']), 'control')
net('bank_select', 1, ['scheduler', 'bank_sel'], Array.from({ length: 8 }, (_, i) => [`opmux${i}`, 'sel']), 'control')
net('acc_clear', 1, ['scheduler', 'acc_clear'], Array.from({ length: 8 }, (_, i) => [`acc${i}`, 'clear']), 'control')

// Balanced reduction: 8 x 40 -> 4 x 41 -> 2 x 42 -> 1 x 43.
for (let i = 0; i < 4; i++) add(`reduce_l0_${i}`, `Pair sum ${i}`, 'compute', [port('a', 'in', 40), port('b', 'in', 40), port('q', 'out', 41)], '40+40 -> 41')
for (let i = 0; i < 2; i++) add(`reduce_l1_${i}`, `Group sum ${i}`, 'compute', [port('a', 'in', 41), port('b', 'in', 41), port('q', 'out', 42)], '41+41 -> 42')
add('reduce_l2', 'Final sum', 'compute', [port('a', 'in', 42), port('b', 'in', 42), port('q', 'out', 43)], '42+42 -> 43')
for (let i = 0; i < 4; i++) net(`partial_l0_${i}`, 41, [`reduce_l0_${i}`, 'q'], [[`reduce_l1_${i >> 1}`, i % 2 ? 'b' : 'a']])
for (let i = 0; i < 2; i++) net(`partial_l1_${i}`, 42, [`reduce_l1_${i}`, 'q'], [['reduce_l2', i ? 'b' : 'a']])
add('quant', 'Scale / saturate', 'compute', [port('x', 'in', 43), port('q', 'out', 16)], 'round, shift, signed saturation')
add('outq', 'Result FIFO', 'memory', [port('d', 'in', 16), port('q', 'out', 16)], '16 entries x 16 bit')
net('weight_input', 16, [null, 'weight_in'], [['coeff', 'd']])
net('reduced_sum', 43, ['reduce_l2', 'q'], [['quant', 'x']])
net('quantized', 16, ['quant', 'q'], [['outq', 'd']])
net('result_output', 16, ['outq', 'q'], [[null, 'result_out']])

const circuit = {
  schema_version: '0.1', revision: 'vmac8-v1', source: 'Synthetic evaluation fixture; assumptions and non-golden status in spec.md',
  assumptions: ['8 signed 16-bit lanes; common core clock; one shared weight register broadcasts to all lanes.', 'Each lane selects one of two local 16-bit operand SRAM outputs.', 'Each lane has a 2-stage pipelined signed multiplier, product register, and 40-bit feedback accumulator.', 'The reduction tree consumes the 8 accumulator values and produces a 43-bit sum.', 'Scale/round/saturate is represented as one abstract compute resource; result FIFO is 16 x 16.', 'Control nets are retained in Circuit IR but hidden in the standard datapath view.', 'No cycle-accurate valid/ready protocol is claimed; scheduler controls are structural stress inputs only.'],
  top_module_id: 'vmac8', modules: [{ id: 'vmac8', name: '8-lane Vector MAC Array', instances, ports: [port('weight_in', 'in', 16), port('result_out', 'out', 16)], nets, groups: [
    ...Array.from({ length: 8 }, (_, i) => ({ id: `lane${i}`, label: `MAC lane ${i}`, parent_module_id: 'vmac8', member_ids: [`act${i}`, `resid${i}`, `opmux${i}`, `mul${i}`, `prod${i}`, `accadd${i}`, `acc${i}`], reason: 'Replicated operand, multiply, and local accumulator resources' })),
    { id: 'reduction', label: 'Balanced reduction tree', parent_module_id: 'vmac8', member_ids: [...Array.from({ length: 4 }, (_, i) => `reduce_l0_${i}`), ...Array.from({ length: 2 }, (_, i) => `reduce_l1_${i}`), 'reduce_l2'], reason: 'Shared pairwise reduction resources' },
    { id: 'retire', label: 'Scale and result queue', parent_module_id: 'vmac8', member_ids: ['quant', 'outq'], reason: 'Shared output formatting and buffering' },
  ] }],
}
fs.writeFileSync(path.join(out, 'circuit.json'), JSON.stringify(circuit, null, 2) + '\n')
const opGroups = {
  'Issue operands': [[Array.from({ length: 8 }, (_, i) => `act${i} resid${i}`).join(' '), 'Read lane-local operand stores'], [['operand0','operand1','operand2','operand3','operand4','operand5','operand6','operand7'].join(' '), 'Select one source per lane'], ['weight_broadcast', 'Broadcast shared coefficient']],
  'Multiply and accumulate': [['product0 product1 product2 product3 product4 product5 product6 product7', 'Pipeline signed products'], ['acc_feedback0 acc_feedback1 acc_feedback2 acc_feedback3 acc_feedback4 acc_feedback5 acc_feedback6 acc_feedback7', 'Return prior accumulator state'], ['acc_next0 acc_next1 acc_next2 acc_next3 acc_next4 acc_next5 acc_next6 acc_next7', 'Write lane accumulators']],
  'Reduce and retire': [['partial_l0_0 partial_l0_1 partial_l0_2 partial_l0_3', 'Combine adjacent lane pairs'], ['partial_l1_0 partial_l1_1', 'Combine pair groups'], ['reduced_sum quantized', 'Scale, saturate, enqueue result']],
}
fs.writeFileSync(path.join(out, 'operations.json'), JSON.stringify(opGroups, null, 2) + '\n')
console.log(JSON.stringify({ instances: instances.length, nets: nets.length, type_counts: Object.fromEntries([...new Set(instances.map(x => x.type))].map(t => [t, instances.filter(x => x.type === t).length])), data_nets: nets.filter(n => n.kind === 'data').length, control_nets: nets.filter(n => n.kind === 'control').length }))
