import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Structural fixture check only. It does not verify router behavior, timing,
// RTL equivalence, or whether a rendered view is understandable.
const here = path.dirname(fileURLToPath(import.meta.url))
const source = JSON.parse(fs.readFileSync(path.join(here, 'source/circuit.json'), 'utf8'))
const provenance = JSON.parse(fs.readFileSync(path.join(here, 'source/SOURCE.json'), 'utf8'))
assert.equal(source.revision, 'noc5v2-2')
assert.equal(provenance.source_commit, 'f956f409599e3a92c3ce2277abfef2a6a12e9a66')

const top = source.modules.find((module) => module.id === source.top_module_id)
assert.ok(top, 'top module must exist')
assert.equal(top.nets.length, 122, 'source revision should retain its audited top-level Net count')

const byId = new Map(top.nets.map((net) => [net.id, net]))
assert.equal(byId.size, top.nets.length, 'top-level Net IDs must be unique')
const ports = ['N', 'E', 'S', 'W', 'L']
const portIndex = new Map(ports.map((port, index) => [port, index]))
const requiredIds = []
const endpoint = (instanceId, portId) => ({ instance_id: instanceId, port_id: portId })
const resolvePort = (end) => end.instance_id == null
  ? top.ports.find((port) => port.id === end.port_id)
  : top.instances.find((instance) => instance.id === end.instance_id)?.ports.find((port) => port.id === end.port_id)
const sameEndpoint = (actual, expected) =>
  actual?.instance_id === expected.instance_id && actual?.port_id === expected.port_id

function checkNet(id, sourceEndpoint, sinkEndpoint) {
  const net = byId.get(id)
  assert.ok(net, `required Net ${id} must exist`)
  assert.equal(net.kind, 'control', `${id} must remain classified as control`)
  assert.equal(net.sinks.length, 1, `${id} must have the expected single sink`)
  assert.ok(sameEndpoint(net.source, sourceEndpoint), `${id} source endpoint mismatch`)
  assert.ok(sameEndpoint(net.sinks[0], sinkEndpoint), `${id} sink endpoint mismatch`)
  const sourcePort = resolvePort(net.source)
  const sinkPort = resolvePort(net.sinks[0])
  assert.ok(sourcePort, `${id} source port must resolve`)
  assert.ok(sinkPort, `${id} sink port must resolve`)
  assert.equal(sourcePort.direction, 'out', `${id} source port direction`)
  assert.equal(sinkPort.direction, 'in', `${id} sink port direction`)
  assert.equal(sourcePort.kind, 'control', `${id} source port kind`)
  assert.equal(sinkPort.kind, 'control', `${id} sink port kind`)
  assert.equal(sourcePort.width_bits, net.physical_width_bits, `${id} source width`)
  assert.equal(sinkPort.width_bits, net.physical_width_bits, `${id} sink width`)
}

for (const port of ports) {
  const index = portIndex.get(port)
  const iu = `iu${port}`
  const ou = `ou${port}`
  const sxr = `sxr${port}`
  const gvr = `gvr${port}`
  const expected = [
    [`sareq${port}_0`, endpoint(iu, 'sa_req0'), endpoint('sa', `rq${index}_0`)],
    [`sareq${port}_1`, endpoint(iu, 'sa_req1'), endpoint('sa', `rq${index}_1`)],
    [`crok${port}`, endpoint(ou, 'cred_ok'), endpoint('sa', `cr${index}`)],
    [`sagnt${port}`, endpoint('sa', `gnt${index}`), endpoint(iu, 'sa_gnt')],
    [`xsel${port}`, endpoint('sa', `xsel${index}`), endpoint(sxr, 'd')],
    [`xselr${port}`, endpoint(sxr, 'q'), endpoint('xbar', `s${index}`)],
    [`gv${port}`, endpoint('sa', `gv${index}`), endpoint(gvr, 'd')],
    [`gvr${port}`, endpoint(gvr, 'q'), endpoint(ou, 'grant')],
  ]
  for (const [id, sourceEndpoint, sinkEndpoint] of expected) {
    requiredIds.push(id)
    checkNet(id, sourceEndpoint, sinkEndpoint)
  }
}

assert.equal(requiredIds.length, 40)
assert.equal(new Set(requiredIds).size, 40, 'required control Net IDs must be unique')

console.log(JSON.stringify({
  result: 'PASS: fixture control endpoint structure only',
  circuit_revision: source.revision,
  source_commit: provenance.source_commit,
  top_module: top.id,
  top_level_nets: top.nets.length,
  checked_control_nets: requiredIds.length,
  ports,
  limitation: 'No circuit-understanding approval, operation/timing verification, RTL equivalence, or visual acceptance.',
}, null, 2))
