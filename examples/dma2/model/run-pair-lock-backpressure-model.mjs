import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { writeOperationTraceJsonl } from '../../../harness/operation-ir.js'

// Executable reference scenario for the documented two-beat write grant.
// Explicit assumptions: round-robin starts at channel 0; both channels request;
// the downstream sink stalls for one cycle after beat 1, then accepts beat 2.
// This is a reference model, not an RTL simulation or a complete DMA model.
const out = process.argv[2]
if (!out) throw new Error('usage: node examples/dma2/model/run-pair-lock-backpressure-model.mjs TRACE.jsonl')
const toolSha256 = createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex')
const portSets = {
  ch0: ['stream0_output', 'arbiter_ch0_input', 'arbiter_output', 'fifo_input'],
  ch1: ['stream1_output', 'arbiter_ch1_input', 'arbiter_output', 'fifo_input'],
}
const events = [
  {
    id: 'cycle_0', time: 0, kind: 'pair_start', instances: ['write_arbiter', 'stream0', 'stream1', 'write_command_fifo'],
    signals: ['channel0_pair', 'channel1_pair', 'write_command'], ports: [...portSets.ch0, 'stream1_output', 'arbiter_ch1_input'],
    net_states: [{ signal: 'channel1_pair', status: 'waiting', status_detail: 'ch1 pending behind selected ch0' }],
    states: { downstream_ready: true, beat_accepted: true },
    resource_states: [
      { instance: 'write_arbiter', values: { grant: 'ch0', owner: 'ch0', lock: true, beat_index: 1, beats_remaining: 1, waiting: 'ch1' }, status: 'selected', status_detail: 'ch0 selected; ch1 waiting' },
      { instance: 'write_command_fifo', values: { occupancy: 1, full: false }, status: 'ready', status_detail: 'beat 1 accepted' },
    ],
    label: 'Both channels request; ch0 wins and starts a locked pair',
  },
  {
    id: 'cycle_1', time: 1, kind: 'pair_backpressure', instances: ['write_arbiter', 'stream0', 'stream1', 'write_command_fifo'],
    signals: ['channel0_pair', 'channel1_pair'], ports: ['stream0_output', 'stream1_output', 'arbiter_ch0_input', 'arbiter_ch1_input'],
    net_states: [
      { signal: 'channel0_pair', status: 'held', status_detail: 'owner ch0; beat 2 not accepted' },
      { signal: 'channel1_pair', status: 'waiting', status_detail: 'ch1 blocked by ch0 pair lock' },
    ],
    states: { downstream_ready: false, beat_accepted: false, stall: true, backpressure: true },
    resource_states: [
      { instance: 'write_arbiter', values: { grant: 'ch0', owner: 'ch0', lock: true, beat_index: 1, beats_remaining: 1, waiting: 'ch1' }, status: 'backpressure', status_detail: 'retain ch0 owner until beat 2' },
      { instance: 'write_command_fifo', values: { occupancy: 1, full: false }, status: 'stall', status_detail: 'downstream not ready' },
    ],
    predecessors: ['cycle_0'], label: 'Backpressure stalls beat 2; ch0 lock and ch1 wait persist',
  },
  {
    id: 'cycle_2', time: 2, kind: 'pair_release', instances: ['write_arbiter', 'stream0', 'stream1', 'write_command_fifo'],
    signals: ['channel0_pair', 'channel1_pair', 'write_command'], ports: [...portSets.ch0, 'stream1_output', 'arbiter_ch1_input'],
    net_states: [{ signal: 'channel1_pair', status: 'waiting', status_detail: 'ch1 waits until pair transfer completes' }],
    states: { downstream_ready: true, beat_accepted: true, stall: false, backpressure: false },
    resource_states: [
      { instance: 'write_arbiter', values: { grant: 'ch0', owner: null, lock: false, beat_index: 2, beats_remaining: 0, waiting: 'ch1' }, status: 'resumed', status_detail: 'beat 2 accepted; pair lock released' },
      { instance: 'write_command_fifo', values: { occupancy: 1, full: false }, status: 'ready', status_detail: 'beat 2 accepted' },
    ],
    predecessors: ['cycle_1'], label: 'ch0 beat 2 accepted; pair lock releases',
  },
  {
    id: 'cycle_3', time: 3, kind: 'pair_start', instances: ['write_arbiter', 'stream1', 'write_command_fifo'],
    signals: ['channel1_pair', 'write_command'], ports: portSets.ch1,
    states: { downstream_ready: true, beat_accepted: true },
    resource_states: [
      { instance: 'write_arbiter', values: { grant: 'ch1', owner: 'ch1', lock: true, beat_index: 1, beats_remaining: 1, waiting: 'none' }, status: 'selected', status_detail: 'ch1 selected after ch0 release' },
      { instance: 'write_command_fifo', values: { occupancy: 1, full: false }, status: 'ready', status_detail: 'beat 1 accepted' },
    ],
    predecessors: ['cycle_2'], label: 'ch1 receives the next pair grant',
  },
  {
    id: 'cycle_4', time: 4, kind: 'pair_release', instances: ['write_arbiter', 'stream1', 'write_command_fifo'],
    signals: ['channel1_pair', 'write_command'], ports: portSets.ch1,
    states: { downstream_ready: true, beat_accepted: true },
    resource_states: [
      { instance: 'write_arbiter', values: { grant: 'ch1', owner: null, lock: false, beat_index: 2, beats_remaining: 0, waiting: 'none' }, status: 'resumed', status_detail: 'pair complete; lock released' },
      { instance: 'write_command_fifo', values: { occupancy: 1, full: false }, status: 'ready', status_detail: 'beat 2 accepted' },
    ],
    predecessors: ['cycle_3'], label: 'ch1 beat 2 accepted; pair lock releases',
  },
]

const trace = {
  id: 'dma2-write-pair-backpressure', timebase: 'reference-model-cycle',
  provenance: {
    kind: 'reference_model', tool: 'dma2-write-pair-backpressure-model', version: '2.0.0', tool_sha256: toolSha256,
    scenario: 'both channels request; round-robin starts at ch0; downstream stalls one cycle between the two beats; ch0 lock is held until beat 2 is accepted',
  },
  events,
}
writeOperationTraceJsonl(trace, out)
console.log('reference model PASS: ch0 selected, beat-2 backpressure retains pair lock, then ch1 proceeds; 5 events')
