import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, hash, json, validate } from './model.js'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))

// JSONL uses one explicit trace header followed by event records. The event
// payload has the same source-ID fields as the JSON trace format; the compiler
// below remains the single place that resolves and validates Circuit IDs.
function parseOperationTraceJsonl(text) {
  const records = text.split(/\r?\n/).map((line, i) => ({ line: line.trim(), number: i + 1 })).filter((x) => x.line)
  check(records.length > 0, 'trace JSONL is empty')
  const parseRecord = ({ line, number }) => {
    try { return JSON.parse(line) }
    catch (error) { throw new Error(`trace JSONL line ${number} is invalid JSON: ${error.message}`) }
  }
  const header = parseRecord(records[0])
  check(header?.record === 'trace' && header.schema_version === 'operation-trace/0.1', 'trace JSONL line 1 must be an operation-trace/0.1 header')
  const allowedHeader = new Set(['record', 'schema_version', 'id', 'timebase', 'provenance'])
  check(Object.keys(header).every((key) => allowedHeader.has(key)), 'trace JSONL header has unsupported fields')
  check(typeof header.id === 'string' && header.id.trim(), 'trace JSONL header requires a non-empty id')
  check(typeof header.timebase === 'string' && header.timebase.trim(), 'trace JSONL header requires a non-empty timebase')
  check(header.provenance && typeof header.provenance === 'object' && !Array.isArray(header.provenance), 'trace JSONL header requires provenance')
  check(['rtl_simulation', 'behavioral_model', 'reference_model', 'authored'].includes(header.provenance.kind), 'trace JSONL provenance.kind must classify the evidence')
  const events = records.slice(1).map((record) => {
    const value = parseRecord(record)
    check(value?.record === 'event', `trace JSONL line ${record.number} must be an event record`)
    check(!Array.isArray(value), `trace JSONL line ${record.number} event must be an object`)
    const allowedEvent = new Set(['record', 'id', 'time', 'kind', 'instances', 'signals', 'ports', 'states', 'resource_states', 'predecessors', 'concurrent_group', 'label'])
    check(Object.keys(value).every((key) => allowedEvent.has(key)), `trace JSONL line ${record.number} has unsupported event fields`)
    check(typeof value.id === 'string' && value.id.trim(), `trace JSONL line ${record.number} requires a non-empty event id`)
    check(typeof value.kind === 'string' && value.kind.trim(), `trace JSONL line ${record.number} requires an event kind`)
    if (value.time !== undefined) check(typeof value.time === 'number' || typeof value.time === 'string', `trace JSONL line ${record.number} field time must be a number or string`)
    for (const key of ['instances', 'signals', 'ports', 'predecessors']) {
      if (value[key] === undefined) continue
      check(Array.isArray(value[key]) && value[key].every((item) => typeof item === 'string'), `trace JSONL line ${record.number} field ${key} must be an array of source IDs`)
    }
    if (value.resource_states !== undefined) {
      check(Array.isArray(value.resource_states), `trace JSONL line ${record.number} field resource_states must be an array`)
      for (const state of value.resource_states) {
        check(state && typeof state === 'object' && !Array.isArray(state), `trace JSONL line ${record.number} resource state must be an object`)
        check(typeof state.instance === 'string' && state.values && typeof state.values === 'object' && !Array.isArray(state.values), `trace JSONL line ${record.number} resource state requires instance and values`)
      }
    }
    if (value.states !== undefined) check(value.states && typeof value.states === 'object' && !Array.isArray(value.states), `trace JSONL line ${record.number} field states must be an object`)
    const { record: _record, ...event } = value
    return event
  })
  check(events.length > 0, 'trace JSONL has no event records')
  return { id: header.id, timebase: header.timebase, provenance: header.provenance, events }
}

export function stringifyOperationTraceJsonl(trace) {
  check(trace && typeof trace === 'object' && !Array.isArray(trace), 'operation trace must be an object')
  const allowedTrace = new Set(['id', 'timebase', 'provenance', 'events'])
  check(Object.keys(trace).every((key) => allowedTrace.has(key)), 'operation trace has unsupported fields')
  const records = [
    { record: 'trace', schema_version: 'operation-trace/0.1', id: trace.id, timebase: trace.timebase, provenance: trace.provenance },
    ...(Array.isArray(trace.events) ? trace.events.map((event) => ({ ...event, record: 'event' })) : []),
  ]
  const text = records.map((record) => JSON.stringify(record)).join('\n') + '\n'
  parseOperationTraceJsonl(text)
  return text
}

export function writeOperationTraceJsonl(trace, outPath) {
  const text = stringifyOperationTraceJsonl(trace)
  writeFileSync(outPath, text, { flag: 'wx' })
  return text
}

export function readOperationTrace(file) {
  const text = readFileSync(file, 'utf8')
  if (!/\.(?:jsonl|ndjson)$/i.test(file)) return JSON.parse(text)
  return parseOperationTraceJsonl(text)
}

// Compile a tool-neutral event trace through an explicit source-ID crosswalk.
// Trace event fields: {id,time,kind,instances,signals,ports,states,resource_states,predecessors,concurrent_group,label}.
// Bindings maps source IDs to Circuit IR instance/net IDs and `instance.port` refs.
export function compileOperationIR(runDir, tracePath, bindingsPath, outPath) {
  const circuit = read(join(runDir, 'circuit.json'))
  const trace = readOperationTrace(tracePath)
  const bindings = read(bindingsPath)
  const moduleId = bindings.module_id
  const module = circuit.modules.find((m) => m.id === moduleId)
  check(module, 'unknown Operation IR module ' + moduleId)
  check(Array.isArray(trace.events) && trace.events.length, 'trace.events required')
  const instIds = new Set(module.instances.map((x) => x.id))
  const netIds = new Set(module.nets.map((x) => x.id))
  const portIds = new Set([
    ...module.instances.flatMap((x) => x.ports.map((p) => `${x.id}.${p.id}`)),
    ...module.ports.map((p) => `@.${p.id}`),
  ])
  const mapRefs = (items, table, known, what) => (items ?? []).map((source) => {
    const id = table?.[source]
    check(typeof id === 'string' && known.has(id), `unresolved ${what} source ref ${source}`)
    return id
  })
  const events = trace.events.map((e, i) => {
    check(e && typeof e.id === 'string' && typeof e.kind === 'string', `invalid trace event ${i}`)
    const instances = mapRefs(e.instances, bindings.instances, instIds, 'instance')
    const nets = mapRefs(e.signals, bindings.nets, netIds, 'net')
    const ports = mapRefs(e.ports, bindings.ports, portIds, 'port')
    const control = nets.filter((n) => module.nets.find((x) => x.id === n)?.kind === 'control')
    const resourceStates = (e.resource_states ?? []).map((r) => ({
      instance_ref: mapRefs([r.instance], bindings.instances, instIds, 'instance')[0],
      values: r.values,
      ...(r.status ? { status: r.status } : {}),
      ...(r.status_detail ? { status_detail: r.status_detail } : {}),
    }))
    return {
      id: e.id, kind: e.kind,
      ...(e.time !== undefined ? { time: e.time } : {}),
      instance_refs: [...new Set(instances)], net_refs: [...new Set(nets.filter((n) => !control.includes(n)))],
      port_refs: [...new Set(ports)], control_net_refs: [...new Set(control)],
      states: e.states ?? {}, predecessors: e.predecessors ?? [],
      resource_states: resourceStates,
      ...(e.concurrent_group ? { concurrent_group: e.concurrent_group } : {}),
      label: e.label ?? e.kind,
    }
  })
  const byId = new Map()
  for (const event of events) {
    check(!byId.has(event.id), `duplicate Operation IR event id ${event.id}`)
    byId.set(event.id, event)
  }
  for (const event of events) for (const predecessor of event.predecessors) {
    check(predecessor !== event.id, `Operation IR event ${event.id} cannot precede itself`)
    check(byId.has(predecessor), `Operation IR event ${event.id} has unknown predecessor ${predecessor}`)
  }
  const visiting = new Set(), visited = new Set()
  const visit = (id) => {
    check(!visiting.has(id), `Operation IR predecessor cycle includes ${id}`)
    if (visited.has(id)) return
    visiting.add(id)
    for (const predecessor of byId.get(id).predecessors) visit(predecessor)
    visiting.delete(id)
    visited.add(id)
  }
  for (const id of byId.keys()) visit(id)
  const ir = {
    schema_version: '0.2', id: trace.id ?? 'operation', circuit_revision: circuit.revision,
    circuit_hash: hash(json(circuit)), module_id: moduleId,
    ...(trace.provenance ? { provenance: { ...trace.provenance, artifact_sha256: hash(json(trace)) } } : {}),
    timebase: trace.timebase ?? 'unspecified', events,
  }
  validate('operation_ir', ir)
  writeFileSync(outPath, json(ir), { flag: 'wx' })
  return ir
}
