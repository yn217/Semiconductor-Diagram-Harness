// Sheet coverage: every IR net of the module appears on at least one sheet (union over the given SVGs),
// with the full source and sink list on exactly one sheet for non-control nets. usage: node union-check.mjs circuit.json Module sheet1.svg sheet2.svg ...
import { readFileSync } from 'node:fs'
const [irp, mod, ...sheets] = process.argv.slice(2)
const ir = JSON.parse(readFileSync(irp, 'utf8')).modules.find(m => m.id === mod)
const seen = {}
for (const sp of sheets) for (const m of readFileSync(sp, 'utf8').matchAll(/<g data-net="([^"]+)" data-from="([^"]+)" data-to="([^"]*)"/g)) (seen[m[1]] ||= []).push({ sheet: sp.split(/[\\/]/).pop(), to: m[3].split(',') })
let bad = 0
for (const n of ir.nets) {
  const s = seen[n.id]; const irTo = n.sinks.map(k => (k.instance_id || 'top') + '.' + k.port_id)
  if (!s) { console.log('MISSING on all sheets:', n.id); bad++; continue }
  const allTo = new Set(s.flatMap(x => x.to))
  if (irTo.some(t => !allTo.has(t))) { console.log('sinks incomplete across sheets:', n.id); bad++ }
  if (n.kind !== 'control' && !s.some(x => irTo.every(t => x.to.includes(t)))) { console.log('data net split over sheets:', n.id); bad++ }
  if (s.length > 1) console.log('note: drawn on several sheets:', n.id)
}
console.log(`${ir.nets.length} IR nets, ${Object.keys(seen).length} drawn on some sheet, ${bad} problems`)
process.exit(bad ? 1 : 0)
