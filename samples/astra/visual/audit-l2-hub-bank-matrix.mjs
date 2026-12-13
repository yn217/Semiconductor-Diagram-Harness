#!/usr/bin/env node
import fs from 'node:fs'

const [circuitPath, requestedModule] = process.argv.slice(2)
if (!circuitPath) {
  console.error('Usage: node samples/astra/visual/audit-l2-hub-bank-matrix.mjs <circuit.json> [module-id]')
  process.exit(2)
}

const circuit = JSON.parse(fs.readFileSync(circuitPath, 'utf8'))
const moduleId = requestedModule ?? circuit.top_module_id
const module = circuit.modules?.find((item) => item.id === moduleId)
if (!module) throw new Error(`Module not found: ${moduleId}`)

const families = [
  { id: 'request', label: 'Request', hub: 'issue', hubPort: (i) => `req${i}`, bankPort: 'req', direction: 'hub→bank', width: 200, net: (i) => `req${i}` },
  { id: 'refill', label: 'Refill', hub: 'fill', hubPort: (i) => `fill${i}`, bankPort: 'fill', direction: 'hub→bank', width: 520, net: (i) => `fill${i}` },
  { id: 'command', label: 'Memory command', hub: 'mem', hubPort: (i) => `cmd${i}`, bankPort: 'cmd', direction: 'bank→hub', width: 560, net: (i) => `cmd${i}` },
  { id: 'response', label: 'Response', hub: 'reply', hubPort: (i) => `rsp${i}`, bankPort: 'rsp', direction: 'bank→hub', width: 144, net: (i) => `rsp${i}` },
]
const findNet = (id) => module.nets.find((net) => net.id === id)
const endpointId = (endpoint) => `${endpoint.instance_id ?? '@'}.${endpoint.port_id}`
const failures = []
const mapped = []

for (const family of families) {
  for (let bank = 0; bank < 4; bank++) {
    const id = family.net(bank)
    const net = findNet(id)
    const hub = `${family.hub}.${family.hubPort(bank)}`
    const bankEnd = `b${bank}.${family.bankPort}`
    const expectedSource = family.direction === 'hub→bank' ? hub : bankEnd
    const expectedSink = family.direction === 'hub→bank' ? bankEnd : hub
    if (!net) {
      failures.push({ id, issue: 'missing-net' })
      continue
    }
    const actualSource = endpointId(net.source)
    const actualSinks = net.sinks.map(endpointId)
    if (net.kind !== 'data') failures.push({ id, issue: 'not-data', observed: net.kind })
    if (net.physical_width_bits !== family.width) failures.push({ id, issue: 'wrong-width', expected: family.width, observed: net.physical_width_bits })
    if (actualSource !== expectedSource || !actualSinks.includes(expectedSink)) {
      failures.push({ id, issue: 'endpoint-mismatch', expectedSource, expectedSink, actualSource, actualSinks })
    }
    mapped.push({ family: family.id, bank, net: id, direction: family.direction, width_bits: net.physical_width_bits, source: actualSource, sinks: actualSinks })
  }
}

const uniqueIds = new Set(mapped.map((item) => item.net))
if (mapped.length !== 16) failures.push({ issue: 'matrix-not-4x4', expected: 16, observed: mapped.length })
if (uniqueIds.size !== mapped.length) failures.push({ issue: 'duplicate-net-mapping' })

const result = {
  circuit: circuitPath,
  circuit_revision: circuit.revision,
  module: module.id,
  topology: 'four shared resources × four Banks (K4,4 after hub contraction)',
  matrix: families.map((family) => ({
    family: family.label,
    direction: family.direction,
    cells: Array.from({ length: 4 }, (_, bank) => {
      const item = mapped.find((candidate) => candidate.family === family.id && candidate.bank === bank)
      return item ? `${item.net} (${item.width_bits} bit)` : null
    }),
  })),
  mapped_unique_data_nets: uniqueIds.size,
  expected_cells: 16,
  other_module_nets: module.nets.filter((net) => !uniqueIds.has(net.id)).map((net) => net.id),
  failures,
  scope: 'Checks the 16 repeated hub-to-Bank IR edges, direction, physical width and unique mapping. Does not render a matrix or certify any screenshot/layout.',
}
console.log(JSON.stringify(result, null, 2))
if (failures.length) process.exit(1)
