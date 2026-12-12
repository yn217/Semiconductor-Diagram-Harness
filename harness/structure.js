// Circuit structure recognition (docs/25 SQ-002, instruction §6/§7).
// Works on one projected module definition (model.project). Pure graph
// analysis: no coordinates. The result feeds validators now and placement
// strategies later.
import { visible } from './model.js'

export function recognize(top) {
  const ids = top.instances.map((n) => n.id)
  const inst = new Map(top.instances.map((n) => [n.id, n]))
  const nets = top.nets.filter(visible)
  const out = new Map(ids.map((id) => [id, new Set()]))
  const inn = new Map(ids.map((id) => [id, new Set()]))
  for (const n of nets)
    for (const s of n.sinks) {
      out.get(n.source.instance_id)?.add(s.instance_id)
      inn.get(s.instance_id)?.add(n.source.instance_id)
    }

  // Tarjan SCC: feedback loops.
  let index = 0
  const idx = new Map(),
    low = new Map(),
    stack = [],
    on = new Set(),
    sccs = []
  function strong(v) {
    idx.set(v, index)
    low.set(v, index++)
    stack.push(v)
    on.add(v)
    for (const w of out.get(v)) {
      if (!idx.has(w)) {
        strong(w)
        low.set(v, Math.min(low.get(v), low.get(w)))
      } else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)))
    }
    if (low.get(v) === idx.get(v)) {
      const c = []
      let w
      do {
        w = stack.pop()
        on.delete(w)
        c.push(w)
      } while (w !== v)
      if (c.length > 1 || out.get(v).has(v)) sccs.push(c.sort())
    }
  }
  for (const v of ids) if (!idx.has(v)) strong(v)
  const comp = new Map()
  sccs.forEach((c, i) => c.forEach((v) => comp.set(v, i)))
  // Feedback edges: back edges of a DFS inside each SCC, started from the
  // members entered from outside the loop (e.g. ADD before its accumulator
  // register), so that only the returning edge is feedback.
  const back = new Set()
  for (const c of sccs) {
    const members = new Set(c)
    const entries = c.filter((v) => [...inn.get(v)].some((u) => !members.has(u)))
    const state = new Map()
    const dfs = (v) => {
      state.set(v, 1)
      for (const w of out.get(v)) {
        if (!members.has(w)) continue
        if (state.get(w) === 1) back.add(v + '>' + w)
        else if (!state.get(w)) dfs(w)
      }
      state.set(v, 2)
    }
    for (const v of [...entries, ...c]) if (!state.get(v)) dfs(v)
  }
  const feedbackNets = nets
    .flatMap((n) =>
      n.sinks
        .filter((s) => back.has(n.source.instance_id + '>' + s.instance_id))
        .map((s) => n.id + '>' + s.instance_id + '.' + s.port_id),
    )
    .sort()

  // Broadcast: one net to 3+ sinks, or 2+ sinks of the same type.
  const broadcast = nets
    .filter((n) => {
      const types = n.sinks.map((s) => inst.get(s.instance_id)?.type)
      return n.sinks.length >= 3 || (n.sinks.length >= 2 && new Set(types).size === 1)
    })
    .map((n) => ({ net: n.id, sinks: n.sinks.map((s) => s.instance_id) }))

  // Merge (fan-in) nodes and reduction trees: compute nodes with 2+ distinct
  // data sources, linked source -> sink, outside feedback loops.
  const merge = ids.filter((id) => inn.get(id).size >= 2)
  const red = merge.filter(
    (id) => inst.get(id).type === 'compute' && !comp.has(id),
  )
  const redSet = new Set(red)
  const reduction = []
  const seen = new Set()
  for (const r of red) {
    if (seen.has(r)) continue
    const tree = [],
      todo = [r]
    while (todo.length) {
      const v = todo.pop()
      if (seen.has(v)) continue
      seen.add(v)
      tree.push(v)
      for (const w of [...out.get(v), ...inn.get(v)]) if (redSet.has(w)) todo.push(w)
    }
    if (tree.length >= 2) {
      const root = tree.find((v) => ![...out.get(v)].some((w) => redSet.has(w)))
      reduction.push({ root, nodes: tree.sort(), leaves: tree.filter((v) => ![...inn.get(v)].some((w) => redSet.has(w))).length })
    }
  }

  // Serial chains: maximal runs of 1-in/1-out links (pipelines).
  const single = (v) => inn.get(v).size <= 1 && out.get(v).size <= 1
  const chains = []
  const used = new Set()
  for (const v of ids) {
    if (used.has(v)) continue
    const p = [...inn.get(v)][0]
    const head = inn.get(v).size !== 1 || !single(p) || out.get(p).size !== 1 || comp.has(v)
    if (!head || !single(v)) continue
    const chain = [v]
    used.add(v)
    let c = v
    while (out.get(c).size === 1) {
      const n = [...out.get(c)][0]
      if (used.has(n) || !single(n) || comp.has(n)) break
      chain.push(n)
      used.add(n)
      c = n
    }
    if (chain.length >= 2) chains.push(chain)
  }

  // Parallel lanes: groups or chains with the same type sequence.
  const signature = (members) => members.map((m) => inst.get(m)?.gate ?? inst.get(m)?.type).join('/')
  const laneSets = new Map()
  for (const g of top.groups ?? []) {
    const k = 'group:' + signature(g.member_ids)
    if (!laneSets.has(k)) laneSets.set(k, [])
    laneSets.get(k).push(g.id)
  }
  for (const c of chains) {
    const k = 'chain:' + signature(c)
    if (!laneSets.has(k)) laneSets.set(k, [])
    laneSets.get(k).push(c[0] + '..' + c.at(-1))
  }
  const parallel = [...laneSets]
    .filter(([, v]) => v.length >= 2)
    .map(([k, v]) => ({ kind: k.split(':')[0], signature: k.split(':')[1], lanes: v }))

  // Shared resources: drive 3+ distinct consumers or several groups.
  const groupOf = new Map()
  for (const g of top.groups ?? []) for (const m of g.member_ids) groupOf.set(m, g.id)
  const shared = ids
    .filter((id) => {
      const sinks = [...out.get(id)]
      const groups = new Set(sinks.map((s) => groupOf.get(s)).filter(Boolean))
      return sinks.length >= 3 || groups.size >= 2
    })
    .map((id) => ({ id, consumers: [...out.get(id)].sort() }))

  // Selection trees, arrays, buffers, clock crossings, hierarchy links.
  const sel = ids.filter((id) => inst.get(id).gate === 'SEL' || inst.get(id).type === 'switch')
  const muxTree = sel.filter((id) => [...out.get(id)].some((w) => sel.includes(w)) || [...inn.get(id)].some((w) => sel.includes(w)))
  const refs = new Map()
  for (const n of top.instances)
    if (n.module_ref) refs.set(n.module_ref, [...(refs.get(n.module_ref) ?? []), n.id])
  const bankArray = [...refs].filter(([, v]) => v.length >= 2).map(([m, v]) => ({ module: m, instances: v }))
  const domains = new Map(top.instances.map((n) => [n.id, n.clock_domain]))
  const cdc = nets
    .filter((n) => n.sinks.some((s) => domains.get(s.instance_id) && domains.get(n.source.instance_id) && domains.get(s.instance_id) !== domains.get(n.source.instance_id)))
    .map((n) => n.id)
  const crossbar = ids.filter((id) => inn.get(id).size >= 2 && out.get(id).size >= 2)

  const kinds = {
    feedback: sccs.length,
    broadcast: broadcast.length,
    reduction: reduction.length,
    serial_pipeline: chains.length,
    parallel: parallel.length,
    shared: shared.length,
    mux_tree: muxTree.length ? 1 : 0,
    bank_array: bankArray.length,
    fifo: top.instances.filter((n) => n.type === 'fifo').length,
    cdc: cdc.length + top.instances.filter((n) => n.timing === 'cdc').length,
    many_to_many: crossbar.length,
    hierarchy: refs.size,
  }
  return {
    module_id: top.id,
    kinds,
    feedback: { sccs, nets: feedbackNets },
    broadcast,
    reduction,
    serial_pipelines: chains,
    parallel,
    shared,
    merge_nodes: merge,
    branch_nodes: ids.filter((id) => out.get(id).size >= 2),
    mux_tree: muxTree,
    bank_array: bankArray,
    cdc_nets: cdc,
    many_to_many: crossbar,
    // Not recognised from IR yet: credit return, backpressure, systolic and
    // butterfly need protocol/role annotations or control nets.
    unrecognized: ['credit_return', 'backpressure', 'systolic_array', 'butterfly', 'arbiter_role'],
  }
}
