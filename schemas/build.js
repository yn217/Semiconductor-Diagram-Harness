// Single source for the standalone JSON Schema files.
import { writeFileSync } from 'node:fs'
const obj = (properties, optional = []) => ({
  type: 'object',
  properties,
  required: Object.keys(properties).filter((k) => !optional.includes(k)),
  additionalProperties: false,
})
const list = (items, minItems = 0) => ({ type: 'array', items, minItems })
const map = (additionalProperties) => ({ type: 'object', additionalProperties })
const str = { type: 'string', minLength: 1, pattern: '^[^\\x00-\\x1f]+$' }
const id = { type: 'string', pattern: '^[a-zA-Z][a-zA-Z0-9_-]*$' }
const num = { type: 'number' },
  bits = { type: 'integer', minimum: 1 }
const point = { ...list(num, 2), maxItems: 2 }
const kind = { enum: ['data', 'address', 'control', 'clock', 'reset'] }
const port = obj(
  {
    id,
    direction: { enum: ['in', 'out'] },
    kind,
    width_bits: bits,
    signed: { type: 'boolean' },
    width_parameter: id,
    bit_map: list({ type: 'integer', minimum: 0 }, 1),
  },
  ['signed', 'width_parameter', 'bit_map'],
)
const end = obj({ instance_id: { anyOf: [id, { type: 'null' }] }, port_id: id })
const instance = obj(
  {
    id,
    type: {
      enum: [
        'interface',
        'memory',
        'fifo',
        'register',
        'compute',
        'control',
        'module',
        'switch',
      ],
    },
    label: str,
    gate: { enum: ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'NOT', 'DFF', 'SEL'] },
    clock_domain: id,
    timing: {
      enum: ['stall', 'enable', 'cdc', 'variable', 'multicycle', 'feedback'],
    },
    select: obj({ signal: id, meaning: str, zero: id, one: id }),
    detail: str,
    module_ref: id,
    generate_index: { type: 'integer', minimum: 0 },
    parameters: map({ type: 'integer' }),
    // VIEW-006: this interface instance is a set of external ports, not a
    // resource (declared in the IR, never inferred from names or types).
    external_ports: { type: 'boolean' },
    ports: list(port),
  },
  [
    'external_ports',
    'detail',
    'module_ref',
    'gate',
    'select',
    'clock_domain',
    'timing',
    'parameters',
    'generate_index',
  ],
)
const net = obj(
  {
    id,
    source: end,
    sinks: list(end, 1),
    kind,
    payload_width_bits: bits,
    physical_width_bits: bits,
    clock_frequency_mhz: { type: 'number', exclusiveMinimum: 0 },
    transfers_per_cycle: bits,
    parallel_channels: bits,
    efficiency: { type: 'number', minimum: 0, maximum: 1 },
    required_GBps: { type: 'number', minimum: 0 },
    latency_cycles: { type: 'integer', minimum: 0 },
  },
  [
    'clock_frequency_mhz',
    'transfers_per_cycle',
    'parallel_channels',
    'efficiency',
    'required_GBps',
    'latency_cycles',
  ],
)
const group = obj(
  {
    id,
    parent_module_id: id,
    member_ids: list(id, 1),
    label: str,
    reason: str,
    display: { type: 'boolean' },
  },
  ['display'],
)
const module = obj(
  {
    id,
    name: str,
    ports: list(port),
    instances: list(instance),
    nets: list(net),
    groups: list(group),
    black_box: { type: 'boolean' },
    pipelines: list(
      obj(
        {
          id,
          start: id,
          end: id,
          clock_domain: id,
          transaction: str,
          condition: str,
          expected: { type: 'integer', minimum: 0 },
          exceptions: list(
            obj({
              port: id,
              stages: { type: 'integer', minimum: 0 },
              reason: str,
            }),
            1,
          ),
        },
        ['exceptions'],
      ),
      1,
    ),
  },
  ['black_box', 'pipelines'],
)
const version = { schema_version: { const: '0.1' } }
const rect = obj({
  x: num,
  y: num,
  w: { type: 'number', exclusiveMinimum: 0 },
  h: { type: 'number', exclusiveMinimum: 0 },
})
const planFields = {
  ...version,
  id,
  auto: { type: 'boolean' },
  circuit_revision: str,
  centers: map(point),
  pins: map(
    obj({ side: { enum: ['left', 'right', 'top', 'bottom'] }, offset: num }),
  ),
  via: map(list(point)),
  // RT-010: reason per route "net>instance.port" with 3+ bends.
  bend_reasons: map(str),
}
const positive = { type: 'number', exclusiveMinimum: 0 }
const nonnegative = { type: 'number', minimum: 0 }
const orientation = { enum: ['R0', 'R90', 'R180', 'R270', 'MX', 'MY'] }
const location = obj({ x: num, y: num, orientation })
const macro = obj(
  {
    id,
    w: positive,
    h: positive,
    halo: nonnegative,
    orientations: { ...list(orientation, 1), uniqueItems: true },
    fixed: location,
    pins: map(point),
    clock_domain: str,
    power_domain: str,
    pin_clocks: map(str),
  },
  ['fixed', 'clock_domain', 'power_domain', 'pin_clocks'],
)
const physical = obj({
  units: { enum: ['mm', 'um'] },
  die: obj({ w: positive, h: positive }),
  keepouts: list(rect),
  technology: obj(
    {
      source: str,
      model_version: str,
      metal: str,
      pvt: { anyOf: [str, { type: 'null' }] },
      unknown_reason: str,
      wire_ps_per_mm: positive,
      overhead_ps: nonnegative,
      ff_area_um2: nonnegative,
      ff_power_uw: nonnegative,
    },
    ['unknown_reason', 'ff_area_um2', 'ff_power_uw'],
  ),
  macros: list(macro, 1),
  layouts: list(
    obj({ id, locations: map(location), via: map(list(point)) }),
    1,
  ),
})
const schemas = {
  analysis: obj(
    {
      ...version,
      circuit_revision: str,
      module_id: id,
      source: str,
      assumptions: list(str, 1),
      merges: list(
        obj({
          id,
          instance_id: id,
          inputs: { ...list(id, 2), uniqueItems: true },
          output: id,
          concurrency: { enum: ['simultaneous', 'exclusive', 'unknown'] },
          reason: str,
        }),
      ),
      round_trips: list(obj({ id, request: id, response: id })),
      physical,
    },
    ['physical', 'round_trips'],
  ),
  circuit: obj(
    {
      ...version,
      top_module_id: id,
      revision: str,
      source: str,
      assumptions: list(str),
      modules: list(module, 1),
      expansion: obj({
        partial: list(str, 1),
        comparisons: list(
          obj({
            id,
            start: str,
            end: str,
            inputs: list(id, 2),
            through: str,
            launch_ports: list(id, 2),
            clock_domain: id,
            transaction: str,
            condition: str,
            expected: { type: 'integer', minimum: 0 },
          }),
        ),
      }),
    },
    ['expansion'],
  ),
  placement: obj(
    {
      ...planFields,
      modules: map(obj(planFields, ['auto', 'pins', 'bend_reasons'])),
    },
    ['auto', 'pins', 'modules', 'bend_reasons'],
  ),
  layout: obj({
    ...version,
    id,
    circuit_revision: str,
    units: { const: 'px' },
    view_kind: { const: 'datapath' },
    node_rects: map(rect),
    group_rects: map(rect),
    heading_rects: map(rect),
    port_positions: map(point),
    // View-level frame around a regular array (comb.js); not an IR group.
    array_rects: map(obj({ x: num, y: num, w: num, h: num, label: str, heading: rect })),
    routes: list(
      obj(
        {
          net_id: id,
          points: list(point, 2),
          stroke: num,
          label: rect,
          sink: end,
          junction: point,
          bundle_label: rect,
        },
        ['sink', 'junction', 'bundle_label'],
      ),
    ),
  }, ['array_rects']),
  overlay: obj({
    ...version,
    id,
    base_layout_hash: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    operation: str,
    steps: list(
      obj({
        id,
        net_refs: {
          ...list(
            {
              type: 'string',
              pattern:
                '^[a-zA-Z][a-zA-Z0-9_-]*(@[a-zA-Z][a-zA-Z0-9_-]*[.][a-zA-Z][a-zA-Z0-9_-]*)?$',
            },
            0,
          ),
          uniqueItems: true,
        },
        predecessors: list(id),
        text: str,
        time: { anyOf: [{ type: 'number' }, { type: 'string' }] },
        sequence: { type: 'integer', minimum: 1 },
        instance_refs: list(id),
        port_refs: list(str),
        states: map({ anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }] }),
        resource_states: list(obj({
          instance_ref: id,
          values: map({ anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }] }),
          status: { enum: ['stall', 'backpressure', 'credit-wait', 'credit-return', 'resumed', 'selected', 'full', 'ready'] },
          status_detail: str,
        }, ['status', 'status_detail']), 0),
        control_net_refs: list(id),
        net_states: list(obj({ net_ref: id, status: { enum: ['active', 'waiting', 'blocked', 'held'] }, status_detail: str }, ['status_detail']), 0),
        path_groups: list(obj({ id, label: str, transaction_id: str, net_refs: list(str), control_net_refs: list(id) }, ['transaction_id']), 1),
      }, ['time', 'sequence', 'instance_refs', 'port_refs', 'states', 'resource_states', 'control_net_refs', 'path_groups', 'net_states']),
      1,
    ),
  }),
  operation_ir: obj({
    schema_version: { const: '0.2' },
    id,
    circuit_revision: str,
    circuit_hash: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    module_id: id,
    provenance: obj({
      kind: { enum: ['rtl_simulation', 'behavioral_model', 'reference_model', 'authored'] },
      tool: str,
      version: str,
      scenario: str,
      tool_sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' },
      artifact_sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    }, ['tool', 'version', 'scenario', 'tool_sha256', 'artifact_sha256']),
    base_layout_hash: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    base_diagram_hash: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    timebase: str,
    events: list(obj({
      id,
      time: { anyOf: [{ type: 'number' }, { type: 'string' }] },
      kind: str,
      instance_refs: list(id),
      net_refs: list(str),
      port_refs: list(str),
      control_net_refs: list(id),
      path_groups: list(obj({ id, label: str, transaction_id: str, net_refs: list(str), control_net_refs: list(id) }, ['transaction_id']), 1),
      net_states: list(obj({ net_ref: id, status: { enum: ['active', 'waiting', 'blocked', 'held'] }, status_detail: str }, ['status_detail']), 0),
      states: map({ anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }] }),
      resource_states: list(obj({
        instance_ref: id,
        values: map({ anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }] }),
        status: { enum: ['stall', 'backpressure', 'credit-wait', 'credit-return', 'resumed', 'selected', 'full', 'ready'] },
        status_detail: str,
      }, ['status', 'status_detail']), 0),
      predecessors: list(id),
      concurrent_group: str,
      label: str,
    }, ['time', 'instance_refs', 'net_refs', 'port_refs', 'control_net_refs', 'path_groups', 'net_states', 'states', 'predecessors', 'concurrent_group', 'label']), 1),
  }, ['provenance', 'base_layout_hash', 'base_diagram_hash']),
}
for (const [name, schema] of Object.entries(schemas))
  writeFileSync(
    new URL(name + '.schema.json', import.meta.url),
    JSON.stringify(schema, null, 2) + '\n',
  )
