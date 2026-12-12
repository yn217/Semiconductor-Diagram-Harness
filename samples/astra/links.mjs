// FC2/FC3 evaluation inputs and cycle oracle. Does not call or modify the renderer.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

function fixture(fc, depth, stages, bits) {
  const m = {
    id: 'link',
    name: fc + ' / ' + depth + ' entries',
    instances: [],
    groups: [],
    ports: [],
    nets: [],
  }
  const byId = new Map()
  function add(id, type, label, detail) {
    const n = { id, type, label, detail, ports: [], clock_domain: 'core' }
    if (type === 'fifo') n.timing = 'variable'
    m.instances.push(n)
    byId.set(id, n)
  }
  function wire(id, from, to, w = 1, kind = 'control') {
    for (const [source, key] of [
      [true, from],
      [false, to],
    ])
      byId
        .get(key)
        .ports.push({
          id,
          direction: source ? 'out' : 'in',
          kind,
          width_bits: w,
        })
    const n = {
      id,
      kind,
      source: { instance_id: from, port_id: id },
      sinks: [{ instance_id: to, port_id: id }],
      payload_width_bits: w,
      physical_width_bits: w,
      clock_frequency_mhz: 1000,
    }
    if (kind === 'data')
      Object.assign(n, { transfers_per_cycle: 1, parallel_channels: 1 })
    m.nets.push(n)
  }
  add('tx', 'fifo', 'TX FIFO', '2 x ' + bits)
  add('rx', 'fifo', 'RX FIFO', depth + ' x ' + bits)
  add('sink', 'interface', 'Consumer', bits + ' bit')
  const fwd = ['tx'],
    ret = ['rx']
  for (let i = 1; i <= stages; i++) {
    add('f' + i, 'register', 'F' + i, bits + ' + valid')
    fwd.push('f' + i)
  }
  fwd.push('rx', 'sink')
  for (let i = 1; i < fwd.length; i++) {
    wire('data' + i, fwd[i - 1], fwd[i], bits, 'data')
    wire('valid' + i, fwd[i - 1], fwd[i])
  }
  wire('ready', 'sink', 'rx')
  for (let i = 1; i <= (fc === 'FC2' ? 4 : 2); i++) {
    add('r' + i, 'register', 'R' + i, fc === 'FC2' ? 'credit' : 'stop')
    ret.push('r' + i)
  }
  if (fc === 'FC2') {
    add(
      'credit',
      'control',
      'TX credit',
      Math.ceil(Math.log2(depth + 1)) + ' bit',
    )
    ret.push('credit')
    wire('send', 'tx', 'credit')
  } else {
    add('react', 'register', 'Reaction', '1 cycle')
    ret.push('react')
  }
  ret.push('tx')
  for (let i = 1; i < ret.length; i++)
    wire(
      i === ret.length - 1 ? (fc === 'FC2' ? 'permit' : 'block') : 'return' + i,
      ret[i - 1],
      ret[i],
    )
  for (const [id, label, members] of [
    ['forward', 'Data pipeline', fwd.slice(1, -2)],
    [
      'reverse',
      fc === 'FC2' ? 'Credit return' : 'Stop return',
      ret.slice(1, -1),
    ],
  ]) {
    m.groups.push({
      id,
      parent_module_id: 'link',
      member_ids: members,
      label,
      reason: 'Registered propagation',
    })
  }
  const steps = fwd
    .slice(1)
    .map((v, i) => ['data' + (i + 1), 'Transfer to ' + v])
  const operations = {
    Transfer: steps,
    Drain: steps.slice(1),
    Resume: steps.slice(0, -1),
  }
  return {
    operations,
    circuit: {
      schema_version: '0.1',
      revision: fc + 'd' + depth,
      source: 'spec.md',
      top_module_id: m.id,
      modules: [m],
      assumptions: [
        'Single clock, reset together before c0. See cycle table for flow control.',
      ],
    },
  }
}

function trace(fc, depth, limit = 10, stall = 0, fault = '') {
  const d = fc === 'FC2' ? 4 : 3,
    pipe = Array(d).fill(null),
    back = Array(fc === 'FC2' ? 4 : 3).fill(false)
  let available = depth,
    next = 0,
    expected = 0,
    stop = false
  const held = [],
    rows = []
  for (let c = 0; c < 160; c++) {
    const rx = pipe.shift(),
      signal = back.shift()
    if (fc === 'FC2')
      available += Number(signal) + (fault === 'double' && c === 10 ? 1 : 0)
    if (fault === 'oneSide' && c === 5) available = depth
    const canRead = fc === 'FC3' ? c >= 24 : c < 6 || c >= 6 + stall
    const pop =
      canRead && held.length > 0 && held[0].at + (fc === 'FC2' ? 2 : 1) <= c
    const consume = pop ? held.shift().id : null
    if (pop) assert.equal(consume, expected++)
    if (rx !== null) held.push({ id: rx, at: c })
    assert.ok(held.length <= depth, 'overflow c' + c)
    const enabled = fc === 'FC2' ? available > 0 : !signal
    const pending = c < 100 || rows.at(-1)?.tx_head != null
    const send =
      pending && (enabled || (fault === 'overissue' && c === 8)) ? next++ : null
    if (fc === 'FC2' && send !== null) available--
    assert.ok(available >= 0, 'underflow c' + c)
    pipe.push(send)
    back.push(fc === 'FC2' ? pop : stop)
    stop = held.length >= limit
    const flying = pipe.filter((v) => v !== null).length,
      returning = back.filter(Boolean).length
    if (fc === 'FC2')
      assert.equal(
        available + flying + held.length + returning,
        depth,
        'conservation c' + c,
      )
    rows.push({
      c,
      send,
      rx,
      consume,
      tx_head: c < 99 || (pending && send === null) ? next : null,
      occupied: held.length,
      flying,
      signal: +signal,
      return_stages: back.map(Number).join(''),
      available: fc === 'FC2' ? available : null,
    })
  }
  assert.equal(next, expected)
  assert.equal(available, depth)
  assert.equal(held.length, 0)
  return rows
}
for (const [fc, depth, d, w] of [
  ['FC2', 8, 4, 256],
  ['FC2', 16, 4, 256],
  ['FC3', 16, 3, 64],
]) {
  const dir = 'samples/results/' + (fc === 'FC3' ? fc : fc + '-' + depth)
  const save = (file, obj) =>
    writeFileSync(
      join(dir, file),
      typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) + '\n',
    )
  for (const [key, value] of Object.entries(fixture(fc, depth, d, w)))
    save(key + '.json', value)
  const tests = {}
  const runs = fc === 'FC2' ? ['stream', 'blocked'] : ['blocked']
  for (const name of runs) {
    const rows = trace(fc, depth, 10, name === 'stream' ? 0 : 20)
    const sent = rows.slice(0, 100).filter((r) => r.send !== null).length
    const peak = Math.max(...rows.map((r) => r.occupied))
    for (const [i, r] of rows.entries())
      if (r.tx_head !== null && r.send === null)
        assert.equal(rows[i + 1].send ?? rows[i + 1].tx_head, r.tx_head)
    if (fc === 'FC2' && name === 'stream') {
      assert.equal(sent, depth === 8 ? 80 : 100)
      assert.ok(rows[10].signal && rows[10].send !== null)
      for (let i = 0; i < 100; i++)
        assert.equal(rows[i].send !== null, i % 10 < depth)
    } else if (fc === 'FC3') {
      assert.equal(peak, 16)
      assert.deepEqual(
        [
          rows[12].occupied,
          rows[16].send,
          rows[18].occupied,
          rows[30].occupied,
          rows[34].send,
        ],
        [10, null, 16, 9, 16],
      )
    } else assert.equal(peak, depth)
    tests[name] = {
      sent,
      peak,
      first_stop: rows.find((r) => r.send === null && r.c < 100)?.c ?? null,
      GBps_over_100_cycles: (sent * w) / 800,
    }
    save(
      'timing/' + name + '.csv',
      [
        Object.keys(rows[0]).join(','),
        ...rows.map((r) => Object.values(r).join(',')),
      ].join('\n') + '\n',
    )
  }
  const faults =
    fc === 'FC3'
      ? ['threshold11']
      : ['double', 'oneSide', ...(depth === 8 ? ['overissue'] : [])]
  for (const f of faults) {
    let error
    try {
      trace(fc, depth, 11, 0, f)
    } catch (e) {
      error = e.message.split('\n')[0]
    }
    assert.match(error ?? '', /conservation|overflow|underflow/)
    tests[f] = { expected_rejection: error }
  }
  save('functional-test.json', {
    scope: 'Reference sequence only, no RTL',
    tests,
  })
  console.log(dir, tests)
}
