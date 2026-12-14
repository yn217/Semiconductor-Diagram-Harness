// Replay the existing P0 semantic-negative fixtures against fresh CLI runs.
// The hard-gate CLI remains the sole authority for LEGAL/ILLEGAL.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative } from 'node:path'
import { Resvg } from '@resvg/resvg-js'

const [src] = process.argv.slice(2)
if (!src) throw Error('node samples/astra/replay-p0-current.mjs RUN_ROOT')
const target = join(src, 'negative')
mkdirSync(target, { recursive: true })
const hash = (b) => createHash('sha256').update(b).digest('hex')
const logs = []
function run(example, layout, svg, tag) {
  const args = [
    'scripts/hardgate-check.js',
    example,
    layout,
    svg,
    '12',
  ]
  const r = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (r.error || r.stderr || ![0, 1].includes(r.status))
    throw Error(r.error || r.stderr || String(r.status))
  logs.push({
    tag,
    args: [
      'node',
      'scripts/hardgate-check.js',
      example,
      relative(process.cwd(), layout),
      relative(process.cwd(), svg),
      '12',
    ],
    exit: r.status,
    layout_sha256: hash(readFileSync(layout)),
    svg_sha256: hash(readFileSync(svg)),
    stdout: r.stdout.trim(),
  })
}

for (const name of ['detail', 'gates', 'h1']) {
  const runDir = join(src, name)
  const layout = join(runDir, 'layout.json')
  const svg = join(runDir, 'diagram.svg')
  run(name, layout, svg, name)
  const original = readFileSync(svg, 'utf8')
  function negative(id, before, after) {
    const altered = original.replace(before, after)
    if (original === altered) throw Error('review fixture drift: ' + id)
    const f = join(target, id + '.svg')
    writeFileSync(f, altered)
    writeFileSync(
      join(target, id + '.png'),
      new Resvg(altered, { font: { defaultFontFamily: 'Arial' } })
        .render()
        .asPng(),
    )
    run(name, layout, f, id)
  }
  if (name === 'detail') {
    negative('hidden', 'id="net-sum"', 'id="net-sum" opacity="0"')
    negative('shift', 'id="net-sum"', 'id="net-sum" transform="translate(0 24)"')
  }
  if (name === 'gates')
    negative('select', /<g id="node-choose"[^]*?<\/g>/, (g) =>
      g.replace(/>([01])<\/text>/g, (_, n) => '>' + (1 - Number(n)) + '</text>'),
    )
  if (name === 'h1')
    negative('width', /<g id="net-bank0_outrefill"[^]*?<\/g>/, (g) =>
      g.replace('refill 576</text>', 'refill 512</text>'),
    )
}
writeFileSync(join(target, 'observed.json'), JSON.stringify(logs, null, 2) + '\n')
for (const row of logs)
  console.log(row.tag, row.exit, row.stdout.split('\n')[0])
