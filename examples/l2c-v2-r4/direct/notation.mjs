// Shared notation (one set of drawing conventions for every sheet of a diagram set). Additive module: lib.mjs is unchanged in behaviour.
// A sheet adopts it by (1) styling every wire with netStyle(), (2) drawing groups with groupFrame(), (3) placing the title with title(),
// (4) drawing the legend with legend(), (5) marking the root svg with data-notation="v1" (done by markNotation()).
// scripts/check-direct-bundles.mjs (checkNotation) then verifies that sheets agree on the style of each net and that the legend matches the drawing.
//
// ROLE (line weight and dash)            payload: thick solid line (data bus); valid: thin solid (1 = data present, travelling with its payload);
//                                         empty: thin DOTTED (1 = NO data, travelling with its payload; opposite polarity of valid, never explained as valid);
//                                         back: thin dashed (handshake against the flow: ready, grant, full, busy, pop). Payload is never dashed.
// ARROWHEAD                               at the receiving end of every stroke; size follows the role (payload largest).
// COLOUR (interface)                      rq request, rsp response, rd read command, wb write-back, fl fill, ak ack, fe requester/response front end + internal control.
// GROUP FRAME                             tinted area without outline (never a dashed or solid line, so it cannot be read as a signal).
// BUNDLE (overview)                       hollow thick stroke with a slash and the count "4": four dedicated nets side by side, one strand [k] leaves per row.
import { C } from './lib.mjs'

export const IFACE = {
  rq: { col: '#1f5fa8', dk: '#123f78', name: 'request' },
  rsp: { col: '#2a8a4a', dk: '#17592e', name: 'response' },
  rd: { col: '#8e44ad', dk: '#5b2a73', name: 'read command' },
  wb: { col: '#c0392b', dk: '#8a2218', name: 'write-back' },
  fl: { col: '#0e8a8a', dk: '#09605f', name: 'fill' },
  ak: { col: '#d17b00', dk: '#7d4a00', name: 'ack' },
  fe: { col: '#4a5260', dk: '#2b2f36', name: 'front end, internal' },
}
export const ROLE = {
  payload: { sw: 3.4, swNarrow: 2.2, asz: 13, dash: '', label: 'payload' },
  valid: { sw: 1.5, swNarrow: 1.5, asz: 10, dash: '', label: 'valid' },
  empty: { sw: 1.5, swNarrow: 1.5, asz: 10, dash: '2 3', label: 'empty' },
  back: { sw: 1.5, swNarrow: 1.5, asz: 10, dash: '7 4', label: 'back' },
}
// circuit-specific mapping net id -> [interface, role] (L2C2). Everything else in the notation is circuit independent.
const RULES = [
  [/^t_b\dreq$/, 'rq', 'payload'], [/^t_b\dfull$/, 'rq', 'back'],
  [/^t_b\drsp$/, 'rsp', 'payload'], [/^t_b\drse$/, 'rsp', 'empty'], [/^t_b\drsg$/, 'rsp', 'back'],
  [/^t_b\dmrq$/, 'rd', 'payload'], [/^t_b\dmre$/, 'rd', 'empty'], [/^t_b\drdg$/, 'rd', 'back'],
  [/^t_b\dmwb$/, 'wb', 'payload'], [/^t_b\dmwv$/, 'wb', 'valid'], [/^t_b\dwbg$/, 'wb', 'back'],
  [/^t_b\dfill$/, 'fl', 'payload'], [/^t_b\dfv$/, 'fl', 'valid'], [/^t_b\dfqf$/, 'fl', 'back'],
  [/^t_b\dack$/, 'ak', 'payload'],
  [/^t_memrd$/, 'rd', 'payload'], [/^t_memrdv$/, 'rd', 'valid'],
  [/^t_memwr$/, 'wb', 'payload'], [/^t_memwrv$/, 'wb', 'valid'],
  [/^t_memfill$/, 'fl', 'payload'], [/^t_memfillv$/, 'fl', 'valid'], [/^t_memfillrdy$/, 'fl', 'back'],
  [/^t_memack$/, 'ak', 'payload'],
  // Bank2 internal nets (bank.svg, admission.svg): interface = the path the signal belongs to
  [/^bk_(req|query|ways|store|lruupd|rsv)$/, 'rq', 'payload'], [/^bk_(sv|tchv|pq)$/, 'rq', 'valid'], [/^bk_lqf$/, 'rq', 'back'],
  [/^bk_(hit|ret|rsp|refrsp)$/, 'rsp', 'payload'], [/^bk_(hv|rvld)$/, 'rsp', 'valid'], [/^bk_rspe$/, 'rsp', 'empty'], [/^bk_(rsgnt|rsqf)$/, 'rsp', 'back'],
  [/^bk_(miss|maddr|read)$/, 'rd', 'payload'], [/^bk_(mv|sec|wbhit|fidx|mfree)$/, 'rd', 'valid'], [/^bk_rqe$/, 'rd', 'empty'], [/^bk_(rdgnt|mfull|wcf)$/, 'rd', 'back'],
  [/^bk_(victim|wb)$/, 'wb', 'payload'], [/^bk_(vvalid|ov|wfree)$/, 'wb', 'valid'], [/^bk_(wbgnt|wfull)$/, 'wb', 'back'],
  [/^bk_ack$/, 'ak', 'payload'],
  [/^bk_(fill|refwr|commit|pending)$/, 'fl', 'payload'], [/^bk_(fillv|cv|rfire|rbeat|wreq|rreq|slot|rcnt|done|rcf|rstv)$/, 'fl', 'valid'], [/^bk_(wg|rg|fqfull|blk)$/, 'fl', 'back'],
  [/^bk_ents$/, 'fe', 'payload'], [/^bk_(fin|sset|infl|go)$/, 'fe', 'valid'], [/^bk_stall$/, 'fe', 'back'],
  [/^t_(is|rp|mr|mw)[nep]$/, 'fe', 'valid'],
  [/^t_req\d$/, 'fe', 'payload'], [/^t_reqv\d$/, 'fe', 'valid'], [/^t_full\d$/, 'fe', 'back'], [/^t_rdy\d$/, 'fe', 'back'],
  [/^t_q\d$/, 'fe', 'payload'], [/^t_qe\d$/, 'fe', 'empty'], [/^t_pop\d$/, 'fe', 'back'], [/^t_sel\d$/, 'fe', 'valid'],
  [/^t_o\d$/, 'fe', 'payload'], [/^t_push\d$/, 'fe', 'valid'], [/^t_rsf\d$/, 'fe', 'back'], [/^t_rrdy\d$/, 'fe', 'back'],
  [/^t_rsp\d$/, 'fe', 'payload'], [/^t_rse\d$/, 'fe', 'empty'], [/^t_rspv\d$/, 'fe', 'valid'],
]
export function classify(id) { for (const [re, i, r] of RULES) if (re.test(id)) return { iface: i, role: r }; throw new Error('notation: no class for net ' + id) }
// style of one drawn net: options for Scene.wire
export function netStyle(id, width) {
  const { iface, role } = classify(id), R = ROLE[role], I = IFACE[iface]
  const wide = width > 16
  return { iface, role, col: I.col, sw: role === 'payload' ? (wide ? R.sw : R.swNarrow) : R.sw, asz: R.asz, dash: !!R.dash, dashArr: R.dash || undefined, nrole: role, niface: iface }
}
export const wireOpts = (id, width, extra = {}) => { const s = netStyle(id, width); return { col: s.col, sw: s.sw, asz: s.asz, dash: s.dash, dashArr: s.dashArr, nrole: s.nrole, niface: s.niface, ctl: role1(s), ...extra } }
const role1 = s => s.role !== 'payload'   // Scene.wire 'ctl' only selects the default marker family
export const stroke = (id, width) => { const s = netStyle(id, width); return { col: s.col, sw: s.sw, as: s.asz, dash: s.dash ? s.dashArr : '', role: s.role, iface: s.iface } }

export function markNotation(S) { S.rootAttr = `data-notation="v1"` }

// group frame: tinted area, no outline (cannot be mistaken for a signal)
export function groupFrame(S, label, x, y, w, h, members, right = false) {
  S.under.push(`<g data-group="${label}" data-members="${members.join(',')}"><rect class="group-frame" x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#eef1f6" stroke="none"/><text x="${right ? x + w - 10 : x + 10}" y="${y + h - 8}" text-anchor="${right ? 'end' : 'start'}" font-size="14" fill="#5d6878" font-weight="bold">${S.esc(label)}</text></g>`)
}
// title block: always centred on the sheet, same sizes on every sheet
export function title(S, text, sub) {
  S.text(S.W / 2, 30, text, { size: 22, weight: 'bold' })
  if (sub) S.text(S.W / 2, 52, sub, { size: 13, fill: '#333' })
}
// legend block. roles: subset of payload/valid/back; ifaces: ids drawn on this sheet; symbols: any of inv fifo rr arb demux; bundle: show the bundle stroke
// returns the height used. Every item is a <g data-legend-...> wrapping one <line> (checked against the drawing by checkNotation).
export function legend(S, x, y, w, o) {
  const roles = o.roles || ['payload', 'valid', 'back'], ifaces = o.ifaces || [], syms = o.symbols || []
  let cy = y + 36
  const parts = []
  parts.push(`<rect class="legend-frame" x="${x}" y="${y}" width="${w}" height="__H__" rx="8" fill="#fff" stroke="#c4ccd8" stroke-width="1"/>`)
  S.text(x + 12, y + 18, (o.title || 'Legend'), { size: 14, weight: 'bold', anchor: 'start', fill: '#111' })
  const sample = (px, py, st, col) => `<line x1="${px}" y1="${py}" x2="${px + 54}" y2="${py}" stroke="${col}" stroke-width="${st.sw}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}/>`
  const arrowAt = (px, py, size, col) => `<polygon points="${px},${py} ${px - size},${py - size * 0.45} ${px - size},${py + size * 0.45}" fill="${col}"/>`
  const txt = {   // o.roleText overrides single entries (bank sheet: the thin solid role is a flag, not only a data valid)
    payload: 'payload: thick solid line (data bus, never dashed)', valid: 'valid: thin solid line, 1 = data present (travels with its payload)', empty: 'empty: thin dotted line, 1 = NO data (travels with its payload; not a valid)', back: 'back: thin dashed (against the flow): full/busy/stall 1 = stop; rdy/grant 1 = go',
  }
  if (o.roleText) Object.assign(txt, o.roleText)
  if (o.short) Object.assign(txt, { payload: 'payload: thick solid (data bus)', valid: 'valid: thin solid, 1 = data present', empty: 'empty: thin dotted, 1 = NO data', back: 'back: thin dashed (against the flow)' })   // narrow legends (overview)
  for (const r of roles) {
    const st = { sw: ROLE[r].sw, dash: ROLE[r].dash }, asz = ROLE[r].asz
    parts.push(`<g data-legend-role="${r}">${sample(x + 14, cy, st, '#333')}</g>${arrowAt(x + 68, cy, asz, '#333')}`)
    S.text(x + 82, cy + 4, txt[r], { size: 13, anchor: 'start', fill: '#222' }); cy += 18
  }
  if (o.bundle) {
    parts.push(`<g data-legend-role="bundle"><line x1="${x + 14}" y1="${cy}" x2="${x + 68}" y2="${cy}" stroke="#333" stroke-width="7"/></g><line x1="${x + 14}" y1="${cy}" x2="${x + 68}" y2="${cy}" stroke="#fff" stroke-width="3"/><line x1="${x + 38}" y1="${cy + 7}" x2="${x + 44}" y2="${cy - 7}" stroke="#333" stroke-width="1.6"/>`)
    S.text(x + 82, cy + 4, o.short ? 'bundle: 4 nets, strand [k] = bank k' : 'hollow stroke + slash: bundle of 4 dedicated nets; strand [k] = bank k', { size: 13, anchor: 'start', fill: '#222' }); cy += 24
  }
  S.text(x + 12, cy + 4, o.short ? 'Arrowhead = flow. Colour = interface:' : o.compact ? 'Arrowhead = flow. Colour:' : 'Arrowhead = direction of flow. Colour = interface:', { size: 13, anchor: 'start', fill: '#222' }); if (!o.compact) cy += 22
  let ix = o.compact ? x + 190 : x + 14
  for (const i of ifaces) {
    const I = IFACE[i]
    if (ix + 44 + (o.names?.[i] || I.name).length * 7.4 > x + w - 6) { ix = x + 14; cy += 20 }   // wrap before an item that would leave the frame
    parts.push(`<g data-legend-iface="${i}" data-col="${I.col}"><line x1="${ix}" y1="${cy}" x2="${ix + 26}" y2="${cy}" stroke="${I.col}" stroke-width="3.4"/></g>`)
    const nm = o.names?.[i] || I.name
    S.text(ix + 32, cy + 4, nm, { size: 13, anchor: 'start', fill: I.dk }); ix += 44 + nm.length * 7.4
  }
  cy += 20
  if (syms.length) {
    const cap = o.short ? { inv: 'NOT', fifo: 'FIFO', rr: 'RR pointer register', arb: 'arbiter', demux: 'demux' } : { inv: 'NOT', fifo: 'FIFO', rr: 'RR pointer register', arb: 'arbiter (rectangle)', demux: 'demux (slim)' }
    let sx = x + 14
    for (const s of syms) {
      if (s === 'inv') parts.push(`<polygon points="${sx},${cy - 9} ${sx},${cy + 9} ${sx + 18},${cy}" fill="#f6f8fb" stroke="#2b2f36" stroke-width="1.8"/><circle cx="${sx + 22.5}" cy="${cy}" r="4.5" fill="#fff" stroke="#2b2f36" stroke-width="1.8"/>`)
      else if (s === 'fifo') parts.push(`<rect x="${sx}" y="${cy - 9}" width="30" height="18" rx="3" fill="#f6f8fb" stroke="#2b2f36" stroke-width="1.8"/><rect x="${sx + 4}" y="${cy + 1}" width="5" height="5" fill="#dbe6f5" stroke="#2b2f36"/><rect x="${sx + 11}" y="${cy + 1}" width="5" height="5" fill="#dbe6f5" stroke="#2b2f36"/><rect x="${sx + 18}" y="${cy + 1}" width="5" height="5" fill="#dbe6f5" stroke="#2b2f36"/>`)
      else if (s === 'rr') parts.push(`<rect x="${sx}" y="${cy - 9}" width="26" height="18" fill="#f6f8fb" stroke="#2b2f36" stroke-width="1.8"/><path d="M${sx} ${cy + 3} l6 4 l-6 4" fill="none" stroke="#2b2f36" stroke-width="1.4"/>`)
      else if (s === 'arb') parts.push(`<rect x="${sx}" y="${cy - 9}" width="30" height="18" rx="3" fill="#f6f8fb" stroke="#2b2f36" stroke-width="1.8"/>`)
      else if (s === 'demux' && o.demuxBox) parts.push(`<rect x="${sx}" y="${cy - 9}" width="30" height="18" rx="3" fill="#f6f8fb" stroke="#2b2f36" stroke-width="1.8"/>`)
      else if (s === 'demux') parts.push(`<path d="M${sx} ${cy - 7} L${sx + 5} ${cy - 11} L${sx + 13} ${cy - 11} L${sx + 18} ${cy - 7} L${sx + 18} ${cy + 7} L${sx + 13} ${cy + 11} L${sx + 5} ${cy + 11} L${sx} ${cy + 7} Z" fill="#f6f8fb" stroke="#2b2f36" stroke-width="1.8"/>`)
      const cw = cap[s].length * 6.8 + 8
      S.text(sx + (s === 'inv' ? 32 : 36), cy + 4, cap[s], { size: 13, anchor: 'start', fill: '#222' }); sx += 36 + cw + 14
    }
    cy += 24
  }
  const h = cy - y - 4
  S.under.push(`<g class="legend">${parts.join('').replace('__H__', h)}</g>`)
  return h
}
// effective text size on A4 landscape (297 x 210 mm = 842 x 595 pt), whole sheet fitted
export const effectivePt = (px, W, H) => +(px * Math.min(842 / W, 595 / H)).toFixed(1)
