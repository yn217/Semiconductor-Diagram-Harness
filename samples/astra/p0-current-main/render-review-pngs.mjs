import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const root = path.dirname(fileURLToPath(import.meta.url));
const run = path.join(root, 'run');
for (const id of ['detail', 'gates']) {
  const svgPath = path.join(run, id, 'diagram.svg');
  const svg = fs.readFileSync(svgPath, 'utf8');
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1168 } }).render().asPng();
  fs.writeFileSync(path.join(run, id, 'visual-review-4x.png'), png);
}
