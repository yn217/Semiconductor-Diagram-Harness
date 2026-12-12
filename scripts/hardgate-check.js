// Hard gate on an existing layout (+ optional SVG) of an example.
// Usage: node scripts/hardgate-check.js EXAMPLE LAYOUT_JSON [SVG] [N_SHOWN]
import { readFileSync } from 'node:fs'
import { load } from './poc/common.js'
import { hardGate } from '../harness/hardgate.js'
const [ex, file, svgf, shown = '0'] = process.argv.slice(2)
const { top } = load(ex)
const r = hardGate(top, JSON.parse(readFileSync(file)), svgf ? readFileSync(svgf, 'utf8') : null)
console.log(ex, file.split(/[\/]/).pop(), r.legal ? 'LEGAL' : 'ILLEGAL', JSON.stringify(r.counts))
for (const x of r.violations.slice(0, Number(shown))) console.log('  ', x.rule, x.id, x.message)
process.exitCode = r.legal ? 0 : 1
