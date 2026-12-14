// Repeated-structure consistency of one layout (docs/31-lane-consistency.md).
// Usage: node scripts/lane-check.js EXAMPLE LAYOUT_JSON [N_MISMATCHES]
import { readFileSync } from 'node:fs'
import { load } from './poc/common.js'
import { layoutMetrics } from '../harness/metrics.js'
const [ex, file, verbose] = process.argv.slice(2)
const { top, structure } = load(ex)
const l = JSON.parse(readFileSync(file))
const m = layoutMetrics(top, l, structure)
console.log(file.split('/').pop(), 'new', m.lane_consistency, 'old', m.lane_offset_consistency)
for (const r of m.repeated_structure) {
  console.log(' ', r.kind, r.lanes.join(','), 'consistency', r.consistency, JSON.stringify(r.aspects), 'structural', r.structural.length, 'mismatches', r.mismatches.length, 'allowed', r.allowed.length)
  if (verbose) for (const x of r.mismatches.slice(0, +verbose)) console.log('    ', x.lane, x.attribute, x.element, JSON.stringify(x.ref), '->', JSON.stringify(x.actual))
}
