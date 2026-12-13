// Sheet 3 of the Bank2 view: the 12 status inputs of Admission, grouped by the stall reason they serve.
// Representation: sources are small tabs (same instance repeated where it feeds two groups), each status net
// is one straight wire from its source pin to the Admission pin of the same row; rows are grouped
// (credits / set hazards / refill starvation). go and stall are drawn here too (to the right).
import { Scene, save, loadIR, C } from './lib.mjs'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const ir = loadIR(dir + '../circuit.json', 'Bank2')
const net = {}; for (const n of ir.nets) net[n.id] = n
const S = new Scene(1280, 800)
const GREY = '#666666'
const PIT = 34, X0 = 40, TW = 150, ADX = 600, ADW = 380
// one tab per source; rows: [tab, tab label, source port, admission port, net id, reason tag]
// reason tags: C = resource credit (free entries must exceed infl), H = set hazard, R = refill starvation
const TABS = [
  ['array', 'Arrays', [['lqf', 'lqf', 'bk_lqf', 'C'], ['pq', 'npend', 'bk_pq', 'H']]],
  ['miss', 'MSHR file', [['nfree', 'mfree', 'bk_mfree', 'C'], ['full', 'mfull', 'bk_mfull', 'C'], ['wfull', 'wcf', 'bk_wcf', 'H']]],
  ['wbuf', 'WB buffer', [['nfree', 'wfree', 'bk_wfree', 'C'], ['full', 'wfull', 'bk_wfull', 'C']]],
  ['rsq', 'Response Q', [['full', 'rfull', 'bk_rsqf', 'C']]],
  ['ifs', 'In-flight sets', [['cnt', 'infl', 'bk_infl', 'C']]],
  ['sscmp', 'Same-set', [['sset', 'sset', 'bk_sset', 'H']]],
  ['rcmp', 'Refill vs S0', [['rcf', 'rcf', 'bk_rcf', 'H']]],
  ['rage', 'Refill age', [['rstv', 'rstv', 'bk_rstv', 'R']]],
]
const inst = Object.fromEntries(ir.instances.map(i => [i.id, i]))
const pd = (id, p) => inst[id].ports.find(q => q.id === p).direction
const SYM = { fifo: 'fifo', memory: 'ram' }
let y = 120, firstY = null, lastY = null
const rows = [], late = []
for (const [id, label, rs] of TABS) {
  const th = rs.length * PIT - 8 + 12, ty = y - 18
  S.inst('tab_' + id, inst[id].type, SYM[inst[id].type] || 'box', X0, ty, TW, Math.max(th, 44), [], { fill: inst[id].type === 'module' ? C.bank : C.fill, did: id })
  S.text(X0 + (SYM[inst[id].type] === 'ram' ? 26 : 8), ty + Math.max(th, 44) / 2 + 5, label, { size: 13, weight: 'bold', anchor: 'start', fill: '#111' })
  rs.forEach(([sp, ap, nid, tag], k) => {
    const yy = y + k * PIT
    S.port(id + '.' + sp, X0 + TW, yy, 'R', pd(id, sp), sp, { ctl: true, size: 12 })
    S.port('adm.' + ap, ADX, yy, 'L', 'in', false, { ctl: true })
    late.push(() => S.text(ADX + 8, yy + 4, ap, { size: 12, anchor: 'start', fill: '#333' }))
    late.push(() => S.text(ADX + 60, yy + 4, tag, { size: 12, weight: 'bold', anchor: 'start', fill: { C: '#1f5fa8', H: '#8e44ad', R: '#c0392b' }[tag] }))
    firstY ??= yy; lastY = yy
    rows.push([[id, label, sp, ap, nid], yy, net[nid]])
  })
  y += Math.max(rs.length * PIT, 44) + 14
}
const boxTop = firstY - 34, boxBot = lastY + 30
S.inst('adm', 'control', 'box', ADX, boxTop, ADW, boxBot - boxTop, [], { }); late.forEach(f => f())
const cx = ADX + ADW / 2 + 30, my = (boxTop + boxBot) / 2
S.text(cx, my - 40, 'Admission', { size: 16, weight: 'bold', anchor: 'middle' }); S.text(cx, my - 20, 'stall at S0 only', { size: 13, anchor: 'middle', fill: '#444' })
S.text(ADX + 110, my + 20, 'C  resource credit: free entries', { size: 12, anchor: 'start', fill: '#1f5fa8' }); S.text(ADX + 110, my + 38, '    must exceed requests in S1..S3 (infl)', { size: 12, anchor: 'start', fill: '#1f5fa8' })
S.text(ADX + 110, my + 62, 'H  set hazard: same set in flight, both', { size: 12, anchor: 'start', fill: '#8e44ad' }); S.text(ADX + 110, my + 80, '    ways pending, waiters full, refill write', { size: 12, anchor: 'start', fill: '#8e44ad' })
S.text(ADX + 110, my + 104, 'R  refill starvation bound', { size: 12, anchor: 'start', fill: '#c0392b' })
for (const [r, yy, n] of rows) S.wire(r[4], n.payload_width_bits, r[0] + '.' + r[2], [{ to: 'adm.' + r[3] }], { col: GREY, labelAt: [X0 + TW + 16, yy - 5, 'start'] })
// outputs go and stall are drawn on bank.svg (sheet 1)
S.under.push('<g class="omitted" data-items="bk_go,bk_stall" data-reason="drawn on bank.svg (sheet 1 of the bank view)"/>')
S.text(ADX + ADW - 12, firstY - 12, 'go, stall: see bank.svg', { size: 12, anchor: 'end', fill: '#444' })
S.text(640, 36, 'Bank2 sheet 2/2: Admission status inputs, grouped by stall reason', { size: 22, weight: 'bold' })
const note = (yy, t) => S.text(40, yy, t, { size: 13, anchor: 'start', fill: '#333' })
note(y + 12, 'Sheet 2 of 2 of the bank view (bank.svg is sheet 1). Each status net is one straight wire from its source; the tag C, H or R at each Admission pin gives the stall reason.')
note(y + 34, 'Admission admits a request (go) only when every credit and every set-hazard input allows it; any refusal raises stall, which holds Request FF and raises full towards the dispatch (bank.svg).')
note(y + 56, 'Widths in bits are on the wires; all inputs are 1-bit flags except npend 2, infl 3, wfree 3, mfree 4. Not modelled: ECC, coherence, memory-side READY.')
save(S, dir, 'admission')
