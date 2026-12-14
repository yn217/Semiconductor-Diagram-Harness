// drawing-spec: normalisation (rep expansion) and patch semantics. No geometry is invented here.
export const PARTS = ['groups', 'blocks', 'pins', 'pinlists', 'wires', 'ribbons', 'bundles', 'xbuses', 'stubs', 'labels', 'notes', 'omitted']
export const SHEET_KEYS = ['id', 'size', 'title', 'title_at', 'sheetref', 'sheetref_at', 'legend', ...PARTS]
// Part id: blocks/groups/bundles/xbuses/labels/notes/omitted: "id"; pins: "id" (inst.port); wires: "net"; stubs: "pin".
export const partId = (part, it) => (part === 'wires' ? it.net ?? it.id : part === 'stubs' ? it.pin ?? it.id : it.id)
const POINT_KEYS = new Set(['at', 'label_at', 'header_at', 'join', 'pos', 'pt', 'title_at', 'text_at', 'sheetref_at'])
const LIST_KEYS = new Set(['via', 'trunk', 'pts'])
const sp1 = (p, dx, dy) => (Array.isArray(p) && typeof p[0] === 'number' ? [p[0] + dx, p[1] + dy, ...p.slice(2)] : p)
const subst = (s, k) => s.replace(/\{k([+-]\d+)?\}/g, (_, d) => String(k + (d ? Number(d) : 0)))
function deep(v, k, dx, dy, key) {
  if (typeof v === 'string') return subst(v, k)
  if (Array.isArray(v)) {
    if (key === 'rect') return sp1(v, dx, dy)
    if (POINT_KEYS.has(key)) return sp1(v, dx, dy)
    if (LIST_KEYS.has(key)) return v.map((p) => sp1(p, dx, dy))
    return v.map((e) => deep(e, k, dx, dy))
  }
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).filter(([n]) => n !== 'rep').map(([n, e]) => [subst(n, k), key === 'routes' ? e.map((p) => sp1(p, dx, dy)) : deep(e, k, dx, dy, n)]))
  }
  return v
}
// {rep:{n, dx, dy, from}} -> n copies; {k}, {k+1}, {k-1} in strings, doff shifts a pin offset, dx/dy shift rect/at/via/label_at/... of each copy.
export function expandRep(items) {
  const out = []
  for (const it of items ?? []) {
    if (!it.rep) { out.push(it); continue }
    const { n = 1, dx = 0, dy = 0, from = 0, doff = 0 } = it.rep
    for (let i = 0; i < n; i++) { const c = deep(it, from + i, dx * i, dy * i); if (doff && typeof c.offset === 'number') c.offset += doff * i; out.push(c) }
  }
  return out
}
export function expandSpec(spec) {
  const sheets = (spec.sheets ?? []).map((sh) => { const o = { ...sh }; for (const p of PARTS) if (sh[p]) o[p] = expandRep(sh[p]); return o })
  return { ...spec, sheets }
}

// ---- patch semantics (draw_patch). All parts are addressed by id; replies stay small.
// patch = { meta?:{module,title,styles}, sheet?:"id" (default: the only/last sheet), sheet_def?:{id,size,title,...},
//           set?:{ blocks:[...], pins:[...], wires:[...], ...}  (upsert by id; whole item replaced),
//           merge?:{ blocks:[{id,...fields}] }                  (shallow field merge into the existing item),
//           remove?:{ wires:["net",...], blocks:["id"], ... }, remove_sheet?: "id" }
export function newSpec(circuitModule, candidateId) { return { schema: 'drawing-spec/0.1', module: circuitModule, candidate_id: candidateId, styles: {}, sheets: [] } }
export function applyPatch(spec, patch) {
  const sp = JSON.parse(JSON.stringify(spec))
  const log = { set: 0, merged: 0, removed: 0, notFound: [] }
  if (patch.meta) { for (const [k, v] of Object.entries(patch.meta)) { if (k === 'styles') sp.styles = { ...sp.styles, ...v }; else if (['module', 'title'].includes(k)) sp[k] = v } }
  if (patch.remove_sheet) { const n = sp.sheets.length; sp.sheets = sp.sheets.filter((s) => s.id !== patch.remove_sheet); if (sp.sheets.length === n) log.notFound.push('sheet:' + patch.remove_sheet) }
  if (patch.sheet_def) {
    const d = patch.sheet_def, i = sp.sheets.findIndex((s) => s.id === d.id)
    if (i < 0) sp.sheets.push(d); else sp.sheets[i] = { ...sp.sheets[i], ...d }
  }
  const target = () => (patch.sheet ? sp.sheets.find((s) => s.id === patch.sheet) : sp.sheets.length === 1 ? sp.sheets[0] : sp.sheets.at(-1))
  const sh = target()
  const need = patch.set || patch.merge || patch.remove
  if (need && !sh) throw new Error(patch.sheet ? 'unknown sheet "' + patch.sheet + '" (sheets: ' + sp.sheets.map((s) => s.id).join(', ') + ')' : 'no sheet yet: add one with sheet_def {id,size}')
  for (const [part, items] of Object.entries(patch.set ?? {})) {
    if (!PARTS.includes(part)) throw new Error('unknown part "' + part + '" (accepted: ' + PARTS.join(', ') + ')')
    if (!Array.isArray(items)) throw new Error('set.' + part + ' must be an array')
    sh[part] ??= []
    for (const it of items) {
      const id = partId(part, it)
      if (id === undefined) throw new Error('set.' + part + ': item without ' + (part === 'wires' ? 'net' : part === 'stubs' ? 'pin' : 'id'))
      const j = sh[part].findIndex((e) => partId(part, e) === id)
      if (j < 0) sh[part].push(it); else sh[part][j] = it
      log.set++
    }
  }
  for (const [part, items] of Object.entries(patch.merge ?? {})) {
    for (const it of items) {
      const id = partId(part, it), e = (sh[part] ?? []).find((x) => partId(part, x) === id)
      if (!e) { log.notFound.push(part + ':' + id); continue }
      Object.assign(e, it); log.merged++
    }
  }
  for (const [part, ids] of Object.entries(patch.remove ?? {})) {
    const before = (sh[part] ?? []).length
    const gone = new Set(ids)
    sh[part] = (sh[part] ?? []).filter((e) => !gone.has(partId(part, e)))
    log.removed += before - sh[part].length
    const had = new Set((spec.sheets.find((s) => s.id === sh.id)?.[part] ?? []).map((e) => partId(part, e)))
    for (const id of ids) if (!had.has(id)) log.notFound.push(part + ':' + id)
  }
  return { spec: sp, log }
}
export function specSummary(spec) {
  return Object.fromEntries(spec.sheets.map((s) => [s.id, Object.fromEntries(PARTS.filter((p) => s[p]?.length).map((p) => [p, s[p].length]))]))
}
