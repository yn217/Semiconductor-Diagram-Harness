import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, hash, json, validate } from './model.js'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const TRACE_EVIDENCE_KINDS = ['rtl_simulation', 'behavioral_model', 'reference_model', 'authored']
const RESOURCE_STATUSES = ['stall', 'backpressure', 'credit-wait', 'credit-return', 'resumed', 'selected', 'full', 'ready']
const TRACE_EVENT_FIELDS = new Set(['id', 'time', 'kind', 'instances', 'signals', 'ports', 'states', 'net_states', 'resource_states', 'predecessors', 'concurrent_group', 'path_groups', 'label'])
const RESOURCE_STATE_FIELDS = new Set(['instance', 'values', 'status', 'status_detail'])
const TRACE_NET_STATE_FIELDS = new Set(['signal', 'status', 'status_detail'])
const NET_STATUSES = ['active', 'waiting', 'blocked', 'held']

function validateUniqueStateTargets(items, property, label, description) {
  const targets = items.map((item) => item[property])
  check(new Set(targets).size === targets.length, `${label} ${description} must not duplicate targets`)
}

function validateTraceProvenance(provenance, label) {
  check(provenance && typeof provenance === 'object' && !Array.isArray(provenance), `${label} provenance must be an object`)
  const allowed = new Set(['kind', 'tool', 'version', 'scenario', 'tool_sha256'])
  check(Object.keys(provenance).every((key) => allowed.has(key)), `${label} provenance has unsupported fields`)
  check(TRACE_EVIDENCE_KINDS.includes(provenance.kind), `${label} provenance.kind must classify the evidence`)
  for (const key of ['tool', 'version', 'scenario']) if (provenance[key] !== undefined) check(typeof provenance[key] === 'string' && provenance[key].trim(), `${label} provenance.${key} must be a non-empty string`)
  if (provenance.tool_sha256 !== undefined) check(typeof provenance.tool_sha256 === 'string' && /^[0-9a-f]{64}$/.test(provenance.tool_sha256), `${label} provenance.tool_sha256 must be a lowercase SHA-256 hex digest`)
}

function validateTraceAnnotations(event, label) {
  for (const key of ['concurrent_group', 'label']) {
    if (event[key] !== undefined) check(typeof event[key] === 'string' && event[key].trim(), `${label} ${key} must be a non-empty string`)
  }
}

function validateTraceResourceState(state, label) {
  check(state && typeof state === 'object' && !Array.isArray(state), `${label} resource state must be an object`)
  check(Object.keys(state).every((key) => RESOURCE_STATE_FIELDS.has(key)), `${label} resource state has unsupported fields`)
  check(typeof state.instance === 'string' && state.instance.trim(), `${label} resource state requires a non-empty instance`)
  check(state.values && typeof state.values === 'object' && !Array.isArray(state.values), `${label} resource state requires values object`)
  check(Object.values(state.values).every((v) => v === null || ['string', 'number', 'boolean'].includes(typeof v)), `${label} resource state values must be scalar`)
  if (state.status !== undefined) check(RESOURCE_STATUSES.includes(state.status), `${label} resource state status is unsupported`)
  if (state.status_detail !== undefined) check(typeof state.status_detail === 'string' && state.status_detail.trim(), `${label} resource state status_detail must be a non-empty string`)
}

function validateTraceNetState(state, label) {
  check(state && typeof state === 'object' && !Array.isArray(state), `${label} net state must be an object`)
  check(Object.keys(state).every((key) => TRACE_NET_STATE_FIELDS.has(key)), `${label} net state has unsupported fields`)
  check(typeof state.signal === 'string' && state.signal.trim(), `${label} net state requires a non-empty signal source ID`)
  check(NET_STATUSES.includes(state.status), `${label} net state status is unsupported`)
  if (state.status_detail !== undefined) check(typeof state.status_detail === 'string' && state.status_detail.trim(), `${label} net state status_detail must be a non-empty string`)
}

function validateTracePathGroups(groups, signals, label) {
  check(Array.isArray(groups) && groups.length > 0, `${label} path_groups must be a non-empty array`)
  const ids = new Set(), grouped = []
  for (const group of groups) {
    check(group && typeof group === 'object' && !Array.isArray(group), `${label} path group must be an object`)
    check(Object.keys(group).every((key) => ['id', 'label', 'transaction_id', 'signals'].includes(key)), `${label} path group has unsupported fields`)
    check(typeof group.id === 'string' && group.id.trim() && !ids.has(group.id), `${label} path group id must be unique and non-empty`)
    check(typeof group.label === 'string' && group.label.trim(), `${label} path group label must be non-empty`)
    if (group.transaction_id !== undefined) check(typeof group.transaction_id === 'string' && group.transaction_id.trim(), `${label} path group transaction_id must be a non-empty string`)
    check(Array.isArray(group.signals) && group.signals.length > 0 && group.signals.every((signal) => typeof signal === 'string' && signal.trim()), `${label} path group signals must be a non-empty array of source IDs`)
    check(new Set(group.signals).size === group.signals.length, `${label} path group signals must be unique`)
    ids.add(group.id); grouped.push(...group.signals)
  }
  check(new Set(grouped).size === grouped.length, `${label} path group signals must not overlap`)
  check(Array.isArray(signals) && grouped.length === signals.length && grouped.every((signal) => signals.includes(signal)), `${label} path groups must partition event signals`)
}

function validateJsonOperationTrace(trace) {
  check(trace && typeof trace === 'object' && !Array.isArray(trace), 'operation trace must be an object')
  check(Object.keys(trace).every((key) => ['id', 'timebase', 'provenance', 'events'].includes(key)), 'operation trace has unsupported fields')
  if (trace.id !== undefined) check(typeof trace.id === 'string' && trace.id.trim(), 'operation trace id must be a non-empty string')
  if (trace.timebase !== undefined) check(typeof trace.timebase === 'string' && trace.timebase.trim(), 'operation trace timebase must be a non-empty string')
  if (trace.provenance !== undefined) {
    validateTraceProvenance(trace.provenance, 'operation trace')
  }
  check(Array.isArray(trace.events) && trace.events.length > 0, 'operation trace events must be a non-empty array')
  for (const [i, event] of trace.events.entries()) {
    const label = `operation trace event ${i + 1}`
    check(event && typeof event === 'object' && !Array.isArray(event), `${label} must be an object`)
    check(Object.keys(event).every((key) => TRACE_EVENT_FIELDS.has(key)), `${label} has unsupported fields`)
    check(typeof event.id === 'string' && event.id.trim(), `${label} requires a non-empty id`)
    check(typeof event.kind === 'string' && event.kind.trim(), `${label} requires a non-empty kind`)
    if (event.time !== undefined) check(typeof event.time === 'number' || typeof event.time === 'string', `${label} time must be a number or string`)
    for (const key of ['instances', 'signals', 'ports', 'predecessors']) {
      if (event[key] !== undefined) check(Array.isArray(event[key]) && event[key].every((item) => typeof item === 'string'), `${label} field ${key} must be an array of source IDs`)
    }
    if (event.path_groups !== undefined) validateTracePathGroups(event.path_groups, event.signals, label)
    if (event.states !== undefined) {
      check(event.states && typeof event.states === 'object' && !Array.isArray(event.states), `${label} states must be an object`)
      check(Object.values(event.states).every((v) => v === null || ['string', 'number', 'boolean'].includes(typeof v)), `${label} state values must be scalar`)
    }
    if (event.resource_states !== undefined) {
      check(Array.isArray(event.resource_states), `${label} resource_states must be an array`)
      event.resource_states.forEach((state) => validateTraceResourceState(state, label))
      validateUniqueStateTargets(event.resource_states, 'instance', label, 'resource_states')
    }
    if (event.net_states !== undefined) {
      check(Array.isArray(event.net_states), `${label} net_states must be an array`)
      event.net_states.forEach((state) => validateTraceNetState(state, label))
      validateUniqueStateTargets(event.net_states, 'signal', label, 'net_states')
    }
    validateTraceAnnotations(event, label)
  }
  return trace
}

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
  validateTraceProvenance(header.provenance, 'trace JSONL line 1')
  const events = records.slice(1).map((record) => {
    const value = parseRecord(record)
    check(value?.record === 'event', `trace JSONL line ${record.number} must be an event record`)
    check(!Array.isArray(value), `trace JSONL line ${record.number} event must be an object`)
    const allowedEvent = new Set(['record', 'id', 'time', 'kind', 'instances', 'signals', 'ports', 'states', 'net_states', 'resource_states', 'predecessors', 'concurrent_group', 'path_groups', 'label'])
    check(Object.keys(value).every((key) => allowedEvent.has(key)), `trace JSONL line ${record.number} has unsupported event fields`)
    check(typeof value.id === 'string' && value.id.trim(), `trace JSONL line ${record.number} requires a non-empty event id`)
    check(typeof value.kind === 'string' && value.kind.trim(), `trace JSONL line ${record.number} requires an event kind`)
    if (value.time !== undefined) check(typeof value.time === 'number' || typeof value.time === 'string', `trace JSONL line ${record.number} field time must be a number or string`)
    for (const key of ['instances', 'signals', 'ports', 'predecessors']) {
      if (value[key] === undefined) continue
      check(Array.isArray(value[key]) && value[key].every((item) => typeof item === 'string'), `trace JSONL line ${record.number} field ${key} must be an array of source IDs`)
    }
    if (value.path_groups !== undefined) validateTracePathGroups(value.path_groups, value.signals, `trace JSONL line ${record.number}`)
    if (value.resource_states !== undefined) {
      check(Array.isArray(value.resource_states), `trace JSONL line ${record.number} field resource_states must be an array`)
      for (const state of value.resource_states) {
        check(state && typeof state === 'object' && !Array.isArray(state), `trace JSONL line ${record.number} resource state must be an object`)
        validateTraceResourceState(state, `trace JSONL line ${record.number}`)
      }
      validateUniqueStateTargets(value.resource_states, 'instance', `trace JSONL line ${record.number}`, 'resource_states')
    }
    if (value.net_states !== undefined) {
      check(Array.isArray(value.net_states), `trace JSONL line ${record.number} field net_states must be an array`)
      for (const state of value.net_states) validateTraceNetState(state, `trace JSONL line ${record.number}`)
      validateUniqueStateTargets(value.net_states, 'signal', `trace JSONL line ${record.number}`, 'net_states')
    }
    if (value.states !== undefined) {
      check(value.states && typeof value.states === 'object' && !Array.isArray(value.states), `trace JSONL line ${record.number} field states must be an object`)
      check(Object.values(value.states).every((v) => v === null || ['string', 'number', 'boolean'].includes(typeof v)), `trace JSONL line ${record.number} state values must be scalar`)
    }
    validateTraceAnnotations(value, `trace JSONL line ${record.number}`)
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
  validateJsonOperationTrace(trace)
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
  writeFileSync(outPath, text)
  return text
}

export function readOperationTrace(file) {
  const text = readFileSync(file, 'utf8')
  if (!/\.(?:jsonl|ndjson)$/i.test(file)) return validateJsonOperationTrace(JSON.parse(text))
  return parseOperationTraceJsonl(text)
}

// Compile a tool-neutral event trace through an explicit source-ID crosswalk.
// Trace event fields: {id,time,kind,instances,signals,ports,states,net_states,resource_states,predecessors,concurrent_group,path_groups,label}.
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
    const pathGroups = e.path_groups?.map((group) => ({
      id: group.id, label: group.label, ...(group.transaction_id ? { transaction_id: group.transaction_id } : {}),
      net_refs: [...new Set(mapRefs(group.signals.filter((source) => module.nets.find((net) => net.id === bindings.nets?.[source])?.kind !== 'control'), bindings.nets, netIds, 'path-group net'))],
      control_net_refs: [...new Set(mapRefs(group.signals.filter((source) => module.nets.find((net) => net.id === bindings.nets?.[source])?.kind === 'control'), bindings.nets, netIds, 'path-group net'))],
    }))
    if (nets.length && ports.length) {
      const eventEndpoints = new Set(nets.flatMap((id) => {
        const net = module.nets.find((item) => item.id === id)
        return [net.source, ...(net.sinks ?? [])]
          .filter((endpoint) => endpoint && typeof endpoint.port_id === 'string')
          .map((endpoint) => `${endpoint.instance_id == null ? '@' : endpoint.instance_id}.${endpoint.port_id}`)
      }))
      for (const port of ports) check(eventEndpoints.has(port), `port ref ${port} is not an endpoint of any event signal`)
    }
    const control = nets.filter((n) => module.nets.find((x) => x.id === n)?.kind === 'control')
    const netStates = (e.net_states ?? []).map((state) => {
      const net_ref = mapRefs([state.signal], bindings.nets, netIds, 'net state')[0]
      check(nets.includes(net_ref), `net state ${state.signal} must also appear in event signals`)
      return { net_ref, status: state.status, ...(state.status_detail ? { status_detail: state.status_detail } : {}) }
    })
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
      ...(pathGroups ? { path_groups: pathGroups } : {}),
      ...(netStates.length ? { net_states: netStates } : {}),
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
