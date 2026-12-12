import {
  check,
  hash,
  json,
  key,
  performance,
  validate,
  visible,
} from './model.js'
import { estimate } from './physical.js'

const complete = (values) => values.every((v) => v != null)
function demandMargin(effective, required) {
  if (!complete([effective, required]))
    return { margin_GBps: null, shortage: null }
  const delta = effective - required
  const margin_GBps =
    Math.abs(delta) <= Number.EPSILON * 4 * Math.max(effective, required)
      ? 0
      : delta
  return { margin_GBps, shortage: margin_GBps < 0 }
}
export function bandwidth(net) {
  const result = performance(net)
  const latency_ns =
    net.clock_frequency_mhz && net.latency_cycles != null
      ? (net.latency_cycles * 1000) / net.clock_frequency_mhz
      : null
  const required_GBps = net.required_GBps ?? null
  return {
    id: net.id,
    source: key(net.source),
    sinks: net.sinks.map(key),
    payload_bits: net.payload_width_bits,
    physical_bits: net.physical_width_bits,
    frequency_mhz: net.clock_frequency_mhz ?? null,
    transfers_per_cycle: net.transfers_per_cycle ?? null,
    parallel_channels: net.parallel_channels ?? null,
    efficiency: net.efficiency ?? null,
    ...result,
    required_GBps,
    ...demandMargin(result.effective_GBps, required_GBps),
    latency_ns,
  }
}

function merge(m, lookup) {
  const output = lookup(m.output)
  check(output.source.instance_id === m.instance_id, 'merge output ' + m.id)
  const demands = m.inputs.map((id) => {
    const input = lookup(id)
    check(
      id !== output.id &&
        input.kind === output.kind &&
        input.sinks.some((s) => s.instance_id === m.instance_id),
      'merge input ' + m.id + ' ' + id,
    )
    return input.required_GBps
  })
  let required_GBps = null
  if (complete(demands)) {
    if (m.concurrency === 'simultaneous')
      required_GBps = demands.reduce((a, b) => a + b, 0)
    if (m.concurrency === 'exclusive') required_GBps = Math.max(...demands)
  }
  const { effective_GBps } = performance(output)
  return {
    ...m,
    required_GBps,
    effective_GBps,
    ...demandMargin(effective_GBps, required_GBps),
  }
}
function roundTrip(pair, lookup) {
  const req = lookup(pair.request),
    res = lookup(pair.response)
  check(
    req.id !== res.id &&
      req.sinks.length === 1 &&
      res.sinks.length === 1 &&
      req.source.instance_id === res.sinks[0].instance_id &&
      res.source.instance_id === req.sinks[0].instance_id,
    'round trip endpoints ' + pair.id,
  )
  const times = [req, res].map((n) => bandwidth(n).latency_ns)
  return {
    ...pair,
    declared_transfer_ns: complete(times) ? times[0] + times[1] : null,
  }
}
export function analyze(circuit, input) {
  const modules = circuit.modules
    .filter((m) => !m.black_box)
    .map((m) => ({
      id: m.id,
      nets: m.nets.filter(visible).map(bandwidth),
    }))
  const report = {
    schema_version: '0.1',
    circuit_hash: hash(json(circuit)),
    source: circuit.source,
    assumptions: circuit.assumptions,
    modules,
    merges: [],
    round_trips: [],
    physical: null,
    warnings: [],
  }
  if (input !== undefined) {
    validate('analysis', input)
    check(
      input.circuit_revision === circuit.revision,
      'analysis revision mismatch',
    )
    const top = circuit.modules.find(
      (m) => m.id === input.module_id && !m.black_box,
    )
    check(top, 'missing analysis module ' + input.module_id)
    const nets = new Map(top.nets.filter(visible).map((n) => [n.id, n]))
    function lookup(id) {
      check(nets.has(id), 'unknown analysis net ' + id)
      return nets.get(id)
    }
    const ids = new Set()
    for (const spec of [...input.merges, ...(input.round_trips ?? [])]) {
      check(!ids.has(spec.id), 'duplicate scenario ' + spec.id)
      ids.add(spec.id)
    }
    report.analysis_hash = hash(json(input))
    report.module_id = top.id
    report.analysis_source = input.source
    report.analysis_assumptions = input.assumptions
    report.merges = input.merges.map((m) => merge(m, lookup))
    report.round_trips = (input.round_trips ?? []).map((pair) =>
      roundTrip(pair, lookup),
    )
    if (input.physical) {
      report.physical = estimate(top, input.physical)
      for (const plan of report.physical.layouts) {
        plan.round_trips = report.round_trips.map((pair) => {
          const times = [pair.request, pair.response].map(
            (id) => plan.paths.find((p) => p.net === id)?.timing?.transfer_ns,
          )
          return {
            id: pair.id,
            proposed_transfer_ns: complete(times) ? times[0] + times[1] : null,
          }
        })
      }
    }
  }
  for (const m of modules)
    for (const n of m.nets)
      if (n.shortage)
        report.warnings.push({
          kind: 'net',
          module: m.id,
          id: n.id,
          deficit_GBps: -n.margin_GBps,
        })
  for (const m of report.merges)
    if (m.shortage)
      report.warnings.push({
        kind: 'merge',
        module: report.module_id,
        id: m.id,
        deficit_GBps: -m.margin_GBps,
      })
  // Reject overflow rather than letting JSON serialize Infinity as an unknown.
  JSON.stringify(report, (k, v) => {
    check(typeof v !== 'number' || Number.isFinite(v), 'numeric overflow ' + k)
    return v
  })
  return report
}
