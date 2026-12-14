import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const circuit = JSON.parse(fs.readFileSync(path.join(dir, 'circuit.json'), 'utf8'))
const operations = JSON.parse(fs.readFileSync(path.join(dir, 'operations.json'), 'utf8'))
const [top] = circuit.modules.filter((m) => m.id === circuit.top_module_id)
const fail = (message) => { throw new Error(message) }
const assert = (condition, message) => { if (!condition) fail(message) }
const instances = new Map(top.instances.map((n) => [n.id, n]))
const nets = new Map(top.nets.map((n) => [n.id, n]))
const ports = new Map()
for (const instance of top.instances) for (const port of instance.ports)
  ports.set(`${instance.id}.${port.id}`, { ...port, instance_id: instance.id })
for (const port of top.ports) ports.set(`@.${port.id}`, { ...port, instance_id: null })
assert(instances.size === top.instances.length, 'duplicate instance id')
assert(nets.size === top.nets.length, 'duplicate net id')

const sourceUses = new Map()
const sinkUses = new Map()
const key = (endpoint) => `${endpoint.instance_id ?? '@'}.${endpoint.port_id}`
for (const net of top.nets) {
  assert(net.payload_width_bits <= net.physical_width_bits, `${net.id}: payload exceeds physical width`)
  const source = key(net.source)
  assert(ports.has(source), `${net.id}: missing source port ${source}`)
  assert(!sourceUses.has(source), `${source}: driven by multiple nets`)
  sourceUses.set(source, net.id)
  const src = ports.get(source)
  assert(src.width_bits === net.physical_width_bits && src.kind === net.kind, `${net.id}: source width/kind mismatch`)
  if (src.instance_id) assert(src.direction === 'out', `${net.id}: source direction mismatch at ${source}`)
  else assert(src.direction === 'in', `${net.id}: top-level source direction mismatch at ${source}`)
  assert(net.sinks.length > 0, `${net.id}: no sinks`)
  for (const endpoint of net.sinks) {
    const sink = key(endpoint)
    assert(ports.has(sink), `${net.id}: missing sink port ${sink}`)
    assert(!sinkUses.has(sink), `${sink}: connected to multiple nets`)
    sinkUses.set(sink, net.id)
    const dst = ports.get(sink)
    assert(dst.width_bits === net.physical_width_bits && dst.kind === net.kind, `${net.id}: sink width/kind mismatch at ${sink}`)
    if (dst.instance_id) assert(dst.direction === 'in', `${net.id}: sink direction mismatch at ${sink}`)
    else assert(dst.direction === 'out', `${net.id}: top-level sink direction mismatch at ${sink}`)
  }
}
for (const [ref, port] of ports) {
  const sourcePort = port.instance_id ? port.direction === 'out' : port.direction === 'in'
  const connected = sourcePort ? sourceUses.has(ref) : sinkUses.has(ref)
  assert(connected, `unconnected ${ref}`)
}

function hasNet(id, source, sinks, width, kind = 'data') {
  const net = nets.get(id)
  assert(net, `missing net ${id}`)
  assert(key(net.source) === source, `${id}: unexpected source ${key(net.source)}`)
  assert(net.physical_width_bits === width && net.kind === kind, `${id}: width/kind mismatch`)
  const actual = net.sinks.map(key).sort()
  const expected = [...sinks].sort()
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${id}: endpoint map mismatch`)
}
function hasSink(id, sink) {
  const net = nets.get(id)
  assert(net && net.sinks.some((e) => key(e) === sink), `${id}: missing ${sink}`)
}

assert(top.instances.length === 65, `resource count ${top.instances.length}, expected 65`)
assert(top.nets.length === 102, `net count ${top.nets.length}, expected 102`)
assert(top.ports.length === 12, `top-level port count ${top.ports.length}, expected 12`)
assert(top.instances.filter((n) => n.type === 'memory').length === 16, 'expected 16 striped SRAM banks')
assert(top.instances.filter((n) => n.type === 'switch').length === 11, 'expected score/rowmax/exp bank selectors')
assert(top.groups.length === 4, 'expected four disjoint functional groups')
const grouped = top.groups.flatMap((g) => g.member_ids)
assert(grouped.length === top.instances.length && new Set(grouped).size === top.instances.length, 'groups must cover each instance exactly once')

for (let lane = 0; lane < 4; lane++) {
  hasNet(`score_in${lane}`, `@.score${lane}`, [`score_a${lane}.d`, `score_b${lane}.d`, `max_cmp${lane < 2 ? 0 : 1}.${lane % 2 ? 'b' : 'a'}`], 16)
  hasNet(`selected_score${lane}`, `score_mux${lane}.q`, [`subtract${lane}.score`], 16)
  hasNet(`score_difference${lane}`, `subtract${lane}.q`, [`exp_pwl${lane}.x`], 17)
  hasNet(`exp_approx${lane}`, `exp_pwl${lane}.q`, [`exp_ff${lane}.d`], 16)
  hasNet(`selected_exp${lane}`, `exp_mux${lane}.q`, [`divide${lane}.numerator`], 16)
  hasNet(`probability${lane}`, `divide${lane}.q`, [`prob_ff${lane}.d`], 16)
  hasNet(`prob_output${lane}`, `prob_ff${lane}.q`, [`@.prob${lane}`], 16)
  hasSink(`exp_value${lane}`, `sum_l0_${lane < 2 ? 0 : 1}.${lane % 2 ? 'b' : 'a'}`)
  hasSink(`exp_value${lane}`, `exp_a${lane}.d`)
  hasSink(`exp_value${lane}`, `exp_b${lane}.d`)
}

hasNet('max_partial_0', 'max_cmp0.q', ['max_cmp2.a'], 16)
hasNet('max_partial_1', 'max_cmp1.q', ['max_cmp2.b'], 16)
hasNet('max_chunk', 'max_cmp2.q', ['chunk_max_ff.d'], 16)
hasNet('max_chunk_q', 'chunk_max_ff.q', ['rowmax_update.candidate'], 16)
hasNet('rowmax_previous', 'rowmax_bank_mux.q', ['rowmax_update.previous'], 16)
hasNet('rowmax_next', 'rowmax_update.q', ['rowmax_a.d', 'rowmax_b.d'], 16)
hasNet('selected_max', 'rowmax_read_mux.q', ['subtract0.max', 'subtract1.max', 'subtract2.max', 'subtract3.max'], 16)
hasNet('sum_chunk', 'sum_l1.q', ['sum_pipe_ff.d'], 18)
hasNet('sum_chunk_q', 'sum_pipe_ff.q', ['sum_update.chunk'], 18)
hasNet('sum_acc_next', 'sum_update.q', ['sum_acc.d'], 22)
hasNet('sum_completed', 'sum_acc.q', ['sum_update.previous', 'sum_total_a.d', 'sum_total_b.d'], 22)
hasNet('selected_sum_total', 'sum_total_mux.q', ['divide0.denominator', 'divide1.denominator', 'divide2.denominator', 'divide3.denominator'], 22)

for (let lane = 0; lane < 4; lane++) {
  const scoreA = instances.get(`score_a${lane}`)
  const scoreB = instances.get(`score_b${lane}`)
  const expA = instances.get(`exp_a${lane}`)
  const expB = instances.get(`exp_b${lane}`)
  for (const m of [scoreA, scoreB, expA, expB]) {
    assert(m.ports.find((p) => p.id === 'addr_w').width_bits === 4, `${m.id}: row write address must be 4 bits`)
    assert(m.ports.find((p) => p.id === 'addr_r').width_bits === 4, `${m.id}: row read address must be 4 bits`)
  }
}

const netIds = new Set(top.nets.map((n) => n.id))
for (const [op, steps] of Object.entries(operations)) {
  assert(/^[A-Za-z][A-Za-z0-9_-]*$/.test(op), `invalid operation id ${op}`)
  assert(Array.isArray(steps) && steps.length > 0, `${op}: empty operation`)
  for (const [i, step] of steps.entries()) {
    assert(Array.isArray(step) && step.length === 2 && typeof step[0] === 'string' && typeof step[1] === 'string', `${op} step ${i}: malformed`)
    for (const ref of step[0].split(' ')) assert(netIds.has(ref), `${op} step ${i}: unknown Net ${ref}`)
  }
}

console.log(JSON.stringify({ status: 'PASS_TOPOLOGY_ONLY', instances: top.instances.length, nets: top.nets.length, endpoints: ports.size, groups: top.groups.length, operations: Object.keys(operations).length, limits: ['does not validate approximation coefficients or error', 'does not prove cycle-level bank ownership or ready/valid implementation', 'does not establish physical design or RTL equivalence'] }, null, 2))
