import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const p = (id, direction, width_bits, kind = 'data') => ({ id, direction, width_bits, kind })
const data = (id, direction, width) => p(id, direction, width, 'data')
const ctrl = (id, direction) => p(id, direction, 1, 'control')
const clock = p('clk', 'in', 1, 'clock')
const reset = p('rst', 'in', 1, 'reset')

function moduleDef(id, name, ports = []) {
  return { id, name, ports, instances: [], nets: [], groups: [] }
}

function addResource(m, id, type, label, ports, detail = '') {
  const instance = { id, type, label, ports }
  if (detail) instance.detail = detail
  m.instances.push(instance)
  return instance
}

function addModuleInstance(m, id, label, moduleRef, modulePorts) {
  m.instances.push({ id, type: 'module', label, module_ref: moduleRef, ports: modulePorts.map((x) => ({ ...x })) })
}

function addGroup(m, id, label, member_ids, reason) {
  m.groups.push({ parent_module_id: m.id, id, label, member_ids, reason })
}

function endpoint(m, ref, role) {
  const split = ref.indexOf('.')
  if (split < 1) throw new Error(`${m.id}: malformed endpoint ${ref}`)
  const owner = ref.slice(0, split)
  const port_id = ref.slice(split + 1)
  const ports = owner === '@' ? m.ports : m.instances.find((i) => i.id === owner)?.ports
  const port = ports?.find((x) => x.id === port_id)
  if (!port) throw new Error(`${m.id}: missing endpoint ${ref}`)
  const source = owner === '@' ? port.direction === 'in' : port.direction === 'out'
  if (source !== (role === 'source')) throw new Error(`${m.id}: wrong endpoint direction for ${role} ${ref}`)
  return { instance_id: owner === '@' ? null : owner, port_id, width_bits: port.width_bits, kind: port.kind }
}

function wire(m, id, sourceRef, sinkRefs) {
  const src = endpoint(m, sourceRef, 'source')
  const sinks = sinkRefs.map((ref) => endpoint(m, ref, 'sink'))
  if (!sinks.length) throw new Error(`${m.id}.${id}: no sinks`)
  for (const dst of sinks) {
    if (dst.width_bits !== src.width_bits || dst.kind !== src.kind)
      throw new Error(`${m.id}.${id}: width/kind mismatch ${src.width_bits}/${src.kind} -> ${dst.width_bits}/${dst.kind}`)
  }
  m.nets.push({
    id,
    kind: src.kind,
    source: { instance_id: src.instance_id, port_id: src.port_id },
    sinks: sinks.map(({ instance_id, port_id }) => ({ instance_id, port_id })),
    payload_width_bits: src.width_bits,
    physical_width_bits: src.width_bits,
  })
}

function checkModule(m) {
  const driven = new Set()
  const sunk = new Set()
  const key = (e) => `${e.instance_id ?? '@'}.${e.port_id}`
  for (const net of m.nets) {
    const source = key(net.source)
    if (driven.has(source)) throw new Error(`${m.id}: source ${source} drives multiple Nets`)
    driven.add(source)
    for (const sink of net.sinks) {
      const target = key(sink)
      if (sunk.has(target)) throw new Error(`${m.id}: sink ${target} is connected more than once`)
      sunk.add(target)
    }
  }
  const allPorts = [
    ...m.ports.map((x) => ({ owner: '@', ...x })),
    ...m.instances.flatMap((i) => i.ports.map((x) => ({ owner: i.id, ...x }))),
  ]
  for (const port of allPorts) {
    const ref = `${port.owner}.${port.id}`
    const isSource = port.owner === '@' ? port.direction === 'in' : port.direction === 'out'
    if (isSource ? !driven.has(ref) : !sunk.has(ref)) throw new Error(`${m.id}: unconnected ${ref} (${port.direction}/${port.kind})`)
  }
}

function buildPcModule() {
  const ports = [
    data('req_in', 'in', 97), ctrl('req_valid', 'in'), ctrl('req_ready', 'out'),
    data('write_data_in', 'in', 256), ctrl('write_valid', 'in'), ctrl('write_ready', 'out'),
    data('response_out', 'out', 272), ctrl('response_valid', 'out'), ctrl('response_ready', 'in'),
    data('cmd_out', 'out', 32), ctrl('cmd_valid', 'out'), ctrl('cmd_grant', 'in'),
    data('dq_in', 'in', 64), ctrl('dq_in_valid', 'in'), ctrl('dq_ready', 'in'),
    data('dq_out', 'out', 64), ctrl('dq_out_enable', 'out'), clock, reset,
  ]
  const m = moduleDef('pseudo_channel', 'HBM2 pseudo-channel / bank state, BL4 and response', ports)
  addResource(m, 'request_q', 'fifo', 'Request FIFO / 8 entries', [clock, reset, data('din', 'in', 97), ctrl('push', 'in'), ctrl('ready', 'out'), data('dout', 'out', 97), ctrl('valid', 'out'), ctrl('pop', 'in')], 'depth 8 / request + client tag')
  addResource(m, 'request_decode', 'compute', 'Request field decode', [data('req', 'in', 97), data('address', 'out', 48), data('opcode', 'out', 2), data('tag', 'out', 9), data('byte_enable', 'out', 32), data('reserved', 'out', 6)])
  addResource(m, 'address_map', 'compute', 'Bank / row / column map', [data('address', 'in', 48), data('bank', 'out', 8), data('row', 'out', 16), data('column', 'out', 12)], 'device-dependent fields')
  addResource(m, 'bank_state', 'memory', 'Bank state table', [clock, reset, data('lookup_bank', 'in', 8), data('update_bank', 'in', 8), data('update_row', 'in', 16), ctrl('update', 'in'), data('open_row', 'out', 16), data('status', 'out', 8)], 'abstract indexed table / bank count TBD')
  addResource(m, 'row_compare', 'compute', 'Open-row comparator', [data('requested_row', 'in', 16), data('open_row', 'in', 16), ctrl('hit', 'out')])
  addResource(m, 'timing_counter', 'register', 'Timing age counter', [clock, reset, ctrl('tick', 'in'), data('age', 'out', 16)], 'timing values parameterized')
  addResource(m, 'refresh_counter', 'register', 'Refresh interval counter', [clock, reset, ctrl('tick', 'in'), data('age', 'out', 16)], 'interval parameterized')
  addResource(m, 'refresh_due', 'compute', 'Refresh due detector', [data('age', 'in', 16), ctrl('due', 'out')])
  addResource(m, 'timing_eligibility', 'compute', 'Command timing eligibility', [data('opcode', 'in', 2), data('age', 'in', 16), data('bank_status', 'in', 8), ctrl('refresh_due', 'in'), ctrl('eligible', 'out')], 'no numeric JEDEC timing constants selected')
  addResource(m, 'protocol_guard', 'control', 'Request protocol guard', [data('address', 'in', 48), data('byte_enable', 'in', 32), data('reserved', 'in', 6), ctrl('valid', 'out')], 'aligned full-line read/write only')
  addResource(m, 'scheduler', 'control', 'Per-PC bank scheduler', [
    ctrl('request_valid', 'in'), ctrl('write_available', 'in'), data('opcode', 'in', 2),
    data('bank', 'in', 8), data('row', 'in', 16), data('column', 'in', 12), data('bank_status', 'in', 8),
    ctrl('row_hit', 'in'), ctrl('timing_ok', 'in'), ctrl('protocol_ok', 'in'), ctrl('refresh_due', 'in'),
    data('age', 'in', 16), ctrl('command_grant', 'in'),
    data('command', 'out', 40), ctrl('command_push', 'out'), ctrl('accept', 'out'),
    data('next_row', 'out', 16), ctrl('bank_update', 'out'), ctrl('timer_tick', 'out'),
    ctrl('refresh_tick', 'out'), ctrl('read_issue', 'out'), ctrl('write_start', 'out'), data('write_status', 'out', 2),
  ], 'row policy and command timing left parameterized')
  addResource(m, 'command_encode', 'compute', 'DRAM command / address encode', [data('scheduled', 'in', 40), data('ca_word', 'out', 32)], 'abstract CAC encoding')
  addResource(m, 'command_q', 'fifo', 'Per-PC command queue', [clock, reset, data('din', 'in', 32), ctrl('push', 'in'), data('dout', 'out', 32), ctrl('valid', 'out'), ctrl('pop', 'in')])
  addResource(m, 'write_q', 'fifo', 'Write BL4 queue / 8 lines', [clock, reset, data('din', 'in', 256), ctrl('push', 'in'), ctrl('ready', 'out'), data('dout', 'out', 256), ctrl('valid', 'out'), ctrl('pop', 'in')], 'depth 8 / one 256-bit line per BL4 write')
  addResource(m, 'write_beat_counter', 'register', 'Write beat index', [clock, reset, ctrl('advance', 'in'), data('beat', 'out', 2)])
  addResource(m, 'write_serializer', 'compute', 'BL4 write serializer', [data('line', 'in', 256), ctrl('valid', 'in'), data('beat', 'in', 2), ctrl('start', 'in'), ctrl('ready', 'in'), data('dq', 'out', 64), ctrl('dq_enable', 'out'), ctrl('advance', 'out'), ctrl('done', 'out')], '256-bit line -> four 64-bit beats')
  addResource(m, 'read_beat_counter', 'register', 'Read beat index', [clock, reset, ctrl('advance', 'in'), data('beat', 'out', 2)])
  addResource(m, 'read_assembler', 'memory', 'BL4 read capture / assembler', [clock, reset, data('dq', 'in', 64), ctrl('valid', 'in'), data('beat', 'in', 2), data('line', 'out', 256), ctrl('advance', 'out'), ctrl('complete', 'out')], 'four 64-bit beats -> one 256-bit line')
  addResource(m, 'read_tag_q', 'fifo', 'Read return tag queue / 16 tags', [clock, reset, data('din', 'in', 9), ctrl('push', 'in'), data('dout', 'out', 9), ctrl('pop', 'in')], 'client bit + transaction tag')
  addResource(m, 'write_tag_q', 'fifo', 'Write completion tag queue / 16 tags', [clock, reset, data('din', 'in', 9), ctrl('push', 'in'), data('dout', 'out', 9), ctrl('pop', 'in')], 'client bit + transaction tag')
  addResource(m, 'write_status_q', 'fifo', 'Write completion status queue', [clock, reset, data('din', 'in', 2), ctrl('push', 'in'), data('dout', 'out', 2), ctrl('pop', 'in')])
  addResource(m, 'response_pack', 'switch', 'Read / write response pack', [data('read_line', 'in', 256), data('read_tag', 'in', 9), ctrl('read_done', 'in'), data('write_tag', 'in', 9), data('write_status', 'in', 2), ctrl('write_done', 'in'), data('response', 'out', 272), ctrl('valid', 'out')], 'read: line + tag; write: status + tag')
  addResource(m, 'response_q', 'fifo', 'PC response queue', [clock, reset, data('din', 'in', 272), ctrl('push', 'in'), data('dout', 'out', 272), ctrl('valid', 'out'), ctrl('pop', 'in')])

  const W = (id, src, ...sinks) => wire(m, id, src, sinks)
  const clkSinks = m.instances.flatMap((i) => i.ports.some((x) => x.id === 'clk') ? [`${i.id}.clk`] : [])
  const rstSinks = m.instances.flatMap((i) => i.ports.some((x) => x.id === 'rst') ? [`${i.id}.rst`] : [])
  W('clock_tree', '@.clk', ...clkSinks)
  W('reset_tree', '@.rst', ...rstSinks)
  W('request_input', '@.req_in', 'request_q.din')
  W('request_push', '@.req_valid', 'request_q.push')
  W('request_ready', 'request_q.ready', '@.req_ready')
  W('request_data', 'request_q.dout', 'request_decode.req')
  W('request_valid', 'request_q.valid', 'scheduler.request_valid')
  W('request_pop', 'scheduler.accept', 'request_q.pop')
  W('decoded_address', 'request_decode.address', 'address_map.address', 'protocol_guard.address')
  W('decoded_opcode', 'request_decode.opcode', 'scheduler.opcode', 'timing_eligibility.opcode')
  W('decoded_tag', 'request_decode.tag', 'read_tag_q.din', 'write_tag_q.din')
  W('decoded_mask', 'request_decode.byte_enable', 'protocol_guard.byte_enable')
  W('decoded_reserved', 'request_decode.reserved', 'protocol_guard.reserved')
  W('mapped_bank', 'address_map.bank', 'bank_state.lookup_bank', 'bank_state.update_bank', 'scheduler.bank')
  W('mapped_row', 'address_map.row', 'row_compare.requested_row', 'scheduler.row')
  W('mapped_column', 'address_map.column', 'scheduler.column')
  W('open_row', 'bank_state.open_row', 'row_compare.open_row')
  W('bank_status', 'bank_state.status', 'timing_eligibility.bank_status', 'scheduler.bank_status')
  W('row_hit', 'row_compare.hit', 'scheduler.row_hit')
  W('timing_age', 'timing_counter.age', 'timing_eligibility.age', 'scheduler.age')
  W('refresh_age', 'refresh_counter.age', 'refresh_due.age')
  W('refresh_due_signal', 'refresh_due.due', 'timing_eligibility.refresh_due', 'scheduler.refresh_due')
  W('timing_eligibility_signal', 'timing_eligibility.eligible', 'scheduler.timing_ok')
  W('protocol_valid', 'protocol_guard.valid', 'scheduler.protocol_ok')
  W('scheduler_command', 'scheduler.command', 'command_encode.scheduled')
  W('command_word', 'command_encode.ca_word', 'command_q.din')
  W('command_push', 'scheduler.command_push', 'command_q.push')
  W('command_output', 'command_q.dout', '@.cmd_out')
  W('command_valid', 'command_q.valid', '@.cmd_valid')
  W('command_grant', '@.cmd_grant', 'command_q.pop', 'scheduler.command_grant')
  W('bank_update_row', 'scheduler.next_row', 'bank_state.update_row')
  W('bank_update_enable', 'scheduler.bank_update', 'bank_state.update')
  W('timer_enable', 'scheduler.timer_tick', 'timing_counter.tick')
  W('refresh_timer_enable', 'scheduler.refresh_tick', 'refresh_counter.tick')
  W('write_data_input', '@.write_data_in', 'write_q.din')
  W('write_data_push', '@.write_valid', 'write_q.push')
  W('write_data_ready', 'write_q.ready', '@.write_ready')
  W('write_data_line', 'write_q.dout', 'write_serializer.line')
  W('write_data_valid', 'write_q.valid', 'write_serializer.valid', 'scheduler.write_available')
  W('write_beat', 'write_beat_counter.beat', 'write_serializer.beat')
  W('write_start', 'scheduler.write_start', 'write_serializer.start', 'write_tag_q.push', 'write_status_q.push')
  W('write_ready', '@.dq_ready', 'write_serializer.ready')
  W('write_dq', 'write_serializer.dq', '@.dq_out')
  W('write_dq_enable', 'write_serializer.dq_enable', '@.dq_out_enable')
  W('write_beat_advance', 'write_serializer.advance', 'write_beat_counter.advance')
  W('write_done', 'write_serializer.done', 'write_q.pop', 'write_tag_q.pop', 'write_status_q.pop', 'response_pack.write_done')
  W('write_tag', 'write_tag_q.dout', 'response_pack.write_tag')
  W('write_status_in', 'scheduler.write_status', 'write_status_q.din')
  W('write_status_out', 'write_status_q.dout', 'response_pack.write_status')
  W('read_dq', '@.dq_in', 'read_assembler.dq')
  W('read_dq_valid', '@.dq_in_valid', 'read_assembler.valid')
  W('read_beat', 'read_beat_counter.beat', 'read_assembler.beat')
  W('read_beat_advance', 'read_assembler.advance', 'read_beat_counter.advance')
  W('read_line', 'read_assembler.line', 'response_pack.read_line')
  W('read_done', 'read_assembler.complete', 'read_tag_q.pop', 'response_pack.read_done')
  W('read_issue', 'scheduler.read_issue', 'read_tag_q.push')
  W('read_tag', 'read_tag_q.dout', 'response_pack.read_tag')
  W('response_data', 'response_pack.response', 'response_q.din')
  W('response_push', 'response_pack.valid', 'response_q.push')
  W('response_output', 'response_q.dout', '@.response_out')
  W('response_valid', 'response_q.valid', '@.response_valid')
  W('response_consume', '@.response_ready', 'response_q.pop')
  addGroup(m, 'requestAndState', 'Request, address and bank state', ['request_q', 'request_decode', 'address_map', 'bank_state', 'row_compare'], 'Per-PC command context and persistent open-row state')
  addGroup(m, 'commandControl', 'Timing, refresh and command issue', ['timing_counter', 'refresh_counter', 'refresh_due', 'timing_eligibility', 'protocol_guard', 'scheduler', 'command_encode', 'command_q'], 'State and eligibility remain explicit around the scheduler')
  addGroup(m, 'dataAndReturn', 'BL4 data and tagged response', ['write_q', 'write_beat_counter', 'write_serializer', 'read_beat_counter', 'read_assembler', 'read_tag_q', 'write_tag_q', 'write_status_q', 'response_pack', 'response_q'], 'Independent 64-bit DQ beats and 256-bit request-side lines')
  return m
}

function buildPairModule(pcPorts) {
  const ports = []
  for (const n of [0, 1]) ports.push(
    data(`req${n}`, 'in', 97), ctrl(`req${n}_valid`, 'in'), ctrl(`req${n}_ready`, 'out'),
    data(`write${n}`, 'in', 256), ctrl(`write${n}_valid`, 'in'), ctrl(`write${n}_ready`, 'out'),
    data(`response${n}`, 'out', 272), ctrl(`response${n}_valid`, 'out'), ctrl(`response${n}_ready`, 'in'),
    data(`dq${n}_in`, 'in', 64), ctrl(`dq${n}_in_valid`, 'in'), ctrl(`dq${n}_ready`, 'in'),
    data(`dq${n}_out`, 'out', 64), ctrl(`dq${n}_oe`, 'out'),
  )
  ports.push(data('cac', 'out', 32), ctrl('cac_valid', 'out'), ctrl('cac_ready', 'in'), clock, reset)
  const m = moduleDef('controller_pair', 'Two HBM2 pseudo-channels / shared CAC, independent DQ', ports)
  for (const n of [0, 1]) addModuleInstance(m, `pc${n}`, `Pseudo-channel ${n}`, 'pseudo_channel', pcPorts)
  addResource(m, 'cac_arbiter', 'switch', 'Shared CAC round-robin arbiter', [
    clock, reset, data('cmd0', 'in', 32), ctrl('valid0', 'in'), data('cmd1', 'in', 32), ctrl('valid1', 'in'),
    ctrl('ready', 'in'), data('cac', 'out', 32), ctrl('cac_valid', 'out'), ctrl('grant0', 'out'), ctrl('grant1', 'out'),
  ], 'selects one PC command; DQ remains per-PC')
  const W = (id, src, ...sinks) => wire(m, id, src, sinks)
  const mapForPc = (n) => [
    [`@.req${n}`, `pc${n}.req_in`], [`@.req${n}_valid`, `pc${n}.req_valid`], [`pc${n}.req_ready`, `@.req${n}_ready`],
    [`@.write${n}`, `pc${n}.write_data_in`], [`@.write${n}_valid`, `pc${n}.write_valid`], [`pc${n}.write_ready`, `@.write${n}_ready`],
    [`pc${n}.response_out`, `@.response${n}`], [`pc${n}.response_valid`, `@.response${n}_valid`], [`@.response${n}_ready`, `pc${n}.response_ready`],
    [`@.dq${n}_in`, `pc${n}.dq_in`], [`@.dq${n}_in_valid`, `pc${n}.dq_in_valid`], [`@.dq${n}_ready`, `pc${n}.dq_ready`],
    [`pc${n}.dq_out`, `@.dq${n}_out`], [`pc${n}.dq_out_enable`, `@.dq${n}_oe`],
  ].forEach(([s, d], i) => W(`pc${n}_boundary_${i}`, s, d))
  mapForPc(0); mapForPc(1)
  W('pc0_command', 'pc0.cmd_out', 'cac_arbiter.cmd0')
  W('pc0_command_valid', 'pc0.cmd_valid', 'cac_arbiter.valid0')
  W('pc1_command', 'pc1.cmd_out', 'cac_arbiter.cmd1')
  W('pc1_command_valid', 'pc1.cmd_valid', 'cac_arbiter.valid1')
  W('cac_ready', '@.cac_ready', 'cac_arbiter.ready')
  W('cac_output', 'cac_arbiter.cac', '@.cac')
  W('cac_output_valid', 'cac_arbiter.cac_valid', '@.cac_valid')
  W('cac_grant0', 'cac_arbiter.grant0', 'pc0.cmd_grant')
  W('cac_grant1', 'cac_arbiter.grant1', 'pc1.cmd_grant')
  W('controller_clock', '@.clk', 'pc0.clk', 'pc1.clk', 'cac_arbiter.clk')
  W('controller_reset', '@.rst', 'pc0.rst', 'pc1.rst', 'cac_arbiter.rst')
  addGroup(m, 'pcMembers', 'Repeated pseudo-channel instances', ['pc0', 'pc1'], 'Two 64-bit DQ paths share only the CAC arbiter')
  addGroup(m, 'sharedCommand', 'Shared command/address/control', ['cac_arbiter'], 'One accepted command identifies its selected pseudo-channel')
  return m
}

function buildTop(pairPorts) {
  const ports = [clock, reset]
  for (const c of [0, 1]) ports.push(
    data(`client${c}_req`, 'in', 96), ctrl(`client${c}_req_valid`, 'in'), ctrl(`client${c}_req_ready`, 'out'),
    data(`client${c}_write`, 'in', 256), ctrl(`client${c}_write_valid`, 'in'), ctrl(`client${c}_write_ready`, 'out'),
    data(`client${c}_response`, 'out', 272), ctrl(`client${c}_response_valid`, 'out'), ctrl(`client${c}_response_ready`, 'in'),
  )
  for (const n of [0, 1, 2, 3]) ports.push(
    data(`pc${n}_dq_in`, 'in', 64), ctrl(`pc${n}_dq_valid`, 'in'), ctrl(`pc${n}_dq_ready`, 'in'),
    data(`pc${n}_dq_out`, 'out', 64), ctrl(`pc${n}_dq_oe`, 'out'),
  )
  for (const pair of [0, 1]) ports.push(data(`pair${pair}_cac`, 'out', 32), ctrl(`pair${pair}_cac_valid`, 'out'), ctrl(`pair${pair}_cac_ready`, 'in'))
  const m = moduleDef('hbm4pc', 'HBM2 controller tile / 2 requester, 4 pseudo-channel', ports)
  addResource(m, 'client0_req_q', 'fifo', 'Client 0 command queue', [clock, reset, data('din', 'in', 96), ctrl('push', 'in'), ctrl('ready', 'out'), data('dout', 'out', 96), ctrl('valid', 'out'), ctrl('pop', 'in')], '16 request slots')
  addResource(m, 'client1_req_q', 'fifo', 'Client 1 command queue', [clock, reset, data('din', 'in', 96), ctrl('push', 'in'), ctrl('ready', 'out'), data('dout', 'out', 96), ctrl('valid', 'out'), ctrl('pop', 'in')], '16 request slots')
  addResource(m, 'client0_write_q', 'fifo', 'Client 0 write-line queue', [clock, reset, data('din', 'in', 256), ctrl('push', 'in'), ctrl('ready', 'out'), data('dout', 'out', 256), ctrl('valid', 'out'), ctrl('pop', 'in')], '256-bit BL4 line')
  addResource(m, 'client1_write_q', 'fifo', 'Client 1 write-line queue', [clock, reset, data('din', 'in', 256), ctrl('push', 'in'), ctrl('ready', 'out'), data('dout', 'out', 256), ctrl('valid', 'out'), ctrl('pop', 'in')], '256-bit BL4 line')
  addResource(m, 'master_rr', 'switch', 'Two-client request round-robin arbiter', [
    clock, reset, data('req0', 'in', 96), ctrl('valid0', 'in'), data('req1', 'in', 96), ctrl('valid1', 'in'), ctrl('ready', 'in'),
    data('request', 'out', 96), ctrl('client', 'out'), ctrl('is_write', 'out'), ctrl('valid', 'out'), ctrl('grant0', 'out'), ctrl('grant1', 'out'),
  ], 'per-client queue ordering; round-robin on eligible requests')
  addResource(m, 'append_client_tag', 'compute', 'Append requester identity', [data('request', 'in', 96), ctrl('client', 'in'), data('tagged_request', 'out', 97)])
  addResource(m, 'request_tag_key', 'compute', 'Form requester plus transaction-tag key', [data('request', 'in', 96), ctrl('client', 'in'), data('key', 'out', 9)], 'key = {client_id, request.tag[7:0]}')
  addResource(m, 'outstanding_tag_table', 'memory', 'Outstanding tag scoreboard', [
    clock, reset, data('lookup_key', 'in', 9), ctrl('query_valid', 'in'), ctrl('can_allocate', 'out'),
    data('allocate_key', 'in', 9), ctrl('allocate', 'in'),
    data('retire0_key', 'in', 9), ctrl('retire0_valid', 'in'), ctrl('retire0_ready', 'in'),
    data('retire1_key', 'in', 9), ctrl('retire1_valid', 'in'), ctrl('retire1_ready', 'in'),
  ], '512-bit {client,tag} bitmap; two per-client outstanding counters capped at 16; allocate on accepted request, retire on client response handshake')
  addResource(m, 'pc_address_router', 'switch', 'Address decode / 1-to-4 PC router', [
    data('request', 'in', 97), ctrl('valid', 'in'),
    ...[0, 1, 2, 3].flatMap((n) => [ctrl(`ready${n}`, 'in'), data(`req${n}`, 'out', 97), ctrl(`valid${n}`, 'out')]),
    ctrl('ready', 'out'), data('pc_select', 'out', 2),
  ], 'address-derived destination; one independent output per PC')
  addResource(m, 'write_client_select', 'switch', 'Client write-line selector', [
    data('data0', 'in', 256), ctrl('valid0', 'in'), data('data1', 'in', 256), ctrl('valid1', 'in'),
    ctrl('client', 'in'), ctrl('is_write', 'in'), ctrl('ready', 'in'), data('data', 'out', 256), ctrl('valid', 'out'), ctrl('ready0', 'out'), ctrl('ready1', 'out'),
  ], 'write data follows the selected command owner')
  addResource(m, 'write_pc_router', 'switch', 'Write-line 1-to-4 PC router', [
    data('data', 'in', 256), ctrl('valid', 'in'), data('pc_select', 'in', 2),
    ...[0, 1, 2, 3].flatMap((n) => [ctrl(`ready${n}`, 'in'), data(`data${n}`, 'out', 256), ctrl(`valid${n}`, 'out')]),
    ctrl('ready', 'out'),
  ], 'keeps write line paired with its routed command')
  addResource(m, 'issue_accept', 'control', 'Request and write-data acceptance gate', [ctrl('request_ready', 'in'), ctrl('is_write', 'in'), ctrl('write_ready', 'in'), ctrl('tag_available', 'in'), ctrl('ready', 'out')], 'requires request space, unique outstanding tag/capacity, and matched write data')
  addResource(m, 'request_accept_handshake', 'control', 'Accepted request pulse', [ctrl('valid', 'in'), ctrl('ready', 'in'), ctrl('accepted', 'out')], 'accepted = valid && ready; scoreboard allocates only on this pulse')
  addResource(m, 'response_router', 'switch', 'Four-PC response collection / client demux', [
    ...[0, 1, 2, 3].flatMap((n) => [data(`response${n}`, 'in', 272), ctrl(`valid${n}`, 'in'), ctrl(`ready${n}`, 'out')]),
    data('client0', 'out', 272), ctrl('client0_valid', 'out'), data('client1', 'out', 272), ctrl('client1_valid', 'out'),
  ], 'routes using the requester bit carried with the tag')
  addResource(m, 'client0_response_q', 'fifo', 'Client 0 response queue', [clock, reset, data('din', 'in', 272), ctrl('push', 'in'), data('dout', 'out', 272), ctrl('valid', 'out'), ctrl('ready', 'in')])
  addResource(m, 'client1_response_q', 'fifo', 'Client 1 response queue', [clock, reset, data('din', 'in', 272), ctrl('push', 'in'), data('dout', 'out', 272), ctrl('valid', 'out'), ctrl('ready', 'in')])
  addResource(m, 'client0_response_tag_key', 'compute', 'Extract Client 0 response tag key', [data('response', 'in', 272), data('key', 'out', 9)], 'client_id is fixed to 0; extracts response tag[7:0]')
  addResource(m, 'client1_response_tag_key', 'compute', 'Extract Client 1 response tag key', [data('response', 'in', 272), data('key', 'out', 9)], 'client_id is fixed to 1; extracts response tag[7:0]')
  addResource(m, 'reset_qualifier', 'control', 'Common reset qualification', [p('reset_in', 'in', 1, 'reset'), p('reset_out', 'out', 1, 'reset')], 'selected evaluation reset abstraction')
  addModuleInstance(m, 'controller_pair0', 'Controller pair 0 / PC0 + PC1', 'controller_pair', pairPorts)
  addModuleInstance(m, 'controller_pair1', 'Controller pair 1 / PC2 + PC3', 'controller_pair', pairPorts)

  const W = (id, src, ...sinks) => wire(m, id, src, sinks)
  for (const c of [0, 1]) {
    W(`client${c}_request_input`, `@.client${c}_req`, `client${c}_req_q.din`)
    W(`client${c}_request_push`, `@.client${c}_req_valid`, `client${c}_req_q.push`)
    W(`client${c}_request_ready`, `client${c}_req_q.ready`, `@.client${c}_req_ready`)
    W(`client${c}_request_data`, `client${c}_req_q.dout`, `master_rr.req${c}`)
    W(`client${c}_request_valid`, `client${c}_req_q.valid`, `master_rr.valid${c}`)
    W(`client${c}_request_grant`, `master_rr.grant${c}`, `client${c}_req_q.pop`)
    W(`client${c}_write_input`, `@.client${c}_write`, `client${c}_write_q.din`)
    W(`client${c}_write_push`, `@.client${c}_write_valid`, `client${c}_write_q.push`)
    W(`client${c}_write_ready`, `client${c}_write_q.ready`, `@.client${c}_write_ready`)
    W(`client${c}_write_data`, `client${c}_write_q.dout`, `write_client_select.data${c}`)
    W(`client${c}_write_valid`, `client${c}_write_q.valid`, `write_client_select.valid${c}`)
    W(`client${c}_write_pop`, `write_client_select.ready${c}`, `client${c}_write_q.pop`)
    W(`client${c}_response_data`, `client${c}_response_q.dout`, `@.client${c}_response`, `client${c}_response_tag_key.response`)
    W(`client${c}_response_tag_for_retire`, `client${c}_response_tag_key.key`, `outstanding_tag_table.retire${c}_key`)
    W(`client${c}_response_valid`, `client${c}_response_q.valid`, `@.client${c}_response_valid`, `outstanding_tag_table.retire${c}_valid`)
    W(`client${c}_response_ready`, `@.client${c}_response_ready`, `client${c}_response_q.ready`, `outstanding_tag_table.retire${c}_ready`)
  }
  W('master_selected_request', 'master_rr.request', 'append_client_tag.request', 'request_tag_key.request')
  W('master_selected_client', 'master_rr.client', 'append_client_tag.client', 'request_tag_key.client', 'write_client_select.client')
  W('request_tag_key_to_table', 'request_tag_key.key', 'outstanding_tag_table.lookup_key', 'outstanding_tag_table.allocate_key')
  W('master_selected_write', 'master_rr.is_write', 'write_client_select.is_write', 'issue_accept.is_write')
  W('master_request_valid', 'master_rr.valid', 'pc_address_router.valid', 'outstanding_tag_table.query_valid', 'request_accept_handshake.valid')
  W('tagged_request', 'append_client_tag.tagged_request', 'pc_address_router.request')
  for (const n of [0, 1, 2, 3]) {
    const pair = n < 2 ? 0 : 1
    const local = n % 2
    const p = `controller_pair${pair}`
    const i = `pc${local}`
    W(`request_to_pc${n}`, `pc_address_router.req${n}`, `${p}.req${local}`)
    W(`request_valid_to_pc${n}`, `pc_address_router.valid${n}`, `${p}.req${local}_valid`)
    W(`request_ready_from_pc${n}`, `${p}.req${local}_ready`, `pc_address_router.ready${n}`)
    W(`wdata_to_pc${n}`, `write_pc_router.data${n}`, `${p}.write${local}`)
    W(`wvalid_to_pc${n}`, `write_pc_router.valid${n}`, `${p}.write${local}_valid`)
    W(`wready_from_pc${n}`, `${p}.write${local}_ready`, `write_pc_router.ready${n}`)
    W(`response_from_pc${n}`, `${p}.response${local}`, `response_router.response${n}`)
    W(`response_valid_from_pc${n}`, `${p}.response${local}_valid`, `response_router.valid${n}`)
    W(`response_ready_to_pc${n}`, `response_router.ready${n}`, `${p}.response${local}_ready`)
    W(`phy_read_to_pc${n}`, `@.pc${n}_dq_in`, `${p}.dq${local}_in`)
    W(`phy_read_valid_to_pc${n}`, `@.pc${n}_dq_valid`, `${p}.dq${local}_in_valid`)
    W(`phy_write_ready_to_pc${n}`, `@.pc${n}_dq_ready`, `${p}.dq${local}_ready`)
    W(`phy_write_from_pc${n}`, `${p}.dq${local}_out`, `@.pc${n}_dq_out`)
    W(`phy_write_enable_from_pc${n}`, `${p}.dq${local}_oe`, `@.pc${n}_dq_oe`)
  }
  W('router_ready_for_arbiter', 'pc_address_router.ready', 'issue_accept.request_ready')
  W('selected_pc_for_data', 'pc_address_router.pc_select', 'write_pc_router.pc_select')
  W('selected_write_data', 'write_client_select.data', 'write_pc_router.data')
  W('selected_write_valid', 'write_client_select.valid', 'write_pc_router.valid')
  W('write_data_ready', 'write_pc_router.ready', 'issue_accept.write_ready', 'write_client_select.ready')
  W('tag_available_for_issue', 'outstanding_tag_table.can_allocate', 'issue_accept.tag_available')
  W('request_acceptance', 'issue_accept.ready', 'master_rr.ready', 'request_accept_handshake.ready')
  W('request_accept_pulse', 'request_accept_handshake.accepted', 'outstanding_tag_table.allocate')
  W('client0_response_route', 'response_router.client0', 'client0_response_q.din')
  W('client0_response_route_valid', 'response_router.client0_valid', 'client0_response_q.push')
  W('client1_response_route', 'response_router.client1', 'client1_response_q.din')
  W('client1_response_route_valid', 'response_router.client1_valid', 'client1_response_q.push')
  W('controller_pair0_cac', 'controller_pair0.cac', '@.pair0_cac')
  W('controller_pair0_cac_valid', 'controller_pair0.cac_valid', '@.pair0_cac_valid')
  W('controller_pair1_cac', 'controller_pair1.cac', '@.pair1_cac')
  W('controller_pair1_cac_valid', 'controller_pair1.cac_valid', '@.pair1_cac_valid')
  W('controller_pair0_cac_ready', '@.pair0_cac_ready', 'controller_pair0.cac_ready')
  W('controller_pair1_cac_ready', '@.pair1_cac_ready', 'controller_pair1.cac_ready')
  W('clock_fanout', '@.clk', 'client0_req_q.clk', 'client1_req_q.clk', 'client0_write_q.clk', 'client1_write_q.clk', 'client0_response_q.clk', 'client1_response_q.clk', 'outstanding_tag_table.clk', 'master_rr.clk', 'controller_pair0.clk', 'controller_pair1.clk')
  W('reset_input', '@.rst', 'reset_qualifier.reset_in')
  W('qualified_reset', 'reset_qualifier.reset_out', 'client0_req_q.rst', 'client1_req_q.rst', 'client0_write_q.rst', 'client1_write_q.rst', 'client0_response_q.rst', 'client1_response_q.rst', 'outstanding_tag_table.rst', 'master_rr.rst', 'controller_pair0.rst', 'controller_pair1.rst')
  addGroup(m, 'requestFrontEnd', 'Requester queues and arbitration', ['client0_req_q', 'client1_req_q', 'client0_write_q', 'client1_write_q', 'master_rr', 'append_client_tag'], 'Preserves client identity and request/write-data ownership')
  addGroup(m, 'tagLifecycle', 'Outstanding tag allocation and retirement', ['request_tag_key', 'outstanding_tag_table', 'request_accept_handshake', 'client0_response_tag_key', 'client1_response_tag_key'], 'Owns per-client uniqueness from accepted request through delivered response')
  addGroup(m, 'pcRouting', 'Address and write-data distribution', ['pc_address_router', 'write_client_select', 'write_pc_router', 'issue_accept'], 'Maps command and its optional write line to the same PC')
  addGroup(m, 'controllers', 'Two shared-CAC controller pairs', ['controller_pair0', 'controller_pair1'], 'Each pair arbitrates CAC while retaining two independent DQ interfaces')
  addGroup(m, 'responsePath', 'Tagged response collection and reset', ['response_router', 'client0_response_q', 'client1_response_q', 'reset_qualifier'], 'Routes return to the recorded requester; tag lifecycle is tracked in its own shared function group')
  return m
}

const pc = buildPcModule()
const pair = buildPairModule(pc.ports)
const top = buildTop(pair.ports)
const circuit = {
  schema_version: '0.1',
  revision: 'hbm4pc-eval-v2',
  source: 'Synthetic HBM2 multi-pseudo-channel evaluation proposal; see spec.md and references.md',
  assumptions: [
    'Four 64-bit pseudo-channels are modeled as two controller pairs with pair-shared CAC and independent per-PC DQ.',
    'Each BL4 write/read line is 256 bits; all queue depths and requester interfaces are synthetic evaluation choices.',
    'Bank count, address mapping, JEDEC timing, speed bin, refresh interval, PHY latency, ECC, and sustained performance are unspecified.',
    'This structural model is not RTL and does not claim device or protocol conformance.',
  ],
  top_module_id: top.id,
  modules: [top, pair, pc],
}

for (const m of circuit.modules) checkModule(m)

const target = path.join(here, 'circuit.json')
fs.writeFileSync(target, JSON.stringify(circuit, null, 2) + '\n')
const counts = {
  modules: circuit.modules.length,
  top_instances: top.instances.length,
  pc_leaf_instances: pc.instances.length,
  pair_leaf_instances: pair.instances.filter((i) => i.type !== 'module').length,
  elaborated_leaf_instances: top.instances.filter((i) => i.type !== 'module').length +
    2 * (pair.instances.filter((i) => i.type !== 'module').length + 2 * pc.instances.length),
  nets_by_module: Object.fromEntries(circuit.modules.map((m) => [m.id, m.nets.length])),
}
fs.writeFileSync(path.join(here, 'build-summary.json'), JSON.stringify(counts, null, 2) + '\n')
console.log(`Built ${target}`)
console.log(JSON.stringify(counts, null, 2))
