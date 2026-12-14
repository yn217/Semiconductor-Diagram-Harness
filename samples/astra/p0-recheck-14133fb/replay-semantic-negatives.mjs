// Re-evaluate P0 SVG semantic negatives against a separate harness checkout.
// Usage: node samples/astra/p0-recheck-14133fb/replay-semantic-negatives.mjs ENGINE_ROOT RUN_ROOT OUT_DIR
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'

const [engineRoot, runRoot, outDir] = process.argv.slice(2).map((p) => path.resolve(p))
if (!engineRoot || !runRoot || !outDir) throw Error('expected ENGINE_ROOT RUN_ROOT OUT_DIR')
const load = (p) => import(pathToFileURL(path.join(engineRoot, 'harness', p)))
const [{ inspect }, { planView, parseView }, { hardGate }] = await Promise.all([
  load('model.js'),
  load('view.js'),
  load('hardgate.js'),
])
fs.mkdirSync(path.join(outDir, 'negative'), { recursive: true })
const sha = (s) => createHash('sha256').update(s).digest('hex')
const specs = [
  ['detail', 'hidden', (s) => s.replace('id="net-sum"', 'id="net-sum" opacity="0"')],
  ['gates', 'select', (s) => s.replace(/<g id="node-choose"[^]*?<\/g>/, (g) => g.replace(/>([01])<\/text>/g, (_, n) => '>' + (1 - Number(n)) + '</text>'))],
  ['h1', 'width', (s) => s.replace(/<g id="net-bank0_outrefill"[^]*?<\/g>/, (g) => g.replace('refill 576</text>', 'refill 512</text>'))],
]
const results = []
for (const [name, mutation, mutate] of specs) {
  const dir = path.join(runRoot, name)
  const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8')
  const circuit = JSON.parse(read('circuit.json'))
  const layout = JSON.parse(read('layout.json'))
  const manifest = JSON.parse(read('manifest.json'))
  const placement = JSON.parse(read('placement.json'))
  const source = inspect(circuit, placement)
  const top = planView(circuit, source, parseView(manifest.view ?? null))
  const positiveSvg = read('diagram.svg')
  const negativeSvg = mutate(positiveSvg)
  if (positiveSvg === negativeSvg) throw Error('mutation did not apply: ' + name + '/' + mutation)
  const negativePath = path.join(outDir, 'negative', mutation + '.svg')
  fs.writeFileSync(negativePath, negativeSvg)
  fs.writeFileSync(
    negativePath.replace(/\.svg$/, '.png'),
    new Resvg(negativeSvg, { font: { defaultFontFamily: 'Arial' } }).render().asPng(),
  )
  const positive = hardGate(top, layout, positiveSvg)
  const negative = hardGate(top, layout, negativeSvg)
  results.push({
    fixture: name,
    mutation,
    positive: { legal: positive.legal, counts: positive.counts },
    negative: { legal: negative.legal, counts: negative.counts, violations: negative.violations.slice(0, 8) },
    positive_svg_sha256: sha(positiveSvg),
    negative_svg_sha256: sha(negativeSvg),
    argv: ['scripts/hardgate-check.js', name, '<matching Circuit/View IR>', '<layout.json>', negativePath],
  })
  console.log(name, mutation, 'positive=' + positive.legal, 'negative=' + negative.legal, JSON.stringify(negative.counts))
}
fs.writeFileSync(path.join(outDir, 'observed.json'), JSON.stringify({ engineRoot, runRoot, results }, null, 2) + '\n')
