import { evaluate } from './quality.js'
import {
  boundaryId,
  check,
  inspectPlacement,
  json,
  key,
  project,
  visible,
} from './model.js'
import { choose } from './auto.js'
import { layout } from './layout.js'
import { render, svg, png } from './render.js'

export function makeView(top, plan) {
  const attempts = [],
    comparison = {}
  let l
  // docs/33: generation time per view (placement search, routing, evaluation).
  const t0 = performance.now()
  // plan.fixed (docs/35): the centers and pins are given; only routing is automatic.
  if (plan.auto && !plan.fixed) l = choose(top, plan, attempts, comparison)
  else
    for (const spacing of [0, 2, 4]) {
      try {
        l = layout(top, plan, spacing)
        attempts.push({ spacing, result: 'renderable' })
        break
      } catch (e) {
        attempts.push({ spacing, error: e.message })
        if (!e.message.startsWith('no bus label space')) throw e
      }
    }
  check(l, JSON.stringify(attempts))
  if (!comparison.report) {
    // Fixed layouts are judged, not aborted: overlaps become LAY-003/G04 and
    // RT-001 FAIL results in validation.json (QA-002). auto.js still rejects
    // overlapping candidates with acceptGeometry.
    comparison.report = evaluate(top, l)
    comparison.baseline = comparison.report
    comparison.before = l
  }
  const view = render(top, l)
  // Kept out of the hashed outputs (reproducibility): run.js writes timing.json.
  return { l, view, attempts, comparison, ms: Math.round(performance.now() - t0) }
}
export const automatic = (revision) => ({
  schema_version: '0.1',
  id: 'automatic',
  auto: true,
  circuit_revision: revision,
  centers: {},
  via: {},
})

function connection(module, instance_id, port_id) {
  const endKey = key({ instance_id, port_id })
  const net = module.nets.find((n) =>
    [n.source, ...n.sinks].some((e) => key(e) === endKey),
  )
  check(net, 'missing boundary connection ' + module.id + ' ' + endKey)
  return net.id
}

// Store one drawing per definition. The viewer resolves instance paths on
// demand, so a reused module cannot multiply the number of generated files.
// Nets referenced by operations (display metadata, kept off the IR's JSON).
export function markOperationNets(top, nets) {
  if (nets?.size) Object.defineProperty(top, 'op_nets', { value: nets, configurable: true })
}
export const timing = {}
export function hierarchy(circuit, plan, root, files, drawings, opNets = new Map()) {
  const modules = new Map(circuit.modules.map((m) => [m.id, m]))
  const records = new Map()
  function visit(id) {
    if (records.has(id)) return
    const m = modules.get(id)
    const record = {
      id,
      name: m.name,
      black_box: !!m.black_box,
      ports: m.ports,
      children: [],
      hidden_groups: m.groups
        .filter((g) => g.display === false)
        .map((g) => g.id),
    }
    records.set(id, record)
    if (m.black_box) return
    // The root may be a View IR (docs/32); its Circuit IR is root.source.
    const top = id === circuit.top_module_id && root.top ? root.top : project(m)
    let current = root
    if (id !== circuit.top_module_id) {
      const sub =
        plan.modules && Object.hasOwn(plan.modules, id)
          ? plan.modules[id]
          : automatic(circuit.revision)
      try {
        inspectPlacement(top, sub)
        check(
          top.instances.length,
          'empty definition, declare black_box if unknown',
        )
        markOperationNets(top, opNets.get(id))
        current = makeView(top, sub)
        timing[id] = current.ms
      } catch (e) {
        throw Object.assign(new Error('module ' + id + ': ' + e.message), e.diag ? { diag: e.diag } : {})
      }
      const prefix = 'modules/m-' + Buffer.from(id).toString('hex')
      record.svg = prefix + '.svg'
      record.layout = prefix + '.layout.json'
      record.preview = prefix + '.png'
      record.attempts = current.attempts
      files[record.layout] = json(current.l)
      files[record.svg] = svg(current.view)
      files[record.preview] = png(files[record.svg])
    } else {
      record.svg = 'diagram.svg'
      record.layout = 'layout.json'
      record.preview = 'preview.png'
    }
    const { l, view } = current
    drawings.set(id, { ...current, top, source: current.source ?? top })
    const renderedNodes = [...view.base.matchAll(/<g id="node-([^"]+)"/g)].map(
      (match) => match[1],
    )
    const renderedNets = [...view.base.matchAll(/<g id="net-([^".]+)/g)].map(
      (match) => match[1],
    )
    const same = (a, b) => json(a.sort()) === json(b.sort())
    check(
      same(
        renderedNodes,
        top.instances.map((n) => n.id),
      ),
      'rendered node mismatch ' + id,
    )
    check(
      same(
        renderedNets,
        top.nets.filter(visible).flatMap((n) => n.sinks.map(() => n.id)),
      ),
      'rendered net mismatch ' + id,
    )
    record.frame = view.frame
    record.resources = m.instances.map((n) => n.id)
    record.visible_nets = [...new Set(l.routes.map((r) => r.net_id))]
    record.hidden_nets = m.nets.filter((n) => !visible(n)).map((n) => n.id)
    record.boundaries = m.ports.map((p) => ({
      port_id: p.id,
      net: connection(m, null, p.id),
      node: visible(p) ? boundaryId(p.id) : null,
    }))
    for (const n of m.instances.filter((n) => n.module_ref)) {
      const child = modules.get(n.module_ref)
      visit(child.id)
      const links = n.ports.map((p) => {
        const parentNet = connection(m, n.id, p.id)
        const childNet = child.black_box ? null : connection(child, null, p.id)
        // A port aggregated into a bundle is drawn as the bundle port.
        const k = key({ instance_id: n.id, port_id: p.id })
        const viewPort = top.view_ir?.port_map[k] ?? k
        if (visible(p)) {
          check(l.port_positions[viewPort], 'parent pin ' + p.id)
          if (!child.black_box)
            check(
              records
                .get(child.id)
                .boundaries.some(
                  (b) => b.port_id === p.id && b.node && b.net === childNet,
                ),
              'child pin ' + p.id,
            )
        }
        return {
          ...p,
          parent_net: parentNet,
          child_net: childNet,
          visible: visible(p),
          ...(viewPort !== k ? { view_port: viewPort } : {}),
        }
      })
      record.children.push({
        instance: n.id,
        label: n.label,
        definition: child.id,
        rect: l.node_rects[n.id],
        links,
      })
    }
  }
  visit(circuit.top_module_id)
  const tree = {
    schema_version: '0.1',
    root: circuit.top_module_id,
    definitions: [...records.values()],
    unused: [...modules.keys()].filter((id) => !records.has(id)),
  }
  files['hierarchy.json'] = json(tree)
  return tree
}
