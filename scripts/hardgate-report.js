// Hard gate report over the committed drawings: every example (hand and
// automatic placement and its top-3 candidates, samples/placement) and every PoC output (samples/poc).
// Usage: node scripts/hardgate-report.js [OUT=samples/hardgate]
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { load } from './poc/common.js'
import { hardGate } from '../harness/hardgate.js'
import { planView, parseView } from '../harness/view.js'

const [out = 'samples/hardgate'] = process.argv.slice(2)
const rows = []
function check(ex, source, layoutFile, svgFile) {
  const loaded = load(ex)
  // Own automatic drawings use the default View IR (docs/32); hand layouts and
  // PoC outputs are drawn from the projected Circuit IR.
  const top = /^own auto/.test(source) ? planView(loaded.circuit, loaded.top, parseView()) : loaded.top
  const l = JSON.parse(readFileSync(layoutFile))
  const svg = existsSync(svgFile) ? readFileSync(svgFile, 'utf8') : null
  const r = hardGate(top, l, svg)
  rows.push({ example: ex, source, layout: layoutFile.split(String.fromCharCode(92)).join('/'), svg_checked: !!svg, legal: r.legal && !!svg, counts: r.counts, violations: r.violations })
}
// Hand, selected automatic, and the saved top-3 automatic candidates.
for (const f of readdirSync('samples/placement').filter((f) => /-(hand|auto|auto-top\d)\.layout\.json$/.test(f))) {
  const [, ex, mode] = f.match(/^(.*?)-(hand|auto|auto-top\d)\.layout\.json$/)
  check(ex, 'own ' + mode, join('samples/placement', f), join('samples/placement', f.replace('.layout.json', '.svg')))
}
for (const ex of readdirSync('samples/poc').filter((d) => !d.includes('.'))) {
  const walk = (dir, tag) => {
    for (const f of readdirSync(dir)) {
      if (!f.includes('.')) walk(join(dir, f), f + '/')
      else if (f.endsWith('.layout.json') && !/-own-/.test(f)) check(ex, 'poc ' + tag + f.replace(ex + '-', '').replace('.layout.json', ''), join(dir, f), join(dir, f.replace('.layout.json', '.svg')))
    }
  }
  walk(join('samples/poc', ex), '')
}
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'report.json'), JSON.stringify(rows, null, 1))
const ids = ['HG-001', 'HG-002', 'HG-003', 'HG-004', 'HG-005', 'HG-006', 'HG-007', 'HG-008']
const lines = ['| example | source | legal | ' + ids.join(' | ') + ' |', '|' + Array(ids.length + 3).fill('---').join('|') + '|']
for (const r of rows) lines.push('| ' + [r.example, r.source, r.legal ? 'LEGAL' : 'ILLEGAL', ...ids.map((id) => r.counts[id] ?? 0)].join(' | ') + ' |')
writeFileSync(join(out, 'table.md'), lines.join('\n') + '\n')
console.log(lines.join('\n'))
