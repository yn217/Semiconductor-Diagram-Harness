import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const out = path.dirname(fileURLToPath(import.meta.url))
const instances = []
const nets = []
const topPorts = []
const usedSources = new Set()
const usedSinks = new Set()
const p = (id, direction, width_bits, kind = 'data', extra = {}) => ({ id, direction, width_bits, kind, ...extra })
const add = (id, label, type, ports, detail = '') => {
  if (instances.some((n) => n.id === id)) throw new Error(`duplicate instance ${id}`)
  instances.push({ id, label, type, ports, ...(detail ? { detail } : {}) })
}
const end = (ref) => {
  const [instance_id, port_id] = ref.split('.')
  if (!port_id) throw new Error(`bad endpoint ${ref}`)
  return { instance_id: instance_id === '@' ? null : instance_id, port_id }
}
const wire = (id, width, source, sinks, kind = 'data') => {
  if (!sinks.length) throw new Error(`net ${id} has no sinks`)
  const src = end(source)
  const sourceKey = `${src.instance_id ?? '@'}.${src.port_id}`
  if (usedSources.has(sourceKey)) throw new Error(`source connected twice: ${sourceKey}`)
  usedSources.add(sourceKey)
  for (const ref of sinks) {
    const dst = end(ref)
    const key = `${dst.instance_id ?? '@'}.${dst.port_id}`
    if (usedSinks.has(key)) throw new Error(`sink connected twice: ${key}`)
    usedSinks.add(key)
  }
  nets.push({ id, kind, physical_width_bits: width, payload_width_bits: width, source: src, sinks: sinks.map(end) })
}
const ctrl = (id, source, sinks) => wire(id, 1, source, sinks, 'control')
const addr = (id, width, source, sinks) => wire(id, width, source, sinks, 'address')

for (let i = 0; i < 4; i++) {
  topPorts.push(p(`score${i}`, 'in', 16, 'data', { signed: true }))
  topPorts.push(p(`prob${i}`, 'out', 16, 'data'))
}
topPorts.push(p('score_valid', 'in', 1, 'control'), p('score_ready', 'out', 1, 'control'))
topPorts.push(p('prob_valid', 'out', 1, 'control'), p('prob_ready', 'in', 1, 'control'))

// Two score-row banks, four physically striped 16 x 16 SRAMs per bank.
for (const bank of ['a', 'b']) for (let lane = 0; lane < 4; lane++)
  add(`score_${bank}${lane}`, `Score SRAM ${bank.toUpperCase()} lane ${lane}`, 'memory', [
    p('d', 'in', 16, 'data', { signed: true }), p('q', 'out', 16, 'data', { signed: true }),
    p('addr_w', 'in', 4, 'address'), p('addr_r', 'in', 4, 'address'),
    p('we', 'in', 1, 'control'), p('re', 'in', 1, 'control'),
  ], '16 entries x 16 bit; one striped lane of a 64-score row')

// Per-beat max tree and banked row-max state.
for (let i = 0; i < 3; i++) {
  const w = i < 2 ? 16 : 16
  add(`max_cmp${i}`, `Signed max compare ${i}`, 'compute', [p('a', 'in', 16, 'data', { signed: true }), p('b', 'in', 16, 'data', { signed: true }), p('q', 'out', w, 'data', { signed: true })], 'select larger signed score')
}
add('chunk_max_ff', 'Chunk maximum FF', 'register', [p('d', 'in', 16, 'data', { signed: true }), p('q', 'out', 16, 'data', { signed: true }), p('en', 'in', 1, 'control')], 'one accepted four-score beat')
add('rowmax_bank_mux', 'Row maximum bank select', 'switch', [p('a', 'in', 16, 'data', { signed: true }), p('b', 'in', 16, 'data', { signed: true }), p('q', 'out', 16, 'data', { signed: true }), p('sel', 'in', 1, 'control')], 'select previous maximum for active score bank')
add('rowmax_read_mux', 'Row maximum read select', 'switch', [p('a', 'in', 16, 'data', { signed: true }), p('b', 'in', 16, 'data', { signed: true }), p('q', 'out', 16, 'data', { signed: true }), p('sel', 'in', 1, 'control')], 'select completed row maximum for exponent pass')
add('rowmax_update', 'Row maximum update', 'compute', [p('candidate', 'in', 16, 'data', { signed: true }), p('previous', 'in', 16, 'data', { signed: true }), p('q', 'out', 16, 'data', { signed: true })], 'max(candidate, previous)')
for (const bank of ['a', 'b'])
  add(`rowmax_${bank}`, `Row maximum ${bank.toUpperCase()} FF`, 'register', [p('d', 'in', 16, 'data', { signed: true }), p('q', 'out', 16, 'data', { signed: true }), p('en', 'in', 1, 'control'), p('init', 'in', 1, 'reset')], 'retained while the matching row occupies score bank')

// Four parallel score selection, subtraction and piecewise-linear exponential lanes.
for (let lane = 0; lane < 4; lane++) {
  add(`score_mux${lane}`, `Score bank MUX ${lane}`, 'switch', [p('a', 'in', 16, 'data', { signed: true }), p('b', 'in', 16, 'data', { signed: true }), p('q', 'out', 16, 'data', { signed: true }), p('sel', 'in', 1, 'control')], 'select the score row bank being exponentiated')
  add(`subtract${lane}`, `Score minus max ${lane}`, 'compute', [p('score', 'in', 16, 'data', { signed: true }), p('max', 'in', 16, 'data', { signed: true }), p('q', 'out', 17, 'data', { signed: true })], 'signed Q5.11 difference')
  add(`exp_pwl${lane}`, `Exp PWL lane ${lane}`, 'compute', [p('x', 'in', 17, 'data', { signed: true }), p('q', 'out', 16, 'data')], 'clamp at -8; 256-segment natural-exp LUT plus interpolation; coefficients TBD')
  add(`exp_ff${lane}`, `Exponent result FF ${lane}`, 'register', [p('d', 'in', 16, 'data'), p('q', 'out', 16, 'data'), p('en', 'in', 1, 'control')], 'unsigned Q0.16')
}

// Two exponent row banks, striped in four independent SRAM macros each.
for (const bank of ['a', 'b']) for (let lane = 0; lane < 4; lane++)
  add(`exp_${bank}${lane}`, `Exp SRAM ${bank.toUpperCase()} lane ${lane}`, 'memory', [
    p('d', 'in', 16, 'data'), p('q', 'out', 16, 'data'),
    p('addr_w', 'in', 4, 'address'), p('addr_r', 'in', 4, 'address'),
    p('we', 'in', 1, 'control'), p('re', 'in', 1, 'control'),
  ], '16 entries x 16 bit; one striped lane of a 64-exponent row')

// Four-way chunk sum, one cycle of sum staging, row accumulation, and banked denominator retention.
add('sum_l0_0', 'Exp sum pair 0', 'compute', [p('a', 'in', 16, 'data'), p('b', 'in', 16, 'data'), p('q', 'out', 17, 'data')], 'unsigned pair sum')
add('sum_l0_1', 'Exp sum pair 1', 'compute', [p('a', 'in', 16, 'data'), p('b', 'in', 16, 'data'), p('q', 'out', 17, 'data')], 'unsigned pair sum')
add('sum_l1', 'Exp sum chunk', 'compute', [p('a', 'in', 17, 'data'), p('b', 'in', 17, 'data'), p('q', 'out', 18, 'data')], 'four exponents -> 18-bit chunk sum')
add('sum_pipe_ff', 'Chunk sum FF', 'register', [p('d', 'in', 18, 'data'), p('q', 'out', 18, 'data'), p('en', 'in', 1, 'control')], 'align reduction result with row accumulator')
add('sum_update', 'Row sum accumulator update', 'compute', [p('chunk', 'in', 18, 'data'), p('previous', 'in', 22, 'data'), p('q', 'out', 22, 'data')], 'unsigned 22-bit add')
add('sum_acc', 'Row sum accumulator FF', 'register', [p('d', 'in', 22, 'data'), p('q', 'out', 22, 'data'), p('en', 'in', 1, 'control'), p('clear', 'in', 1, 'reset')], 'accumulates 16 chunk sums')
for (const bank of ['a', 'b'])
  add(`sum_total_${bank}`, `Completed row sum ${bank.toUpperCase()} FF`, 'register', [p('d', 'in', 22, 'data'), p('q', 'out', 22, 'data'), p('en', 'in', 1, 'control')], 'holds denominator until normalization releases the matching row')

// Four normalization lanes and stable output registers.
for (let lane = 0; lane < 4; lane++) {
  add(`exp_mux${lane}`, `Exp bank MUX ${lane}`, 'switch', [p('a', 'in', 16, 'data'), p('b', 'in', 16, 'data'), p('q', 'out', 16, 'data'), p('sel', 'in', 1, 'control')], 'select the exponent row being normalized')
  add(`divide${lane}`, `Normalize divide ${lane}`, 'compute', [p('numerator', 'in', 16, 'data'), p('denominator', 'in', 22, 'data'), p('q', 'out', 16, 'data'), p('en', 'in', 1, 'control')], 'round((exp_q16 << 15) / row_sum_q16) -> unsigned Q1.15')
  add(`prob_ff${lane}`, `Probability output FF ${lane}`, 'register', [p('d', 'in', 16, 'data'), p('q', 'out', 16, 'data'), p('en', 'in', 1, 'control')], 'holds lane value while output is stalled')
}
add('sum_total_mux', 'Denominator bank MUX', 'switch', [p('a', 'in', 22, 'data'), p('b', 'in', 22, 'data'), p('q', 'out', 22, 'data'), p('sel', 'in', 1, 'control')], 'select denominator for matching exponent row')

// Independent stage controllers keep buffering, arithmetic and protocol ownership explicit.
add('capture_ctrl', 'Capture / max controller', 'control', [
  p('score_valid', 'in', 1, 'control'), p('score_ready', 'out', 1, 'control'),
  p('score_addr_w', 'out', 4, 'address'), p('score_we_a', 'out', 1, 'control'), p('score_we_b', 'out', 1, 'control'),
  p('rowmax_bank', 'out', 1, 'control'), p('rowmax_en_a', 'out', 1, 'control'), p('rowmax_en_b', 'out', 1, 'control'),
  p('rowmax_init_a', 'out', 1, 'reset'), p('rowmax_init_b', 'out', 1, 'reset'), p('chunk_max_en', 'out', 1, 'control'),
  p('score_row_valid', 'out', 1, 'control'), p('score_slot_free', 'in', 1, 'control'),
], '16 beats per row; preserves row ID and score-bank ownership')
add('exp_ctrl', 'Exponent / sum controller', 'control', [
  p('score_row_valid', 'in', 1, 'control'), p('score_slot_free', 'out', 1, 'control'),
  p('score_addr_r', 'out', 4, 'address'), p('score_re_a', 'out', 1, 'control'), p('score_re_b', 'out', 1, 'control'), p('score_bank_sel', 'out', 1, 'control'),
  p('exp_addr_w', 'out', 4, 'address'), p('exp_we_a', 'out', 1, 'control'), p('exp_we_b', 'out', 1, 'control'),
  p('exp_pipe_en', 'out', 1, 'control'), p('sum_pipe_en', 'out', 1, 'control'), p('sum_acc_en', 'out', 1, 'control'), p('sum_acc_clear', 'out', 1, 'reset'),
  p('sum_total_en_a', 'out', 1, 'control'), p('sum_total_en_b', 'out', 1, 'control'),
  p('exp_row_valid', 'out', 1, 'control'), p('exp_slot_free', 'in', 1, 'control'),
], 'one 64-score row per allocation; tracks the selected row and exponent bank')
add('norm_ctrl', 'Normalize / retire controller', 'control', [
  p('exp_row_valid', 'in', 1, 'control'), p('exp_slot_free', 'out', 1, 'control'),
  p('exp_addr_r', 'out', 4, 'address'), p('exp_re_a', 'out', 1, 'control'), p('exp_re_b', 'out', 1, 'control'), p('exp_bank_sel', 'out', 1, 'control'),
  p('divide_en', 'out', 1, 'control'), p('prob_reg_en', 'out', 1, 'control'),
  p('prob_ready', 'in', 1, 'control'), p('prob_valid', 'out', 1, 'control'),
], 'locks the row bank and holds output lane registers under backpressure')

// Input score ports fan out to storage and the current-beat maximum tree.
for (let lane = 0; lane < 4; lane++) {
  const cmp = lane < 2 ? `max_cmp0.${lane ? 'b' : 'a'}` : `max_cmp1.${lane === 3 ? 'b' : 'a'}`
  wire(`score_in${lane}`, 16, `@.score${lane}`, [`score_a${lane}.d`, `score_b${lane}.d`, cmp])
}
wire('max_partial_0', 16, 'max_cmp0.q', ['max_cmp2.a'])
wire('max_partial_1', 16, 'max_cmp1.q', ['max_cmp2.b'])
wire('max_chunk', 16, 'max_cmp2.q', ['chunk_max_ff.d'])
wire('max_chunk_q', 16, 'chunk_max_ff.q', ['rowmax_update.candidate'])
wire('rowmax_a_q', 16, 'rowmax_a.q', ['rowmax_bank_mux.a', 'rowmax_read_mux.a'])
wire('rowmax_b_q', 16, 'rowmax_b.q', ['rowmax_bank_mux.b', 'rowmax_read_mux.b'])
wire('rowmax_previous', 16, 'rowmax_bank_mux.q', ['rowmax_update.previous'])
wire('selected_max', 16, 'rowmax_read_mux.q', Array.from({ length: 4 }, (_, i) => `subtract${i}.max`))
wire('rowmax_next', 16, 'rowmax_update.q', ['rowmax_a.d', 'rowmax_b.d'])

// Score buffer addresses, write/read enables, row-max state and stage handshakes.
const scoreMems = (bank) => Array.from({ length: 4 }, (_, lane) => `score_${bank}${lane}`)
const expMems = (bank) => Array.from({ length: 4 }, (_, lane) => `exp_${bank}${lane}`)
const bothScoreMems = [...scoreMems('a'), ...scoreMems('b')]
const bothExpMems = [...expMems('a'), ...expMems('b')]

addr('score_addr_write', 4, 'capture_ctrl.score_addr_w', bothScoreMems.map((id) => `${id}.addr_w`))
addr('score_addr_read', 4, 'exp_ctrl.score_addr_r', bothScoreMems.map((id) => `${id}.addr_r`))
addr('exp_addr_write', 4, 'exp_ctrl.exp_addr_w', bothExpMems.map((id) => `${id}.addr_w`))
addr('exp_addr_read', 4, 'norm_ctrl.exp_addr_r', bothExpMems.map((id) => `${id}.addr_r`))
for (const [bank, sig] of [['a', 'score_we_a'], ['b', 'score_we_b']])
  ctrl(`score_write_${bank}`, `capture_ctrl.${sig}`, scoreMems(bank).map((id) => `${id}.we`))
for (const [bank, sig] of [['a', 'score_re_a'], ['b', 'score_re_b']])
  ctrl(`score_read_${bank}`, `exp_ctrl.${sig}`, scoreMems(bank).map((id) => `${id}.re`))
for (const [bank, sig] of [['a', 'exp_we_a'], ['b', 'exp_we_b']])
  ctrl(`exp_write_${bank}`, `exp_ctrl.${sig}`, expMems(bank).map((id) => `${id}.we`))
for (const [bank, source] of [['a', 'norm_ctrl.exp_re_a'], ['b', 'norm_ctrl.exp_re_b']])
  ctrl(`exp_read_${bank}`, source, expMems(bank).map((id) => `${id}.re`))

ctrl('score_valid_in', '@.score_valid', ['capture_ctrl.score_valid'])
ctrl('score_ready_out', 'capture_ctrl.score_ready', ['@.score_ready'])
ctrl('prob_ready_in', '@.prob_ready', ['norm_ctrl.prob_ready'])
ctrl('prob_valid_out', 'norm_ctrl.prob_valid', ['@.prob_valid'])
ctrl('score_row_token', 'capture_ctrl.score_row_valid', ['exp_ctrl.score_row_valid'])
ctrl('score_bank_release', 'exp_ctrl.score_slot_free', ['capture_ctrl.score_slot_free'])
ctrl('exp_row_token', 'exp_ctrl.exp_row_valid', ['norm_ctrl.exp_row_valid'])
ctrl('exp_bank_release', 'norm_ctrl.exp_slot_free', ['exp_ctrl.exp_slot_free'])
ctrl('rowmax_write_bank_select', 'capture_ctrl.rowmax_bank', ['rowmax_bank_mux.sel'])
ctrl('score_bank_select', 'exp_ctrl.score_bank_sel', [
  ...Array.from({ length: 4 }, (_, lane) => `score_mux${lane}.sel`), 'rowmax_read_mux.sel',
])
ctrl('exp_bank_select', 'norm_ctrl.exp_bank_sel', [
  ...Array.from({ length: 4 }, (_, lane) => `exp_mux${lane}.sel`), 'sum_total_mux.sel',
])
ctrl('rowmax_enable_a', 'capture_ctrl.rowmax_en_a', ['rowmax_a.en'])
ctrl('rowmax_enable_b', 'capture_ctrl.rowmax_en_b', ['rowmax_b.en'])
ctrl('chunk_max_enable', 'capture_ctrl.chunk_max_en', ['chunk_max_ff.en'])
wire('rowmax_init_a', 1, 'capture_ctrl.rowmax_init_a', ['rowmax_a.init'], 'reset')
wire('rowmax_init_b', 1, 'capture_ctrl.rowmax_init_b', ['rowmax_b.init'], 'reset')
ctrl('exp_pipeline_enable', 'exp_ctrl.exp_pipe_en', Array.from({ length: 4 }, (_, lane) => `exp_ff${lane}.en`))
ctrl('sum_pipeline_enable', 'exp_ctrl.sum_pipe_en', ['sum_pipe_ff.en'])
ctrl('sum_acc_enable', 'exp_ctrl.sum_acc_en', ['sum_acc.en'])
wire('sum_acc_clear', 1, 'exp_ctrl.sum_acc_clear', ['sum_acc.clear'], 'reset')
ctrl('sum_total_write_a', 'exp_ctrl.sum_total_en_a', ['sum_total_a.en'])
ctrl('sum_total_write_b', 'exp_ctrl.sum_total_en_b', ['sum_total_b.en'])
ctrl('divider_enable', 'norm_ctrl.divide_en', Array.from({ length: 4 }, (_, lane) => `divide${lane}.en`))
ctrl('prob_output_enable', 'norm_ctrl.prob_reg_en', Array.from({ length: 4 }, (_, lane) => `prob_ff${lane}.en`))

for (let lane = 0; lane < 4; lane++) {
  wire(`score_from_a${lane}`, 16, `score_a${lane}.q`, [`score_mux${lane}.a`])
  wire(`score_from_b${lane}`, 16, `score_b${lane}.q`, [`score_mux${lane}.b`])
  wire(`selected_score${lane}`, 16, `score_mux${lane}.q`, [`subtract${lane}.score`])
  wire(`score_difference${lane}`, 17, `subtract${lane}.q`, [`exp_pwl${lane}.x`])
  wire(`exp_approx${lane}`, 16, `exp_pwl${lane}.q`, [`exp_ff${lane}.d`])
  wire(`exp_value${lane}`, 16, `exp_ff${lane}.q`, [`exp_a${lane}.d`, `exp_b${lane}.d`, lane < 2 ? `sum_l0_0.${lane ? 'b' : 'a'}` : `sum_l0_1.${lane === 3 ? 'b' : 'a'}`])
  wire(`exp_read_a${lane}`, 16, `exp_a${lane}.q`, [`exp_mux${lane}.a`])
  wire(`exp_read_b${lane}`, 16, `exp_b${lane}.q`, [`exp_mux${lane}.b`])
  wire(`selected_exp${lane}`, 16, `exp_mux${lane}.q`, [`divide${lane}.numerator`])
  wire(`probability${lane}`, 16, `divide${lane}.q`, [`prob_ff${lane}.d`])
  wire(`prob_output${lane}`, 16, `prob_ff${lane}.q`, [`@.prob${lane}`])
}

wire('sum_pair_0', 17, 'sum_l0_0.q', ['sum_l1.a'])
wire('sum_pair_1', 17, 'sum_l0_1.q', ['sum_l1.b'])
wire('sum_chunk', 18, 'sum_l1.q', ['sum_pipe_ff.d'])
wire('sum_chunk_q', 18, 'sum_pipe_ff.q', ['sum_update.chunk'])
wire('sum_acc_next', 22, 'sum_update.q', ['sum_acc.d'])
wire('sum_completed', 22, 'sum_acc.q', ['sum_update.previous', 'sum_total_a.d', 'sum_total_b.d'])
wire('sum_total_a_q', 22, 'sum_total_a.q', ['sum_total_mux.a'])
wire('sum_total_b_q', 22, 'sum_total_b.q', ['sum_total_mux.b'])
wire('selected_sum_total', 22, 'sum_total_mux.q', Array.from({ length: 4 }, (_, lane) => `divide${lane}.denominator`))

const allIds = instances.map((n) => n.id)
for (const n of instances) for (const port of n.ports) {
  const ref = `${n.id}.${port.id}`
  const seen = port.direction === 'out' ? usedSources.has(ref) : usedSinks.has(ref)
  if (!seen) throw new Error(`unconnected instance port ${ref} (${port.direction})`)
}
for (const port of topPorts) {
  const ref = `@.${port.id}`
  const seen = port.direction === 'in' ? usedSources.has(ref) : usedSinks.has(ref)
  if (!seen) throw new Error(`unconnected top-level port ${ref} (${port.direction})`)
}

const groups = [
  { id: 'capture_max', label: 'Capture and row maximum', reason: 'Input score storage, chunk maximum reduction, and banked row-maximum update state.', member_ids: allIds.filter((id) => /^score_[ab][0-3]$/.test(id) || id.startsWith('max_') || id.startsWith('chunk_max') || id === 'rowmax_bank_mux' || id === 'rowmax_update' || /^rowmax_[ab]$/.test(id)) },
  { id: 'exp_sum', label: 'Exponent and row sum', reason: 'Selected score lanes, row-maximum read, exponent approximation, ping-pong exponent SRAM, and row reduction/accumulation.', member_ids: allIds.filter((id) => id.startsWith('score_mux') || id === 'rowmax_read_mux' || id.startsWith('subtract') || id.startsWith('exp_pwl') || id.startsWith('exp_ff') || /^exp_[ab]\d$/.test(id) || /^sum_(l[01](?:_|$)|pipe_ff|update|acc$|total_[ab]$)/.test(id)) },
  { id: 'normalize', label: 'Normalize and retire', reason: 'Selected exponent lanes, selected row denominator, parallel division, and held probability outputs.', member_ids: allIds.filter((id) => id.startsWith('exp_mux') || id === 'sum_total_mux' || id.startsWith('divide') || id.startsWith('prob_ff')) },
  { id: 'stage_control', label: 'Stage control', reason: 'Independent capture/max, exponent/sum, and normalize/retire row ownership and handshakes.', member_ids: ['capture_ctrl', 'exp_ctrl', 'norm_ctrl'] },
]
const circuit = {
  schema_version: '0.1', revision: 'smx4x64-v1',
  source: 'Synthetic evaluation proposal; architecture references and assumptions are documented in spec.md',
  assumptions: [
    'Four signed Q4.11 scores are accepted per beat; a 64-value row takes 16 accepted beats.',
    'Two score-row banks and two exponent-row banks each hold 16 beats x four 16-bit lanes; A/B row ownership is tracked independently by three stage controllers.',
    'Each accepted score beat is stored and reduced by a four-input signed maximum tree; per-bank row maximum is initialized to minimum signed score.',
    'Each exponential lane is a 256-segment piecewise-linear natural-exp approximation on [-8,0], clamped to zero below -8; table values/error bound are TBD.',
    'Four unsigned Q0.16 exponent values are reduced each beat; 16 chunk sums form an unsigned 22-bit row denominator.',
    'Each normalization lane computes round((exp_q16 << 15) / sum_q16) as unsigned Q1.15; divider latency and exact rounding circuit are unspecified.',
    'Capture, exponent/sum and normalize/retire may overlap only for distinct owned row banks; no occupied bank or stalled result is overwritten.',
    'All control nets are retained structurally; this fixture does not claim a complete RTL handshake implementation or cycle proof.',
  ],
  top_module_id: 'softmax64',
  modules: [{ id: 'softmax64', name: 'Softmax Core / 64 values, 4 lanes', instances, ports: topPorts, nets, groups: groups.map((g) => ({ ...g, parent_module_id: 'softmax64' })) }],
}
fs.writeFileSync(path.join(out, 'circuit.json'), JSON.stringify(circuit, null, 2) + '\n')

const operations = {
  CaptureMaximum: [
    ['score_in0 score_in1 score_in2 score_in3', 'Accept four signed scores and write the selected row bank'],
    ['max_partial_0 max_partial_1 max_chunk_q rowmax_next', 'Reduce beat maximum and update banked row maximum'],
  ],
  ExponentiateAccumulate: [
    ['selected_score0 selected_score1 selected_score2 selected_score3 selected_max', 'Read one score bank and subtract its row maximum'],
    ['score_difference0 score_difference1 score_difference2 score_difference3 exp_value0 exp_value1 exp_value2 exp_value3', 'Approximate exponentials and retain row values'],
    ['sum_pair_0 sum_pair_1 sum_chunk_q sum_acc_next sum_completed', 'Reduce each beat and accumulate the row denominator'],
  ],
  NormalizeRetire: [
    ['selected_exp0 selected_exp1 selected_exp2 selected_exp3 selected_sum_total', 'Read the matching exponent row and denominator'],
    ['probability0 probability1 probability2 probability3 prob_output0 prob_output1 prob_output2 prob_output3', 'Divide in four lanes and hold outputs under backpressure'],
  ],
  ConcurrentRows: [
    ['score_in0 score_in1 score_in2 score_in3 max_chunk_q rowmax_next', 'Capture and find the next row maximum'],
    ['selected_score0 selected_score1 selected_score2 selected_score3 exp_value0 exp_value1 exp_value2 exp_value3 sum_acc_next', 'Exponentiate and sum a different row'],
    ['selected_exp0 selected_exp1 selected_exp2 selected_exp3 probability0 probability1 probability2 probability3', 'Normalize and retire an older row'],
  ],
}
fs.writeFileSync(path.join(out, 'operations.json'), JSON.stringify(operations, null, 2) + '\n')

const counts = Object.fromEntries([...new Set(instances.map((n) => n.type))].map((type) => [type, instances.filter((n) => n.type === type).length]))
const inventory = {
  fixture: 'smx4x64-v1', status: 'synthetic proposal; not golden', instances: instances.length,
  nets: nets.length, net_kinds: Object.fromEntries([...new Set(nets.map((n) => n.kind))].map((kind) => [kind, nets.filter((n) => n.kind === kind).length])),
  instance_types: counts, groups: groups.map(({ id, label, member_ids }) => ({ id, label, instance_count: member_ids.length, members: member_ids })),
  expectations: { score_values_per_row: 64, lanes: 4, accepted_beats_per_row: 16, score_buffer_banks: 2, exp_buffer_banks: 2, max_compare_nodes: 3, exp_lanes: 4, sum_tree_adders: 3, divider_lanes: 4 },
}
fs.writeFileSync(path.join(out, 'resource-inventory.json'), JSON.stringify(inventory, null, 2) + '\n')
console.log(JSON.stringify({ instances: instances.length, nets: nets.length, net_kinds: inventory.net_kinds, instance_types: counts, groups: groups.map((g) => [g.id, g.member_ids.length]) }, null, 2))
