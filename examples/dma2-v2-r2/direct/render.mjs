import { readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
for (const n of ['top', 'chan-data', 'chan-flow', 'rob']) {
  try {
    const svg = readFileSync(new URL(`./${n}.svg`, import.meta.url), 'utf8')
    writeFileSync(new URL(`./${n}.png`, import.meta.url), new Resvg(svg, { fitTo: { mode: 'original' }, font: { loadSystemFonts: true } }).render().asPng())
  } catch (e) { if (e.code !== 'ENOENT') throw e }
}

