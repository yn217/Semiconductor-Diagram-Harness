import { check, visible } from './model.js'

// Walk upstream only from the declared join. Stop before the launch resource.
export function pipelines(m) {
  const nodes = new Map(m.instances.map((n) => [n.id, n]))
  const incoming = new Map()
  for (const net of m.nets.filter(visible))
    for (const sink of net.sinks) {
      const edges = incoming.get(sink.instance_id) ?? []
      edges.push({
        net: net.id,
        from: net.source.instance_id,
        port: sink.port_id,
      })
      incoming.set(sink.instance_id, edges)
    }
  const seen = new Set()
  return (m.pipelines ?? []).map((spec) => {
    const { id, start, end, clock_domain, expected } = spec
    check(
      !seen.has(id) && start !== end && nodes.has(start) && nodes.has(end),
      'pipeline endpoints ' + id,
    )
    seen.add(id)
    const inputs = incoming.get(end) ?? []
    check(inputs.length >= 2, 'pipeline join ' + end)
    const exceptions = new Map()
    for (const item of spec.exceptions ?? []) {
      check(
        inputs.some((e) => e.port === item.port) &&
          !exceptions.has(item.port) &&
          item.reason.trim() &&
          item.stages !== expected,
        'invalid exception ' + id,
      )
      exceptions.set(item.port, item)
    }
    check(
      spec.transaction.trim() && spec.condition.trim(),
      'empty path context ' + id,
    )
    const paths = []
    function risks(n) {
      const reasons = []
      if (n.clock_domain && n.clock_domain !== clock_domain)
        reasons.push('clock:' + n.id)
      if (n.timing) reasons.push(n.timing + ':' + n.id)
      if (['fifo', 'memory', 'module'].includes(n.type))
        reasons.push(n.type + ':' + n.id)
      if (n.type === 'register' && !n.clock_domain)
        reasons.push('missing-clock:' + n.id)
      return reasons
    }
    const pending = inputs.map((edge) => ({
      edge,
      port: edge.port,
      visited: [end],
      nets: [],
      ff: [],
      reasons: risks(nodes.get(end)),
    }))
    let visits = 0
    while (pending.length) {
      check(++visits <= 50000, 'pipeline expansion limit ' + id)
      const { edge, port, visited, nets, ff, reasons } = pending.pop()
      const n = nodes.get(edge.from)
      nets.unshift(edge.net)
      if (!n) reasons.push('boundary')
      else if (visited.includes(n.id)) reasons.push('feedback:' + n.id)
      else {
        visited.push(n.id)
        reasons.push(...risks(n))
        if (n.id !== start) {
          if (n.type === 'register') ff.unshift(n.id)
          if (!n.gate && n.type !== 'register')
            reasons.push('unmodeled:' + n.id)
          const prev = incoming.get(n.id) ?? []
          if (prev.length) {
            for (const e of prev)
              pending.push({
                edge: e,
                port,
                visited: [...visited],
                nets: [...nets],
                ff: [...ff],
                reasons: [...reasons],
              })
            continue
          }
          reasons.push('other-source:' + n.id)
        }
      }
      const exception = exceptions.get(port),
        target = exception?.stages ?? expected
      const delta = reasons.length ? null : ff.length - target
      paths.push({
        port,
        nets,
        ff,
        stages: ff.length,
        expected: target,
        delta,
        nominal_delta: reasons.length ? null : ff.length - expected,
        reasons,
        status: reasons.length
          ? 'UNKNOWN'
          : delta
            ? 'MISMATCH'
            : exception
              ? 'INTENTIONAL'
              : 'MATCH',
      })
    }
    check(
      paths.some(
        (p) =>
          m.nets.find((n) => n.id === p.nets[0]).source.instance_id === start,
      ),
      'unreachable launch ' + id,
    )
    const status = ['MISMATCH', 'UNKNOWN', 'INTENTIONAL', 'MATCH'].find((s) =>
      paths.some((p) => p.status === s),
    )
    const counts = paths.map((p) => p.stages)
    return {
      ...spec,
      module_id: m.id,
      status,
      spread: paths.some((p) => p.reasons.length)
        ? null
        : Math.max(...counts) - Math.min(...counts),
      paths,
    }
  })
}

export function stageLabels(m) {
  const labels = new Map()
  for (const report of pipelines(m))
    for (const path of report.paths) {
      path.ff.forEach((id, i) => {
        const value = path.reasons.length ? '?' : String(i + 1)
        labels.set(id, labels.has(id) && labels.get(id) !== value ? '?' : value)
      })
    }
  return labels
}

export function pipelineReport(circuit, files, render, drawings) {
  const results = circuit.modules
    .filter((m) => drawings.has(m.id))
    .flatMap(pipelines)
  if (!results.length) return []
  files['pipeline.json'] =
    JSON.stringify({ revision: circuit.revision, results }, null, 2) + '\n'
  const lines = [
    '# FF段数検査',
    '',
    '起点直後を0段とする。合流資源自体は含めない。UNKNOWN の段数は探索済み区間のみ。',
    '',
  ]
  for (const [index, r] of results.entries()) {
    const file = 'quality/path-' + (index + 1) + '.svg'
    files[file] = render(r)
    lines.push(
      '## ' + r.module_id + ' / ' + r.id + ' — ' + r.status,
      '',
      '![合流点別の比較](' + file + ')',
      '',
      r.start +
        ' → ' +
        r.end +
        '　' +
        r.clock_domain +
        '　' +
        r.transaction +
        '　' +
        r.condition,
      '',
      '基準 ' + r.expected + '段、最大段差 ' + (r.spread ?? '不明'),
      '',
      '|合流端子|経路|FF列|段数|期待|差|判定|理由|',
      '|---|---|---|---:|---:|---:|---|---|',
    )
    for (const p of r.paths)
      lines.push(
        '|' +
          [
            p.port,
            p.nets.join(' → '),
            p.ff.join(' → '),
            p.stages,
            p.expected,
            p.delta ?? '?',
            p.status,
            p.reasons.join(', ') ||
              r.exceptions?.find((e) => e.port === p.port)?.reason ||
              '',
          ].join('|') +
          '|',
      )
    lines.push('')
  }
  files['pipeline.md'] = lines.join('\n')
  return results.flatMap((r) =>
    r.paths
      .filter((p) => ['UNKNOWN', 'MISMATCH'].includes(p.status))
      .map((p) => ({
        kind: 'pipeline',
        module: r.module_id,
        id: r.id,
        port: p.port,
        nets: p.nets,
        status: p.status,
        delta: p.delta,
        reasons: p.reasons,
      })),
  )
}
