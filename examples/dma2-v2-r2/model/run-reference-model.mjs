import { writeFileSync } from 'node:fs'
import { writeOperationTraceJsonl } from '../../../harness/operation-ir.js'

// Small executable model of the shared AW arbiter / W-order queue contract.
// It does not model RTL timing, AXI handshakes, or the full DMA datapath.
const out = process.argv[2]
if (!out) throw new Error('usage: node examples/dma2-v2/model/run-reference-model.mjs TRACE.json')

const bursts = [
  { channel: 0, beats: 2, transaction_id: 'ch0-burst0' },
  { channel: 1, beats: 2, transaction_id: 'ch1-burst0' },
]
const awQueue = []
const accepted = []
const written = []
const events = []
let pending = [...bursts]
let rr = 0
let activeBeat = 0
let cycle = 0

while ((pending.length || awQueue.length) && cycle < 32) {
  const ports = []
  const instances = []
  const resource_states = []
  const awSignals = []
  const wSignals = []
  let grant = null
  let awTransactionId = null
  let wTransactionId = null

  if (pending.length) {
    const index = pending.findIndex((b) => b.channel >= rr)
    const selected = index < 0 ? 0 : index
    const [burst] = pending.splice(selected, 1)
    grant = burst.channel
    awTransactionId = burst.transaction_id
    rr = (grant + 1) % 2
    awQueue.push({ ...burst, accepted_cycle: cycle })
    accepted.push(grant)
    awSignals.push(`aw_ch${grant}`, 'aw_master', `aw_grant_ch${grant}`, 'order_queue_push', 'order_queue_channel')
    ports.push('aw_arb_output', 'master_aw')
    instances.push('arbitration', 'order_queue')
    resource_states.push({ instance: 'arbitration', values: { grant: `ch${grant}` }, status: 'selected', status_detail: `AW ch${grant}` })
  }

  // W may start only from an entry accepted on an earlier cycle. This avoids
  // modelling same-cycle empty-FIFO bypass behavior that the fixture does not specify.
  const head = awQueue[0]
  let wChannel = null
  let poppedChannel = null
  if (head && head.accepted_cycle < cycle) {
    const channel = head.channel
    wTransactionId = head.transaction_id
    wChannel = channel
    const last = activeBeat === head.beats - 1
    wSignals.push(`w_ch${channel}`, 'w_master', 'w_select')
    ports.push('order_queue_output', 'write_mux_output', 'master_w')
    instances.push('write_mux', 'order_queue')
    if (last) {
      wSignals.push('w_last')
      written.push(channel)
      poppedChannel = channel
      awQueue.shift()
      activeBeat = 0
    } else activeBeat++
  }

  if (grant !== null || wChannel !== null) {
    const currentHead = awQueue[0]?.channel ?? null
    resource_states.push({
      instance: 'order_queue', values: {
        occupancy: awQueue.length, head_channel: currentHead,
        ...(poppedChannel !== null ? { last_popped_channel: poppedChannel } : {}),
      },
      ...(wChannel !== null && currentHead !== null ? { status: 'ready', status_detail: `head ch${currentHead}` } : {}),
      ...(poppedChannel !== null ? { status: 'selected', status_detail: `post-pop ch${poppedChannel}` } : {}),
    })
    if (wChannel !== null) resource_states.push({ instance: 'write_mux', values: { selected_channel: `ch${wChannel}` }, status: 'selected', status_detail: `W ch${wChannel}` })
    const id = `cycle_${cycle}`
    events.push({
      id, time: cycle, kind: grant !== null && wChannel !== null ? 'aw_and_w' : grant !== null ? 'aw_grant' : 'w_transfer',
      instances: [...new Set(instances)], signals: [...new Set([...awSignals, ...wSignals])], ports: [...new Set(ports)],
      path_groups: [
        ...(awSignals.length ? [{ id: 'aw', label: 'AW address and grant', transaction_id: awTransactionId, signals: [...new Set(awSignals)] }] : []),
        ...(wSignals.length ? [{ id: 'w', label: 'W data and selection', transaction_id: wTransactionId, signals: [...new Set(wSignals)] }] : []),
      ],
      resource_states,
      ...(events.length ? { predecessors: [events.at(-1).id] } : {}),
      label: grant !== null && wChannel !== null ? `AW ch${grant} granted; W ch${wChannel}${poppedChannel !== null ? ' final beat; queue popped' : ' beat'}` : grant !== null ? `AW ch${grant} granted` : `W ch${wChannel}${poppedChannel !== null ? ' final beat; queue popped' : ' beat'}`,
    })
  }
  cycle++
}

if (pending.length || awQueue.length) throw new Error('reference model did not drain within cycle limit')
if (accepted.join(',') !== written.join(',')) throw new Error(`W order violation: AW ${accepted} != W ${written}`)

const trace = {
  id: 'dma2-aw-w-order', timebase: 'model-cycle',
  provenance: {
    kind: 'reference_model', tool: 'dma2-aw-w-reference-model', version: '1.0.0',
    scenario: 'two concurrent channel bursts; AW grants are queued and W follows grant order',
  },
  events,
}
if (/\.(?:jsonl|ndjson)$/i.test(out)) writeOperationTraceJsonl(trace, out)
else writeFileSync(out, JSON.stringify(trace, null, 2) + '\n', { flag: 'wx' })
console.log(`reference model PASS: ${events.length} cycle events; AW order ${accepted.join('→')} = W order ${written.join('→')}`)
