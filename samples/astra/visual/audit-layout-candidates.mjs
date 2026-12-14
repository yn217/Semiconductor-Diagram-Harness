import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { project } from '../../../harness/model.js'

const [input = 'samples/results/L2C', candidateDir = 'visual/compact'] =
  process.argv.slice(2)
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const circuit = read(path.join(input, 'circuit.json'))
const intent = read(path.join(input, 'compact-intent.json'))
const module = circuit.modules.find((item) => item.id === intent.scope)
assert(module, `missing module ${intent.scope}`)
const nets = project(module).nets.filter((net) => net.kind !== 'control')
assert(nets.length > 0, 'no data nets in selected module')
assert(nets.every((net) => net.sinks.length === 1), 'expected point-to-point nets')

const directory = path.join(input, candidateDir)
const candidates = fs
  .readdirSync(directory)
  .filter((name) => name.endsWith('.json') && name !== 'comparison.json')
  .sort()
assert(candidates.length > 0, `no candidate JSON files in ${directory}`)
const key = (port) => `${port.instance_id}.${port.port_id}`
const results = candidates.map((file) => {
  const layout = read(path.join(directory, file))
  const routes = layout.routes ?? []
  const svgFile = path.join(directory, file.replace(/\.json$/, '.svg'))
  const svg = fs.readFileSync(svgFile, 'utf8')
  const svgNets = [...svg.matchAll(/<g data-net="([^"]+)" data-width="([^"]+)">([\s\S]*?)<\/g>/g)].map(
    ([, id, width, body]) => {
      const polylines = [...body.matchAll(/<polyline points="([^"]+)"/g)].map(
        ([, points]) => points.trim().split(/\s+/).map((point) => point.split(',').map(Number)),
      )
      return { id, width: Number(width), polylines }
    },
  )
  const routeIds = routes.map((route) => route.k)
  const expectedIds = nets.map((net) => net.id)
  const uniqueIds = new Set(routeIds)
  const missing = expectedIds.filter((id) => !uniqueIds.has(id))
  const extra = routeIds.filter((id) => !expectedIds.includes(id))
  const duplicate = routeIds.filter((id, index) => routeIds.indexOf(id) !== index)
  const svgIds = svgNets.map((net) => net.id)
  const svgMissing = expectedIds.filter((id) => !svgIds.includes(id))
  const svgExtra = svgIds.filter((id) => !expectedIds.includes(id))
  const svgDuplicate = svgIds.filter((id, index) => svgIds.indexOf(id) !== index)
  const mismatches = []

  for (const net of nets) {
    const route = routes.find((item) => item.k === net.id)
    if (!route) continue
    const expectedSource = key(net.source)
    const expectedSink = key(net.sinks[0])
    const sourcePosition = layout.portPositions?.[expectedSource]
    const sinkPosition = layout.portPositions?.[expectedSink]
    if (
      route.src?.instance_id !== net.source.instance_id ||
      route.src?.port_id !== net.source.port_id ||
      route.dst?.instance_id !== net.sinks[0].instance_id ||
      route.dst?.port_id !== net.sinks[0].port_id
    ) {
      mismatches.push({ net: net.id, issue: 'source/sink mapping' })
    }
    if (
      route.bits !== net.payload_width_bits ||
      route.bits !== net.physical_width_bits
    ) {
      mismatches.push({
        net: net.id,
        issue: 'width',
        route: route.bits,
        payload: net.payload_width_bits,
        physical: net.physical_width_bits,
      })
    }
    if (
      !sourcePosition ||
      !sinkPosition ||
      JSON.stringify(route.pts?.[0]) !== JSON.stringify(sourcePosition) ||
      JSON.stringify(route.pts?.at(-1)) !== JSON.stringify(sinkPosition)
    ) {
      mismatches.push({ net: net.id, issue: 'route endpoint coordinates' })
    }
    const rendered = svgNets.find((item) => item.id === net.id)
    if (
      !rendered ||
      rendered.width !== net.physical_width_bits ||
      rendered.polylines.length < 1 ||
      rendered.polylines.some(
        (points) => JSON.stringify(points) !== JSON.stringify(route.pts),
      )
    ) {
      mismatches.push({ net: net.id, issue: 'SVG path/width differs from route JSON' })
    }
  }

  const pass =
    routes.length === nets.length &&
    missing.length === 0 &&
    extra.length === 0 &&
    duplicate.length === 0 &&
    svgMissing.length === 0 &&
    svgExtra.length === 0 &&
    svgDuplicate.length === 0 &&
    mismatches.length === 0
  return {
    candidate: file.replace(/\.json$/, ''),
    status: pass ? 'PASS' : 'FAIL',
    expectedNetCount: nets.length,
    routeCount: routes.length,
    missing,
    extra,
    duplicate,
    svgNetCount: svgNets.length,
    svgMissing,
    svgExtra,
    svgDuplicate,
    mismatches,
  }
})

const report = {
  source: path.join(input, 'circuit.json'),
  scope: intent.scope,
  candidateDirectory: directory,
  comparison: 'IR data-Net IDs, source/sink ports, payload/physical width, route endpoint coordinates, SVG net IDs/widths, and every SVG polyline point against route JSON',
  results,
}
console.log(JSON.stringify(report, null, 2))
if (results.some((result) => result.status !== 'PASS')) process.exitCode = 1
