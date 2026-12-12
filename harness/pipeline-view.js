import { svg } from './render.js'
import { width } from './layout.js'

// Reuse the base markup. Mark only nets unique to paths in the same state.
const colors = {
  MISMATCH: '#c33018',
  UNKNOWN: '#855808',
  INTENTIONAL: '#5a39ad',
  MATCH: '#00716b',
}
export function pathView({ view }, report) {
  const nets = new Map(),
    rows = new Map()
  for (const path of report.paths) {
    for (const id of path.nets) {
      if (!nets.has(id)) nets.set(id, path.status)
      else if (nets.get(id) !== path.status) nets.set(id, null)
    }
    const row =
      report.end +
      '.' +
      path.port +
      '    /    ' +
      path.status +
      '    /    ' +
      (path.delta == null
        ? 'unknown depth'
        : path.stages + ' FF   (expected ' + path.expected + ')')
    rows.set(row, colors[path.status])
  }
  let style = '<style>'
  for (const [id, status] of nets) {
    if (!status) continue
    const c = colors[status]
    style +=
      '.trace-' +
      id +
      ' polyline:not(.halo){stroke:' +
      c +
      '}.trace-' +
      id +
      ' path,.trace-' +
      id +
      ' circle{fill:' +
      c +
      '}'
  }
  style += '</style>'
  const { x, y, h } = view.frame
  let count = 0,
    layer = '',
    w = view.frame.w
  for (const [row, c] of rows) {
    w = Math.max(w, width(row, 13) + 32)
    layer +=
      '<text x="' +
      (x + 10) +
      '" y="' +
      (y + h + 22 + count++ * 21) +
      '" font-size="13" fill="' +
      c +
      '">' +
      row +
      '</text>'
  }
  return svg(
    { ...view, base: style + view.base, frame: { ...view.frame, w } },
    layer,
    count * 21 + 8,
  )
}
