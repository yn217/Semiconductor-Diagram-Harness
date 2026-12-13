import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Executable abstract model of the fixture's documented two-beat write lock.
// It is a reference model, not an RTL simulation or a complete AXI model.
const out = process.argv[2]
if (!out) throw new Error('usage: node examples/dma2/model/run-reference-model.mjs TRACE.json')
const toolSha256 = createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex')

const events = []
const accepted = []
const pending = [true, true]
let owner = null, beatsRemaining = 0, rr = 0
let occupancy = 0

for (let cycle = 0; cycle < 8 && (pending.some(Boolean) || owner !== null); cycle++) {
  if (owner === null) {
    const first = pending.findIndex((isPending, channel) => isPending && channel >= rr)
    const selected = first < 0 ? pending.findIndex(Boolean) : first
    if (selected < 0) break
    owner = selected
    pending[owner] = false
    beatsRemaining = 2
  }
  const channel = owner
  beatsRemaining--
  occupancy++
  accepted.push(channel)
  const releasing = beatsRemaining === 0
  const waiting = pending.flatMap((isPending, candidate) => isPending ? [candidate] : [])
  const id = `cycle_${cycle}`
  const signals = [`channel${channel}_pair`, 'write_command']
  const instances = ['write_arbiter', `stream${channel}`, 'write_command_fifo']
  events.push({
    id, time: cycle, kind: releasing ? 'pair_release' : 'pair_hold',
    instances: [...new Set(instances)], signals: [...new Set(signals)],
    resource_states: [
      { instance: 'write_arbiter', values: { grant: `ch${channel}`, lock: !releasing, beats_left: beatsRemaining, wait: waiting.length ? waiting.map((ch) => `ch${ch}`).join(',') : 'none' } },
      { instance: 'write_command_fifo', values: { level: 1 } },
    ],
    ...(events.length ? { predecessors: [events.at(-1).id] } : {}),
    label: `W pair ${cycle < 2 ? cycle + 1 : cycle - 1}/2 ch${channel}`,
  })
  occupancy--
  if (releasing) {
    rr = (channel + 1) % pending.length
    owner = null
  }
}

if (owner !== null || occupancy !== 0 || pending.some(Boolean) || accepted.join(',') !== '0,0,1,1')
  throw new Error('write pair lock/reference FIFO invariant failed')

writeFileSync(out, JSON.stringify({
  id: 'dma2-write-pair-lock', timebase: 'model-cycle',
  provenance: {
    kind: 'reference_model', tool: 'dma2-write-pair-reference-model', version: '1.1.0', tool_sha256: toolSha256,
    scenario: 'channel 0 and channel 1 contend; the two-beat grant is held through pair completion',
  }, events,
}, null, 2) + '\n', { flag: 'wx' })
console.log(`reference model PASS: channel 0 holds grant for two beats; channel 1 proceeds after release (${events.length} events)`)
