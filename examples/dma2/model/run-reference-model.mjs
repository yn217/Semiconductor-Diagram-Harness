import { writeFileSync } from 'node:fs'

// Executable abstract model of the fixture's documented two-beat write lock.
// It is a reference model, not an RTL simulation or a complete AXI model.
const out = process.argv[2]
if (!out) throw new Error('usage: node examples/dma2/model/run-reference-model.mjs TRACE.json')

const grants = [0, 0, 1, 1]
const events = []
const accepted = []
let owner = null
let remaining = 0
let occupancy = 0

for (let cycle = 0; cycle < grants.length; cycle++) {
  const channel = grants[cycle]
  if (owner === null) {
    owner = channel
    remaining = 2
  }
  if (channel !== owner) throw new Error('pair lock changed owner before both beats were sent')
  remaining--
  occupancy++
  accepted.push(channel)
  const releasing = remaining === 0
  const id = `cycle_${cycle}`
  const signals = [`channel${channel}_pair`, 'write_command']
  const instances = ['write_arbiter', `stream${channel}`, 'write_command_fifo']
  if (cycle === 0) {
    signals.push('channel1_pair')
    instances.push('stream1')
  }
  events.push({
    id, time: cycle, kind: releasing ? 'pair_release' : 'pair_hold',
    instances: [...new Set(instances)], signals: [...new Set(signals)],
    resource_states: [
      { instance: 'write_arbiter', values: { grant: `ch${owner}`, pair_locked: !releasing, beats_remaining: remaining } },
      { instance: 'write_command_fifo', values: { occupancy: 1 } },
    ],
    ...(events.length ? { predecessors: [events.at(-1).id] } : {}),
    label: `W pair ${cycle < 2 ? cycle + 1 : cycle - 1}/2 from channel ${channel}`,
  })
  occupancy--
  if (releasing) owner = null
}

if (owner !== null || occupancy !== 0 || accepted.join(',') !== '0,0,1,1')
  throw new Error('write pair lock/reference FIFO invariant failed')

writeFileSync(out, JSON.stringify({
  id: 'dma2-write-pair-lock', timebase: 'model-cycle',
  provenance: {
    kind: 'reference_model', tool: 'dma2-write-pair-reference-model', version: '1.0.0',
    scenario: 'channel 0 and channel 1 contend; the two-beat grant is held through pair completion',
  }, events,
}, null, 2) + '\n', { flag: 'wx' })
console.log(`reference model PASS: channel 0 holds grant for two beats; channel 1 proceeds after release (${events.length} events)`)
