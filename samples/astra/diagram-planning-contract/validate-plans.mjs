import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import Ajv from 'ajv'

const root = process.cwd()
const dir = path.join(root, 'samples/astra/diagram-planning-contract')
const schema = JSON.parse(fs.readFileSync(path.join(dir, 'plan.schema.json'), 'utf8'))
const ajv = new Ajv({ allErrors: true, strict: false })
const validateSchema = ajv.compile(schema)
const endpoint = (e) => `${e.instance_id ?? '@'}.${e.port_id}`
const digest = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex')
const outputs = []
const requestedPlans = process.argv.slice(2)
const planPaths = requestedPlans.length
  ? requestedPlans.map((file) => path.resolve(root, file))
  : fs.readdirSync(dir).filter((file) => file.endsWith('.json') && file !== 'plan.schema.json').sort().map((file) => path.join(dir, file))

function assert(ok, message) {
  if (!ok) throw new Error(message)
}

function walkCoordinates(value, trail = '$') {
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    assert(!/^(x|y|cx|cy|coordinates|route_points|centers|node_rects|pin_positions)$/i.test(key), `${trail}.${key}: absolute geometry is prohibited`)
    walkCoordinates(child, `${trail}.${key}`)
  }
}

for (const planPath of planPaths) {
  const filename = path.relative(root, planPath)
  const planBytes = fs.readFileSync(planPath)
  const plan = JSON.parse(planBytes)
  assert(validateSchema(plan), `${filename}: schema errors ${JSON.stringify(validateSchema.errors)}`)
  walkCoordinates(plan)

  const circuitPath = path.join(root, plan.source.path)
  const circuitBytes = fs.readFileSync(circuitPath)
  const circuitHash = digest(circuitBytes)
  assert(circuitHash === plan.source.sha256, `${filename}: source hash mismatch`)
  const circuit = JSON.parse(circuitBytes)
  assert(circuit.revision === plan.source.revision, `${filename}: circuit revision mismatch`)
  const module = circuit.modules.find((item) => item.id === plan.source.module_id)
  assert(module, `${filename}: module not found: ${plan.source.module_id}`)

  const instances = new Map(module.instances.map((item) => [item.id, item]))
  const nets = new Map(module.nets.map((item) => [item.id, item]))
  const roleIds = plan.resource_roles.map((item) => item.instance_id)
  assert(new Set(roleIds).size === roleIds.length, `${filename}: duplicate resource role`)
  for (const id of roleIds) assert(instances.has(id), `${filename}: unknown role resource ${id}`)

  const groupIds = new Set()
  for (const group of plan.functional_groups) {
    assert(!groupIds.has(group.id), `${filename}: duplicate group ${group.id}`)
    groupIds.add(group.id)
    for (const id of group.members) assert(instances.has(id), `${filename}: group ${group.id} references unknown instance ${id}`)
  }

  const boundaryIds = new Set()
  const modulePortIds = new Set(module.ports.map((port) => port.id))
  const modulePorts = new Map(module.ports.map((port) => [port.id, port]))
  const validateExternalTerminals = (net) => {
    const width = net.physical_width_bits ?? net.width_bits
    const check = (terminal, expectedDirection) => {
      if (terminal.instance_id !== null) return
      const port = modulePorts.get(terminal.port_id)
      assert(port, `${filename}: ${net.id} references unknown boundary port ${terminal.port_id}`)
      assert(port.direction === expectedDirection, `${filename}: ${net.id} boundary ${terminal.port_id} direction ${port.direction} != ${expectedDirection}`)
      assert(port.width_bits === width, `${filename}: ${net.id} boundary ${terminal.port_id} width ${port.width_bits} != ${width}`)
      assert(port.kind === net.kind, `${filename}: ${net.id} boundary ${terminal.port_id} kind ${port.kind} != ${net.kind}`)
    }
    check(net.source, 'in')
    for (const sink of net.sinks) check(sink, 'out')
  }
  const boundaryIndex = new Map()
  for (const group of plan.boundary_groups) {
    assert(!boundaryIds.has(group.id), `${filename}: duplicate boundary group ${group.id}`)
    boundaryIds.add(group.id)
    for (const [index, id] of group.port_ids.entries()) {
      assert(modulePortIds.has(id), `${filename}: boundary group ${group.id} references unknown module port ${id}`)
      assert(!boundaryIndex.has(id), `${filename}: module port ${id} occurs in multiple boundary groups`)
      boundaryIndex.set(id, { group_id: group.id, index })
    }
  }

  const arrays = new Map()
  const arrayIndex = new Map()
  for (const array of plan.arrays) {
    assert(!arrays.has(array.id), `${filename}: duplicate array ${array.id}`)
    arrays.set(array.id, array)
    const indices = array.members.map((member) => member.index)
    assert(new Set(indices).size === indices.length, `${filename}: duplicate index in ${array.id}`)
    if (array.order === 'ascending_index') assert(indices.every((v, i) => i === 0 || indices[i - 1] < v), `${filename}: ${array.id} order does not ascend`)
    const types = new Set()
    for (const member of array.members) {
      const instance = instances.get(member.instance_id)
      assert(instance, `${filename}: ${array.id} references unknown instance ${member.instance_id}`)
      types.add(`${instance.type}/${instance.module_ref ?? ''}`)
      arrayIndex.set(member.instance_id, [...(arrayIndex.get(member.instance_id) ?? []), member.index])
      if (instance.generate_index != null) assert(instance.generate_index === member.index, `${filename}: ${member.instance_id} generate_index mismatch`)
    }
    assert(types.size === 1, `${filename}: ${array.id} contains unlike resource types ${[...types].join(', ')}`)
  }

  const knownLayoutRefs = new Set([...instances.keys(), ...groupIds, ...arrays.keys(), ...boundaryIds])
  for (const relation of plan.relations) {
    assert(knownLayoutRefs.has(relation.subject), `${filename}: relation has unknown subject ${relation.subject}`)
    assert(knownLayoutRefs.has(relation.object), `${filename}: relation has unknown object ${relation.object}`)
  }
  const interfaceById = new Map(plan.interfaces.map((item) => [item.id, item]))
  assert(interfaceById.size === plan.interfaces.length, `${filename}: duplicate interface family ID`)
  for (const zone of plan.route_zones) {
    assert(interfaceById.has(zone.interface_id), `${filename}: route zone references unknown interface ${zone.interface_id}`)
    for (const ref of zone.between) assert(knownLayoutRefs.has(ref), `${filename}: route zone has unknown relative reference ${ref}`)
  }

  const assigned = []
  const resolvedFamilies = []
  for (const family of plan.interfaces) {
    const members = family.members.map((member) => {
      const net = nets.get(member.net_id)
      assert(net, `${filename}: ${family.id} references unknown Net ${member.net_id}`)
      validateExternalTerminals(net)
      const width = net.physical_width_bits ?? net.width_bits
      return {
        net_id: net.id,
        index: member.index,
        width_bits: width,
        source: endpoint(net.source),
        sinks: net.sinks.map(endpoint),
        boundary_ports: [net.source, ...net.sinks].filter((terminal) => terminal.instance_id === null).map((terminal) => terminal.port_id),
        ...(member.endpoint_array_index_map ? { endpoint_array_index_map: member.endpoint_array_index_map, member_index_endpoint: member.member_index_endpoint } : {}),
      }
    })
    const widths = new Set(members.map((member) => member.width_bits))
    assert(widths.size === 1, `${filename}: ${family.id} mixes bus widths; split into separate families`)
    assert(new Set(members.map((member) => member.index)).size === members.length, `${filename}: ${family.id} has duplicate member index`)
    if (members.every((member) => member.index >= 0)) {
      for (let memberPosition = 0; memberPosition < members.length; memberPosition++) {
        const member = members[memberPosition]
        const declaredMember = family.members[memberPosition]
        const net = nets.get(member.net_id)
        const terminals = [net.source, ...net.sinks]
        const indexedRefs = terminals.flatMap((terminal) => {
          if (terminal.instance_id === null) {
            const boundary = boundaryIndex.get(terminal.port_id)
            return boundary ? [{ id: `@.${terminal.port_id}`, indices: [boundary.index], terminal }] : []
          }
          return arrayIndex.has(terminal.instance_id) ? [{ id: terminal.instance_id, indices: arrayIndex.get(terminal.instance_id), terminal }] : []
        })
        if (declaredMember.endpoint_array_index_map) {
          assert(declaredMember.member_index_endpoint, `${filename}: ${family.id}/${member.net_id} endpoint map requires member_index_endpoint`)
          const endpointIds = terminals.map(endpoint)
          const mapEntries = declaredMember.endpoint_array_index_map
          const byEndpoint = new Map(mapEntries.map((entry) => [entry.endpoint, entry]))
          assert(byEndpoint.size === mapEntries.length, `${filename}: ${family.id}/${member.net_id} endpoint map has duplicate endpoints`)
          for (const ref of indexedRefs.filter((entry) => entry.terminal.instance_id !== null)) {
            const endpointId = endpoint(ref.terminal)
            const mapping = byEndpoint.get(endpointId)
            assert(mapping, `${filename}: ${family.id}/${member.net_id} missing endpoint index map for ${endpointId}`)
            const targetArray = arrays.get(mapping.array_id)
            assert(targetArray, `${filename}: ${family.id}/${member.net_id} map references unknown array ${mapping.array_id}`)
            const target = targetArray.members.find((item) => item.instance_id === ref.terminal.instance_id)
            assert(target, `${filename}: ${family.id}/${member.net_id} ${endpointId} is not in mapped array ${mapping.array_id}`)
            assert(target.index === mapping.array_index, `${filename}: ${family.id}/${member.net_id} ${endpointId} index ${target.index} != mapped index ${mapping.array_index}`)
          }
          for (const mapping of mapEntries) {
            assert(endpointIds.includes(mapping.endpoint), `${filename}: ${family.id}/${member.net_id} maps non-endpoint ${mapping.endpoint}`)
            assert(indexedRefs.some((entry) => endpoint(entry.terminal) === mapping.endpoint && entry.terminal.instance_id !== null), `${filename}: ${family.id}/${member.net_id} map endpoint ${mapping.endpoint} is not a repeated-array endpoint`)
          }
          const owner = byEndpoint.get(declaredMember.member_index_endpoint)
          assert(owner, `${filename}: ${family.id}/${member.net_id} member_index_endpoint has no endpoint index map`)
          assert(endpointIds.includes(declaredMember.member_index_endpoint), `${filename}: ${family.id}/${member.net_id} member_index_endpoint is not a Net endpoint`)
          assert(owner.array_index === member.index, `${filename}: ${family.id}/${member.net_id} member index ${member.index} != owner endpoint index ${owner.array_index}`)
          for (const ref of indexedRefs.filter((entry) => entry.terminal.instance_id === null)) {
            assert(ref.indices.includes(member.index), `${filename}: ${family.id}/${member.net_id} boundary index mismatch at ${ref.id}`)
          }
        } else if (indexedRefs.length) {
          assert(indexedRefs.every((entry) => entry.indices.includes(member.index)), `${filename}: ${family.id}/${member.net_id} index does not match every indexed endpoint: ${JSON.stringify(indexedRefs.map(({ id, indices }) => ({ id, indices })))}`)
        }
      }
    }
    assigned.push(...members.map((member) => member.net_id))
    resolvedFamilies.push({ id: family.id, display: family.display, electrical_join: family.electrical_join, members })
  }

  const resolvedNets = []
  const hiddenByKind = module.nets.filter((net) => (plan.hidden_semantic_kinds ?? []).includes(net.kind)).map((net) => net.id)
  const allHiddenIds = [...plan.hidden_semantic_nets, ...hiddenByKind]
  for (const [className, ids] of [['singleton', plan.singleton_nets], ['hidden_semantic', allHiddenIds]]) {
    for (const id of ids) {
      const net = nets.get(id)
      assert(net, `${filename}: ${className} references unknown Net ${id}`)
      validateExternalTerminals(net)
      assigned.push(id)
      resolvedNets.push({ class: className, net_id: id, kind: net.kind, width_bits: net.physical_width_bits ?? net.width_bits, source: endpoint(net.source), sinks: net.sinks.map(endpoint) })
    }
  }
  assert(new Set(assigned).size === assigned.length, `${filename}: a Net is represented more than once`)
  assert(assigned.length === module.nets.length && module.nets.every((net) => assigned.includes(net.id)), `${filename}: plan Net coverage ${assigned.length}/${module.nets.length}`)

  outputs.push({
    status: 'PASS_PLAN_SCHEMA_AND_SOURCE_MAPPING_ONLY',
    plan_id: plan.id,
    plan_sha256: digest(planBytes),
    source_path: plan.source.path,
    source_sha256: circuitHash,
    module: module.id,
    source_instances: module.instances.length,
    source_nets: module.nets.length,
    resource_roles_resolved: roleIds.length,
    functional_groups: plan.functional_groups.length,
    boundary_groups: plan.boundary_groups.map((group) => ({ id: group.id, port_ids: group.port_ids })),
    repeated_arrays: plan.arrays.map((array) => ({ id: array.id, members: array.members.map((m) => [m.instance_id, m.index]) })),
    interface_families: resolvedFamilies,
    singleton_or_hidden_nets: resolvedNets,
    relative_relations: plan.relations,
    route_zones: plan.route_zones,
    absolute_coordinates: 'none',
    rendering: 'NOT_RUN: production CLI has no Diagram Plan input contract; this experiment validates declarative relative intent only',
    limitations: ['does not prove the proposed relations are optimal', 'does not generate placement, pins, or routes', 'does not prove circuit protocol correctness or visual readability', 'resource roles are plan claims with stated evidence basis, not independent RTL verification'],
  })
}

const out = path.join(dir, 'artifacts')
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'relative-plan-validation.json'), JSON.stringify({ status: 'PASS_PLAN_SCHEMA_AND_SOURCE_MAPPING_ONLY', cases: outputs }, null, 2) + '\n')
console.log(JSON.stringify({ status: 'PASS_PLAN_SCHEMA_AND_SOURCE_MAPPING_ONLY', plans: outputs.map(({ plan_id, source_instances, source_nets, resource_roles_resolved }) => ({ plan_id, source_instances, source_nets, resource_roles_resolved })), output: path.join(out, 'relative-plan-validation.json') }, null, 2))
