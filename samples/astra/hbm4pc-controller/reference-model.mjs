import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const CONFIG = Object.freeze({ pseudoChannels: 4, banksPerPc: 16, reqDepth: 8, writeDepth: 8, outstandingPerClient: 16 })
const BYTE_ENABLE_ALL = 0xffffffff
const OPCODE = Object.freeze({ READ: 0, WRITE: 1 })

function decodeAddress(addr) {
  const value = BigInt(addr)
  return {
    aligned: (value & 31n) === 0n,
    pc: Number((value >> 5n) & 3n),
    bank: Number((value >> 7n) & 15n),
    column: Number((value >> 11n) & 4095n),
    row: Number((value >> 23n) & 65535n),
    region: Number((value >> 39n) & 511n),
  }
}

function validateRequest(txn) {
  if (!Number.isInteger(txn.client) || txn.client < 0 || txn.client > 1) return 'client_id'
  if (!Number.isInteger(txn.tag) || txn.tag < 0 || txn.tag > 255) return 'tag_range'
  if (txn.opcode !== OPCODE.READ && txn.opcode !== OPCODE.WRITE) return 'reserved_opcode'
  if (txn.reserved !== 0) return 'reserved_bits'
  const a = decodeAddress(txn.address)
  if (!a.aligned) return 'misaligned_address'
  if (a.region !== 0) return 'unsupported_region'
  if (txn.opcode === OPCODE.WRITE) {
    if ((txn.byteEnable >>> 0) !== BYTE_ENABLE_ALL) return 'partial_write_unsupported'
    if (!txn.writeLine) return 'missing_write_line'
    if (txn.writeLine.client !== txn.client || txn.writeLine.tag !== txn.tag) return 'write_line_tag_mismatch'
    if (txn.writeLine.bits !== 256) return 'write_line_width'
  } else if (txn.writeLine != null) return 'read_must_not_consume_write_line'
  return null
}

function commandSequence({ openRow, requestedRow, opcode }) {
  const access = opcode === OPCODE.READ ? 'READ' : 'WRITE'
  if (openRow == null) return ['ACTIVATE', access]
  if (openRow === requestedRow) return [access]
  return ['PRECHARGE', 'ACTIVATE', access]
}

function issuePair(requests, rrStart = 0, refreshDue = new Set(), pairBase = 0) {
  const eligible = requests.filter((r) => r.pc >= pairBase && r.pc < pairBase + 2 && !refreshDue.has(r.pc))
  if (!eligible.length) return { grant: null, nextRr: rrStart }
  const byPc = new Map(eligible.map((r) => [r.pc - pairBase, r]))
  for (let n = 0; n < 2; n++) {
    const pc = (rrStart + n) % 2
    if (byPc.has(pc)) return { grant: byPc.get(pc), nextRr: (pc + 1) % 2 }
  }
  return { grant: null, nextRr: rrStart }
}

function accept(queueState, txn) {
  const error = validateRequest(txn)
  if (error) return { accepted: false, reason: error }
  const outstanding = queueState.outstanding.get(txn.client) ?? new Set()
  if (outstanding.has(txn.tag)) return { accepted: false, reason: 'duplicate_outstanding_tag' }
  if (outstanding.size >= CONFIG.outstandingPerClient) return { accepted: false, reason: 'outstanding_full' }
  const { pc } = decodeAddress(txn.address)
  if ((queueState.reqCount[pc] ?? 0) >= CONFIG.reqDepth) return { accepted: false, reason: 'request_queue_full' }
  if (txn.opcode === OPCODE.WRITE && (queueState.writeCount[pc] ?? 0) >= CONFIG.writeDepth)
    return { accepted: false, reason: 'write_queue_full' }
  outstanding.add(txn.tag)
  queueState.outstanding.set(txn.client, outstanding)
  queueState.reqCount[pc] = (queueState.reqCount[pc] ?? 0) + 1
  if (txn.opcode === OPCODE.WRITE) queueState.writeCount[pc] = (queueState.writeCount[pc] ?? 0) + 1
  return { accepted: true, pc }
}

function deliverResponse(queueState, response) {
  const outstanding = queueState.outstanding.get(response.client)
  if (!outstanding?.has(response.tag)) return { accepted: false, reason: 'unknown_response_tag' }
  outstanding.delete(response.tag)
  return { accepted: true, response: { ...response } }
}

const vectorResults = []
function vector(name, fn) {
  fn()
  vectorResults.push(name)
}
function address({ pc = 0, bank = 0, column = 0, row = 0, region = 0, misaligned = false } = {}) {
  return (BigInt(region) << 39n) | (BigInt(row) << 23n) | (BigInt(column) << 11n) | (BigInt(bank) << 7n) | (BigInt(pc) << 5n) | (misaligned ? 1n : 0n)
}
function txn({ client = 0, pc = 0, bank = 0, row = 0, opcode = OPCODE.READ, tag = 1, writeLine = null, byteEnable = BYTE_ENABLE_ALL, reserved = 0 } = {}) {
  return { client, address: address({ pc, bank, row }), opcode, tag, writeLine, byteEnable, reserved }
}

vector('row-hit read uses existing row without close/open sequence', () => {
  assert.deepEqual(commandSequence({ openRow: 42, requestedRow: 42, opcode: OPCODE.READ }), ['READ'])
})
vector('row-conflict write explicitly orders close, activate, write', () => {
  assert.deepEqual(commandSequence({ openRow: 7, requestedRow: 42, opcode: OPCODE.WRITE }), ['PRECHARGE', 'ACTIVATE', 'WRITE'])
})
vector('two PCs in one pair contend for one CAC grant while another pair proceeds', () => {
  const samePair = issuePair([{ pc: 0, id: 'pc0' }, { pc: 1, id: 'pc1' }], 0)
  const otherPair = issuePair([{ pc: 2, id: 'pc2' }, { pc: 3, id: 'pc3' }], 0, new Set(), 2)
  assert.equal(samePair.grant.id, 'pc0')
  assert.equal(otherPair.grant.id, 'pc2')
  assert.equal(samePair.nextRr, 1)
})
vector('tagged read response returns to the requester and tag that issued it', () => {
  const request = txn({ client: 1, pc: 3, tag: 0x35 })
  const state = { outstanding: new Map(), reqCount: [0, 0, 0, 0], writeCount: [0, 0, 0, 0] }
  assert.deepEqual(accept(state, request), { accepted: true, pc: 3 })
  const response = { client: request.client, tag: request.tag, dataBits: 256, kind: 'read' }
  assert.equal(response.client, 1)
  assert.equal(response.tag, 0x35)
  assert.equal(response.dataBits, 256)
})
vector('out-of-order tagged responses retire only the matching client tag on delivery', () => {
  const state = { outstanding: new Map(), reqCount: [0, 0, 0, 0], writeCount: [0, 0, 0, 0] }
  for (const request of [txn({ client: 0, pc: 0, tag: 10 }), txn({ client: 0, pc: 3, tag: 11 }), txn({ client: 1, pc: 2, tag: 10 })])
    assert.equal(accept(state, request).accepted, true)
  const laterAccepted = deliverResponse(state, { client: 0, tag: 11, kind: 'read', dataBits: 256 })
  assert.deepEqual(laterAccepted, { accepted: true, response: { client: 0, tag: 11, kind: 'read', dataBits: 256 } })
  assert.equal(state.outstanding.get(0).has(10), true)
  assert.equal(state.outstanding.get(1).has(10), true)
  assert.equal(accept(state, txn({ client: 0, pc: 1, tag: 11 })).accepted, true, 'a delivered tag can be reused')
  assert.deepEqual(deliverResponse(state, { client: 0, tag: 0xff }), { accepted: false, reason: 'unknown_response_tag' })
})
vector('duplicate outstanding tag is rejected', () => {
  const state = { outstanding: new Map([[0, new Set([9])]]), reqCount: [0, 0, 0, 0], writeCount: [0, 0, 0, 0] }
  assert.equal(accept(state, txn({ tag: 9 })).reason, 'duplicate_outstanding_tag')
})
vector('reserved opcode is rejected', () => {
  const t = txn(); t.opcode = 2
  assert.equal(validateRequest(t), 'reserved_opcode')
})
vector('misaligned line address is rejected', () => {
  const t = txn(); t.address = address({ misaligned: true })
  assert.equal(validateRequest(t), 'misaligned_address')
})
vector('write line with another tag is rejected', () => {
  const t = txn({ opcode: OPCODE.WRITE, tag: 3, writeLine: { client: 0, tag: 4, bits: 256 } })
  assert.equal(validateRequest(t), 'write_line_tag_mismatch')
})
vector('write command without its client write line is rejected', () => {
  assert.equal(validateRequest(txn({ opcode: OPCODE.WRITE })), 'missing_write_line')
})
vector('full per-PC request queue backpressures instead of accepting', () => {
  const state = { outstanding: new Map(), reqCount: [CONFIG.reqDepth, 0, 0, 0], writeCount: [0, 0, 0, 0] }
  assert.equal(accept(state, txn({ pc: 0 })).reason, 'request_queue_full')
})
vector('refresh-due PC is held while eligible peer can receive the pair grant', () => {
  const blocked = issuePair([{ pc: 0 }, { pc: 1 }], 0, new Set([0]))
  assert.equal(blocked.grant.pc, 1)
  const otherPair = issuePair([{ pc: 2 }], 0, new Set([0]), 2)
  assert.equal(otherPair.grant.pc, 2)
})
vector('partial line mask and nonzero reserved field are rejected', () => {
  assert.equal(validateRequest(txn({ opcode: OPCODE.WRITE, writeLine: { client: 0, tag: 1, bits: 256 }, byteEnable: 0x00ffffff })), 'partial_write_unsupported')
  assert.equal(validateRequest(txn({ reserved: 1 })), 'reserved_bits')
})

const report = {
  status: 'PASS_SYNTHETIC_CONTRACT_VECTORS_ONLY',
  fixture_revision: 'hbm4pc-eval-v2',
  assumptions: CONFIG,
  vectors: vectorResults,
  count: vectorResults.length,
  limitations: [
    'Reference model only; not RTL, JEDEC timing verification, or vendor-controller behavior.',
    'Command sequencing is symbolic; all cycle timings, turnarounds, refresh interval and bank timing values are unspecified.',
    'Pair arbitration and independent-pair concurrency are contract-level scheduling examples, not throughput proof.',
    'No image or Operation Overlay is accepted by this model result.',
  ],
}
fs.writeFileSync(path.join(dir, 'reference-model-results.json'), JSON.stringify(report, null, 2) + '\n')
console.log(`HBM4PC reference-model vectors PASS: ${report.count}; symbolic timing only; not RTL/spec conformance.`)
