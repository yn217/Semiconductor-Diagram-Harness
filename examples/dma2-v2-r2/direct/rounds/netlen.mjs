// per-net wire length (px) of a sheet: node rounds/netlen.mjs a.svg b.svg net1,net2
import { readFileSync } from 'node:fs'
import { parseSheet } from '../../../../scripts/measure-direct-svg.mjs'
const L = f => { const S = parseSheet(readFileSync(f, 'utf8')); const o = {}; for (const n of S.nets) { let t = 0; for (const w of n.wires) for (let i = 0; i + 1 < w.length; i++) t += Math.abs(w[i + 1][0] - w[i][0]) + Math.abs(w[i + 1][1] - w[i][1]); o[n.id] = Math.round(t) } return o }
const [a, b, ks] = process.argv.slice(2); const A = L(a), B = L(b)
for (const k of ks.split(',')) console.log(k.padEnd(7), A[k], '->', B[k])
