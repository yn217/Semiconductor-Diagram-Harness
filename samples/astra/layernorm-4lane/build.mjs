import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const instances = []
const nets = []
const topPorts = []
const sourceUse = new Set()
const sinkUse = new Set()
const P = (id, direction, width_bits, kind = 'data', extra = {}) => ({ id, direction, width_bits, kind, ...extra })
const add = (id, label, type, ports, detail = '', extra = {}) => {
  if (instances.some((item) => item.id === id)) throw new Error(`duplicate instance ${id}`)
  instances.push({ id, label, type, ports, ...(detail ? { detail } : {}), ...extra })
}
const endpoint = (ref) => {
  const [instance_id, port_id] = ref.split('.')
  if (!port_id) throw new Error(`bad endpoint ${ref}`)
  return { instance_id: instance_id === '@' ? null : instance_id, port_id }
}
const wire = (id, width, source, sinks, kind = 'data') => {
  if (!sinks.length) throw new Error(`${id}: no sinks`)
  const src = endpoint(source)
  const srcKey = `${src.instance_id ?? '@'}.${src.port_id}`
  if (sourceUse.has(srcKey)) throw new Error(`${srcKey}: driven more than once`)
  sourceUse.add(srcKey)
  for (const ref of sinks) {
    const dst = endpoint(ref)
    const dstKey = `${dst.instance_id ?? '@'}.${dst.port_id}`
    if (sinkUse.has(dstKey)) throw new Error(`${dstKey}: loaded more than once`)
    sinkUse.add(dstKey)
  }
  nets.push({ id, kind, physical_width_bits: width, payload_width_bits: width, source: src, sinks: sinks.map(endpoint) })
}
const ctrl = (id, source, sinks) => wire(id, 1, source, sinks, 'control')
const reset = (id, source, sinks) => wire(id, 1, source, sinks, 'reset')
const addr = (id, width, source, sinks) => wire(id, width, source, sinks, 'address')
const ff = (id, label, width, kind = 'data', detail = '') => add(id, label, 'register', [
  P('d', 'in', width, kind), P('q', 'out', width, kind), P('en', 'in', 1, 'control'), P('clear', 'in', 1, 'control'), P('rst_n', 'in', 1, 'reset'),
], detail)
const binary = (id, label, widthA, widthB, widthQ, gate, detail) => add(id, label, 'compute', [
  P('a', 'in', widthA), P('b', 'in', widthB), P('q', 'out', widthQ),
], detail)

for (let lane = 0; lane < 4; lane++) {
  topPorts.push(P(`x${lane}`, 'in', 16, 'data', { signed: true }))
  topPorts.push(P(`gamma${lane}`, 'in', 16, 'data', { signed: true }))
  topPorts.push(P(`beta${lane}`, 'in', 16, 'data', { signed: true }))
  topPorts.push(P(`y${lane}`, 'out', 16, 'data', { signed: true }))
}
topPorts.push(
  P('start', 'in', 1, 'control'), P('rst_n', 'in', 1, 'reset'),
  P('x_valid', 'in', 1, 'control'), P('x_ready', 'out', 1, 'control'),
  P('coef_valid', 'in', 1, 'control'), P('coef_ready', 'out', 1, 'control'),
  P('y_valid', 'out', 1, 'control'), P('y_ready', 'in', 1, 'control'),
  P('done', 'out', 1, 'control'),
)

// One 128-value row is striped into four independent 32 x 16 SRAM banks.
for (let lane = 0; lane < 4; lane++) add(`xbuf${lane}`, `Activation SRAM lane ${lane}`, 'memory', [
  P('d', 'in', 16), P('q', 'out', 16), P('addr_w', 'in', 5, 'address'), P('addr_r', 'in', 5, 'address'),
  P('we', 'in', 1, 'control'), P('re', 'in', 1, 'control'),
], '32 entries x 16 bit; synchronous read; shared by mean, centered-variance, and affine passes')

// Mean pass: a balanced four-value tree and cross-beat sum accumulator.
for (let pair = 0; pair < 2; pair++) binary(`mean_pair${pair}`, `Mean pair adder ${pair}`, 16, 16, 17, 'ADD', 'signed Q5.10 pair sum')
binary('mean_tree', 'Mean beat sum', 17, 17, 18, 'ADD', 'four signed lane values per accepted beat')
ff('mean_pipe', 'Mean chunk register', 18, 'data', 'align beat sum with accumulator feedback')
binary('mean_acc_add', 'Mean accumulator adder', 18, 23, 23, 'ADD', 'signed accumulation over 128 values')
ff('mean_acc', 'Mean accumulator register', 23, 'data', 'cleared at row start; retains the completed sum')
add('mean_shift', 'Mean divide by 128', 'compute', [P('sum', 'in', 23), P('q', 'out', 16, 'data', { signed: true })], 'arithmetic shift with round-to-nearest-even; signed Q5.10')
ff('mean_ff', 'Mean register', 16, 'data', 'held for both centered passes')

// Centered variance pass: four lane subtract/square paths and a balanced reduction.
for (let lane = 0; lane < 4; lane++) {
  binary(`vcenter${lane}`, `Variance center ${lane}`, 16, 16, 17, 'SUB', 'x - mean; signed Q6.10')
  add(`vsquare${lane}`, `Centered square ${lane}`, 'compute', [P('x', 'in', 17, 'data', { signed: true }), P('q', 'out', 34)], 'full-width centered-value square; unsigned Q12.20')
}
for (let pair = 0; pair < 2; pair++) binary(`var_pair${pair}`, `Variance pair sum ${pair}`, 34, 34, 35, 'ADD', 'sum two nonnegative centered squares')
binary('var_tree', 'Variance beat sum', 35, 35, 36, 'ADD', 'reduce four lane squares')
ff('var_pipe', 'Variance chunk register', 36, 'data', 'align beat square sum with row accumulator')
binary('var_acc_add', 'Variance accumulator adder', 36, 41, 41, 'ADD', 'unsigned accumulation over 128 centered values')
ff('var_acc', 'Variance accumulator register', 41, 'data', 'cleared at variance-pass start')
add('var_shift', 'Variance divide by 128', 'compute', [P('sum', 'in', 41), P('q', 'out', 32)], 'round-to-nearest-even; unsigned Q12.20')
add('epsilon_add', 'Add epsilon', 'compute', [P('variance', 'in', 32), P('q', 'out', 32)], 'add fixed epsilon 2^-10 in Q10.20')
add('invsqrt', 'Shared inverse-square-root unit', 'compute', [P('x', 'in', 32), P('start', 'in', 1, 'control'), P('q', 'out', 16), P('done', 'out', 1, 'control')], 'proposed Q6.10 result; approximation, latency, and error bound TBD')
ff('invstd_ff', 'Inverse standard deviation register', 16, 'data', 'broadcast to four normalization lanes')

// Affine pass: four centered/scaled lanes, parameter MACs, and held outputs.
for (let lane = 0; lane < 4; lane++) {
  binary(`ncenter${lane}`, `Normalize center ${lane}`, 16, 16, 17, 'SUB', 'reread activation minus completed mean')
  add(`scale_mul${lane}`, `Inverse-standard-deviation multiply ${lane}`, 'compute', [P('x', 'in', 17, 'data', { signed: true }), P('invstd', 'in', 16), P('q', 'out', 34, 'data', { signed: true })], 'Q6.10 centered value x Q6.10 inverse standard deviation -> Q12.20')
  add(`scale_round${lane}`, `Scale requantize ${lane}`, 'compute', [P('x', 'in', 34, 'data', { signed: true }), P('q', 'out', 16, 'data', { signed: true })], 'round-even to signed Q5.10')
  ff(`norm_ff${lane}`, `Normalized value hold ${lane}`, 16, 'data', 'holds lane while coefficients/output are stalled')
  add(`affine_mac${lane}`, `Gamma multiply plus beta ${lane}`, 'compute', [P('norm', 'in', 16, 'data', { signed: true }), P('gamma', 'in', 16, 'data', { signed: true }), P('beta', 'in', 16, 'data', { signed: true }), P('en', 'in', 1, 'control'), P('q', 'out', 16, 'data', { signed: true })], 'sat16(round_even(norm_raw * gamma_raw / 2^10) + beta_raw), Q5.10')
  ff(`out_ff${lane}`, `Output hold ${lane}`, 16, 'data', 'ready/valid output; data must remain stable while stalled')
}
ff('norm_valid_ff', 'Normalized beat valid', 1, 'control', 'holds until coefficient beat is accepted')
ff('out_valid_ff', 'Output beat valid', 1, 'control', 'holds until y_valid/y_ready handshake')

// Five-bit lane-group counter: 32 beats per phase.
add('row_addr_inc', 'Row address increment', 'compute', [P('x', 'in', 5, 'address'), P('q', 'out', 5, 'address')], 'five-bit counter wraps after 32 four-lane beats')
ff('row_addr_ff', 'Shared row address', 5, 'address', 'reused across all four lane SRAMs and each pass')

const seqPorts = [
  P('start', 'in', 1, 'control'), P('rst_n', 'in', 1, 'reset'),
  P('x_valid', 'in', 1, 'control'), P('x_ready', 'out', 1, 'control'),
  P('coef_valid', 'in', 1, 'control'), P('coef_ready', 'out', 1, 'control'),
  P('y_ready', 'in', 1, 'control'), P('done', 'out', 1, 'control'),
  P('row_addr', 'in', 5, 'address'), P('row_addr_en', 'out', 1, 'control'), P('row_addr_clear', 'out', 1, 'control'),
  P('pipeline_clear', 'out', 1, 'control'),
  P('x_we', 'out', 1, 'control'), P('x_re', 'out', 1, 'control'),
  P('mean_pipe_en', 'out', 1, 'control'), P('mean_acc_en', 'out', 1, 'control'), P('mean_acc_clear', 'out', 1, 'control'), P('mean_ff_en', 'out', 1, 'control'),
  P('var_pipe_en', 'out', 1, 'control'), P('var_acc_en', 'out', 1, 'control'), P('var_acc_clear', 'out', 1, 'control'),
  P('invsqrt_start', 'out', 1, 'control'), P('invsqrt_done', 'in', 1, 'control'), P('invstd_en', 'out', 1, 'control'),
  P('norm_ff_en', 'out', 1, 'control'), P('norm_valid_d', 'out', 1, 'control'), P('norm_valid_en', 'out', 1, 'control'), P('norm_valid_q', 'in', 1, 'control'),
  P('affine_fire', 'out', 1, 'control'), P('out_valid_d', 'out', 1, 'control'), P('out_valid_en', 'out', 1, 'control'), P('out_valid_q', 'in', 1, 'control'),
]
add('phase_ctrl', 'Three-pass row sequencer', 'control', seqPorts, 'serializes capture/mean, centered variance, inverse square root, and affine retirement; enforces row ownership and ready/valid holds')

// Top-level handshakes and reset distribution.
ctrl('start_in', '@.start', ['phase_ctrl.start'])
reset('reset_n', '@.rst_n', ['phase_ctrl.rst_n', ...instances.filter((item) => item.type === 'register').map((item) => `${item.id}.rst_n`)])
ctrl('x_valid_in', '@.x_valid', ['phase_ctrl.x_valid'])
ctrl('x_ready_out', 'phase_ctrl.x_ready', ['@.x_ready'])
ctrl('coef_valid_in', '@.coef_valid', ['phase_ctrl.coef_valid'])
ctrl('coef_ready_out', 'phase_ctrl.coef_ready', ['@.coef_ready'])
ctrl('y_ready_in', '@.y_ready', ['phase_ctrl.y_ready'])
ctrl('done_out', 'phase_ctrl.done', ['@.done'])
ctrl('invsqrt_done', 'invsqrt.done', ['phase_ctrl.invsqrt_done'])

// Shared row address and the four SRAMs.
wire('row_addr_q', 5, 'row_addr_ff.q', ['row_addr_inc.x', 'phase_ctrl.row_addr', ...Array.from({ length: 4 }, (_, lane) => [`xbuf${lane}.addr_w`, `xbuf${lane}.addr_r`]).flat()], 'address')
addr('row_addr_d', 5, 'row_addr_inc.q', ['row_addr_ff.d'])
ctrl('row_addr_en', 'phase_ctrl.row_addr_en', ['row_addr_ff.en'])
ctrl('row_addr_clear', 'phase_ctrl.row_addr_clear', ['row_addr_ff.clear'])
ctrl('pipeline_clear', 'phase_ctrl.pipeline_clear', instances.filter((item) => item.type === 'register' && item.id !== 'row_addr_ff' && item.id !== 'mean_acc' && item.id !== 'var_acc').map((item) => `${item.id}.clear`))

// Capture activations and accumulate their mean in parallel.
for (let lane = 0; lane < 4; lane++) wire(`x${lane}_fanout`, 16, `@.x${lane}`, [`xbuf${lane}.d`, `mean_pair${lane < 2 ? 0 : 1}.${lane % 2 ? 'b' : 'a'}`])
wire('mean_pair0_q', 17, 'mean_pair0.q', ['mean_tree.a'])
wire('mean_pair1_q', 17, 'mean_pair1.q', ['mean_tree.b'])
wire('mean_tree_q', 18, 'mean_tree.q', ['mean_pipe.d'])
wire('mean_pipe_q', 18, 'mean_pipe.q', ['mean_acc_add.a'])
wire('mean_acc_q', 23, 'mean_acc.q', ['mean_acc_add.b', 'mean_shift.sum'])
wire('mean_acc_next', 23, 'mean_acc_add.q', ['mean_acc.d'])
wire('mean_shift_q', 16, 'mean_shift.q', ['mean_ff.d'])
wire('mean_q', 16, 'mean_ff.q', [...Array.from({ length: 4 }, (_, lane) => [`vcenter${lane}.b`, `ncenter${lane}.b`]).flat()])

// Read the same row for centered variance and later affine normalization.
for (let lane = 0; lane < 4; lane++) wire(`xbuf${lane}_read`, 16, `xbuf${lane}.q`, [`vcenter${lane}.a`, `ncenter${lane}.a`])
for (let lane = 0; lane < 4; lane++) {
  wire(`vcenter${lane}_q`, 17, `vcenter${lane}.q`, [`vsquare${lane}.x`])
  wire(`vsquare${lane}_q`, 34, `vsquare${lane}.q`, [`var_pair${lane < 2 ? 0 : 1}.${lane % 2 ? 'b' : 'a'}`])
  wire(`ncenter${lane}_q`, 17, `ncenter${lane}.q`, [`scale_mul${lane}.x`])
  wire(`scale_mul${lane}_q`, 34, `scale_mul${lane}.q`, [`scale_round${lane}.x`])
  wire(`scale_round${lane}_q`, 16, `scale_round${lane}.q`, [`norm_ff${lane}.d`])
  wire(`norm_ff${lane}_q`, 16, `norm_ff${lane}.q`, [`affine_mac${lane}.norm`])
  wire(`affine_mac${lane}_q`, 16, `affine_mac${lane}.q`, [`out_ff${lane}.d`])
  wire(`out_ff${lane}_q`, 16, `out_ff${lane}.q`, [`@.y${lane}`])
  wire(`gamma${lane}_in`, 16, `@.gamma${lane}`, [`affine_mac${lane}.gamma`])
  wire(`beta${lane}_in`, 16, `@.beta${lane}`, [`affine_mac${lane}.beta`])
}
wire('var_pair0_q', 35, 'var_pair0.q', ['var_tree.a'])
wire('var_pair1_q', 35, 'var_pair1.q', ['var_tree.b'])
wire('var_tree_q', 36, 'var_tree.q', ['var_pipe.d'])
wire('var_pipe_q', 36, 'var_pipe.q', ['var_acc_add.a'])
wire('var_acc_q', 41, 'var_acc.q', ['var_acc_add.b', 'var_shift.sum'])
wire('var_acc_next', 41, 'var_acc_add.q', ['var_acc.d'])
wire('variance_q', 32, 'var_shift.q', ['epsilon_add.variance'])
wire('variance_eps', 32, 'epsilon_add.q', ['invsqrt.x'])
wire('invsqrt_start', 1, 'phase_ctrl.invsqrt_start', ['invsqrt.start'], 'control')
wire('invsqrt_q', 16, 'invsqrt.q', ['invstd_ff.d'])
wire('invstd_q', 16, 'invstd_ff.q', Array.from({ length: 4 }, (_, lane) => `scale_mul${lane}.invstd`))

// Control dependencies are present in Circuit IR even though standard views may suppress their wires.
const fan = (id, source, sinks) => ctrl(id, source, sinks)
fan('x_mem_we', 'phase_ctrl.x_we', Array.from({ length: 4 }, (_, lane) => `xbuf${lane}.we`))
fan('x_mem_re', 'phase_ctrl.x_re', Array.from({ length: 4 }, (_, lane) => `xbuf${lane}.re`))
fan('mean_pipe_en', 'phase_ctrl.mean_pipe_en', ['mean_pipe.en'])
fan('mean_acc_en', 'phase_ctrl.mean_acc_en', ['mean_acc.en'])
fan('mean_acc_clear', 'phase_ctrl.mean_acc_clear', ['mean_acc.clear'])
fan('mean_ff_en', 'phase_ctrl.mean_ff_en', ['mean_ff.en'])
fan('var_pipe_en', 'phase_ctrl.var_pipe_en', ['var_pipe.en'])
fan('var_acc_en', 'phase_ctrl.var_acc_en', ['var_acc.en'])
fan('var_acc_clear', 'phase_ctrl.var_acc_clear', ['var_acc.clear'])
fan('invstd_en', 'phase_ctrl.invstd_en', ['invstd_ff.en'])
fan('norm_ff_en', 'phase_ctrl.norm_ff_en', Array.from({ length: 4 }, (_, lane) => `norm_ff${lane}.en`))
fan('affine_fire', 'phase_ctrl.affine_fire', [...Array.from({ length: 4 }, (_, lane) => [`affine_mac${lane}.en`, `out_ff${lane}.en`]).flat()])
fan('norm_valid_d', 'phase_ctrl.norm_valid_d', ['norm_valid_ff.d'])
fan('norm_valid_en', 'phase_ctrl.norm_valid_en', ['norm_valid_ff.en'])
fan('out_valid_d', 'phase_ctrl.out_valid_d', ['out_valid_ff.d'])
fan('out_valid_en', 'phase_ctrl.out_valid_en', ['out_valid_ff.en'])
wire('norm_valid_q', 1, 'norm_valid_ff.q', ['phase_ctrl.norm_valid_q'], 'control')
wire('out_valid_q', 1, 'out_valid_ff.q', ['phase_ctrl.out_valid_q', '@.y_valid'], 'control')
// The data registers' asynchronous reset pins all share the active-low top reset.
// clear/en controls for row and accumulation state are distinct from reset.
const groups = [
  { id: 'activation_storage', label: 'Activation storage and addressing', reason: 'One stored 128-value row, striped across four lanes and reread in later passes.', member_ids: ['xbuf0','xbuf1','xbuf2','xbuf3','row_addr_inc','row_addr_ff'] },
  { id: 'mean_statistics', label: 'Mean reduction and state', reason: 'Balanced four-lane reduction, chunk staging, and row accumulation.', member_ids: ['mean_pair0','mean_pair1','mean_tree','mean_pipe','mean_acc_add','mean_acc','mean_shift','mean_ff'] },
  { id: 'centered_variance', label: 'Centered variance and inverse standard deviation', reason: 'Four subtract/square lanes, reduction, row accumulation, epsilon, and one shared inverse-square-root resource.', member_ids: [...Array.from({length:4},(_,i)=>[`vcenter${i}`,`vsquare${i}`]).flat(),'var_pair0','var_pair1','var_tree','var_pipe','var_acc_add','var_acc','var_shift','epsilon_add','invsqrt','invstd_ff'] },
  { id: 'normalize_affine', label: 'Four-lane normalize and affine output', reason: 'Four parallel centered/scaled lanes, held normalized values, coefficient MACs, and ready/valid output state.', member_ids: [...Array.from({length:4},(_,i)=>[`ncenter${i}`,`scale_mul${i}`,`scale_round${i}`,`norm_ff${i}`,`affine_mac${i}`,`out_ff${i}`]).flat(),'norm_valid_ff','out_valid_ff'] },
  { id: 'sequencer', label: 'Pass sequencer', reason: 'Coordinates three row passes, shared SRAM ownership, inverse-square-root completion, and stream handshakes.', member_ids: ['phase_ctrl'] },
]
const flatGroups = groups.flatMap((g) => g.member_ids)
if (flatGroups.length !== instances.length || new Set(flatGroups).size !== instances.length) throw new Error('functional groups must cover all resources exactly once')

const circuit = {
  schema_version: '0.1', revision: 'ln4x128-v1', source: 'Synthetic LayerNorm accelerator proposal; references and assumptions are in spec.md and references.md',
  assumptions: [
    'One 128-element signed Q5.10 row is processed as four lanes for 32 beats per pass.',
    'The activation SRAM is reused sequentially for capture, centered variance, and affine normalization; v1 does not overlap rows.',
    'Mean and variance are each computed from all 128 values; centered variance uses a second memory pass.',
    'Epsilon is fixed at 2^-10 in Q10.20; inverse-square-root hardware approximation and error bound are TBD.',
    'Gamma and beta are supplied by a synchronized external coefficient stream during affine retirement.',
    'Each output lane is signed Q5.10 and saturates after affine scaling and bias; the reference rounding is round-to-nearest-even.',
    'The phase controller is an abstract FSM contract, not verified RTL; reset is synchronous active-low and cancels any active row.',
    'The shared inverse-square-root unit has unspecified internal implementation and latency.',
  ],
  top_module_id: 'layernorm128',
  modules: [{ id: 'layernorm128', name: 'LayerNorm Engine / 128 values, 4 lanes', instances, ports: topPorts, nets, groups: groups.map((g) => ({ ...g, parent_module_id: 'layernorm128' })) }],
}
const operations = {
  CaptureMean: [
    ['x0_fanout x1_fanout x2_fanout x3_fanout mean_pair0_q mean_pair1_q mean_tree_q mean_acc_next', 'Accept four activations, write the row SRAM, and accumulate the signed row sum'],
    ['row_addr_q x_mem_we mean_acc_clear mean_ff_en', 'Index the 32-beat row and retain the completed mean'],
  ],
  CenteredVariance: [
    ['xbuf0_read xbuf1_read xbuf2_read xbuf3_read mean_q vcenter0_q vcenter1_q vcenter2_q vcenter3_q', 'Reread the row and subtract the completed mean in four lanes'],
    ['vsquare0_q vsquare1_q vsquare2_q vsquare3_q var_pair0_q var_pair1_q var_tree_q var_acc_next', 'Square centered values, reduce each beat, and accumulate the row variance'],
    ['variance_q variance_eps invsqrt_q invstd_q', 'Divide by 128, add epsilon, compute the shared inverse standard deviation, and retain it'],
  ],
  NormalizeAffine: [
    ['xbuf0_read xbuf1_read xbuf2_read xbuf3_read mean_q ncenter0_q ncenter1_q ncenter2_q ncenter3_q', 'Reread the row and center all four lanes'],
    ['invstd_q scale_mul0_q scale_mul1_q scale_mul2_q scale_mul3_q scale_round0_q scale_round1_q scale_round2_q scale_round3_q', 'Scale by the shared inverse standard deviation and requantize to Q5.10'],
    ['gamma0_in gamma1_in gamma2_in gamma3_in beta0_in beta1_in beta2_in beta3_in affine_mac0_q affine_mac1_q affine_mac2_q affine_mac3_q out_ff0_q out_ff1_q out_ff2_q out_ff3_q', 'Apply per-element gamma/beta and hold the four outputs under backpressure'],
  ],
  OutputStall: [
    ['norm_valid_q coef_valid_in coef_ready_out affine_fire out_valid_q y_ready_in out_valid_d', 'Hold coefficients and normalized lanes until the affine/output handshake can advance'],
  ],
}

const portMap = new Map()
for (const item of instances) for (const port of item.ports) portMap.set(`${item.id}.${port.id}`, port)
for (const port of topPorts) portMap.set(`@.${port.id}`, port)
for (const net of nets) {
  const srcKey = `${net.source.instance_id ?? '@'}.${net.source.port_id}`
  const src = portMap.get(srcKey)
  if (!src || src.width_bits !== net.physical_width_bits || src.kind !== net.kind) throw new Error(`${net.id}: invalid source ${srcKey}`)
  if (net.source.instance_id ? src.direction !== 'out' : src.direction !== 'in') throw new Error(`${net.id}: source direction ${srcKey}`)
  for (const dst of net.sinks) {
    const dstKey = `${dst.instance_id ?? '@'}.${dst.port_id}`
    const port = portMap.get(dstKey)
    if (!port || port.width_bits !== net.physical_width_bits || port.kind !== net.kind) throw new Error(`${net.id}: invalid sink ${dstKey}`)
    if (dst.instance_id ? port.direction !== 'in' : port.direction !== 'out') throw new Error(`${net.id}: sink direction ${dstKey}`)
  }
}
for (const [key, port] of portMap) {
  const isInstancePort = !key.startsWith('@.')
  const isSource = port.direction === (isInstancePort ? 'out' : 'in')
  if (isSource ? !sourceUse.has(key) : !sinkUse.has(key)) throw new Error(`unconnected port ${key}`)
}
for (const [name, steps] of Object.entries(operations)) for (const [i, [ids]] of steps.entries()) for (const id of ids.split(' ')) if (!nets.some((net) => net.id === id)) throw new Error(`${name}[${i}]: operation references unknown Net ${id}`)

const inventory = {
  fixture: 'ln4x128-v1', status: 'synthetic proposal; not golden', instance_count: instances.length, net_count: nets.length,
  net_kinds: Object.fromEntries([...new Set(nets.map((net) => net.kind))].map((kind) => [kind, nets.filter((net) => net.kind === kind).length])),
  groups: groups.map(({ id, label, member_ids }) => ({ id, label, resource_count: member_ids.length, members: member_ids })),
  expected: { row_elements: 128, lanes: 4, beats_per_pass: 32, activation_sram_lanes: 4, mean_pair_adders: 2, variance_center_square_lanes: 4, inverse_sqrt_units: 1, normalize_lanes: 4, affine_mac_lanes: 4, operation_scenarios: Object.keys(operations) },
}
fs.writeFileSync(path.join(dir, 'circuit.json'), JSON.stringify(circuit, null, 2) + '\n')
fs.writeFileSync(path.join(dir, 'operations.json'), JSON.stringify(operations, null, 2) + '\n')
fs.writeFileSync(path.join(dir, 'resource-inventory.json'), JSON.stringify(inventory, null, 2) + '\n')
console.log(JSON.stringify({ instances: instances.length, nets: nets.length, net_kinds: inventory.net_kinds, groups: groups.map(({ id, member_ids }) => [id, member_ids.length]), operations: Object.keys(operations).length }, null, 2))
