// Operation overlays for the direct drawing-spec renderer. This decorates the
// saved SVG paths by Circuit IR Net ID; it never moves pins or edits the spec.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'
import { check, hash, json, validate } from './model.js'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const png = (svg) => new Resvg(svg, { fitTo: { mode: 'zoom', value: 1 }, font: { defaultFontFamily: 'Meiryo' } }).render().asPng()

function activeNets(svg, netId) {
  const safe = netId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const groups = [...svg.matchAll(new RegExp(`<g data-net="${safe}"[^>]*>([\\s\\S]*?)<\\/g>`, 'g'))]
  return groups.flatMap((m) => {
    const inner = m[1]
    const control = /data-kind="control"/.test(m[0].slice(0, m[0].indexOf('>')))
    const paths = [...inner.matchAll(/<polyline class="wire"[^>]*points="([^"]+)"[^>]*\/>/g)]
      .map((p) => `<polyline class="op-active" data-control="${control}" data-net="${esc(netId)}" points="${p[1]}" fill="none" stroke="#c54b09" stroke-width="3.6" stroke-linejoin="round"${control ? ' stroke-dasharray="7 5"' : ''}/>`)
    const arrows = [...inner.matchAll(/<polygon class="arrow"[^>]*points="([^"]+)"[^>]*\/>/g)]
      .map((p) => `<polygon class="op-active-arrow" data-net="${esc(netId)}" points="${p[1]}" fill="#c54b09"/>`)
    return [...paths, ...arrows]
  })
}

function activeInstance(svg, instanceId) {
  const safe = instanceId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = svg.match(new RegExp(`<g data-inst="${safe}"[^>]*data-bbox="(-?[\\d.]+),(-?[\\d.]+),([\\d.]+),([\\d.]+)"`))
  return match ? match.slice(1).map(Number) : null
}

function content(svg) {
  const match = svg.match(/^<svg\b[^>]*>([\s\S]*)<\/svg>\s*$/)
  check(match, 'invalid saved direct SVG')
  return match[1]
}

export function generateFrozenDirectOverlay(candidateDir, outDir, operationFile, eventId = null) {
  check(!existsSync(outDir), 'output exists: ' + outDir)
  const op = read(operationFile)
  validate('operation_ir', op)
  const circuit = read(join(candidateDir, 'circuit.json'))
  const spec = read(join(candidateDir, 'spec.json'))
  const result = read(join(candidateDir, 'draw-result.json'))
  check(op.circuit_revision === circuit.revision && op.circuit_hash === hash(json(circuit)), 'Operation IR circuit provenance mismatch')
  check(spec.module === op.module_id, 'Operation IR module does not match saved drawing')
  const selectedIndex = eventId === null ? -1 : op.events.findIndex((e) => e.id === eventId)
  check(eventId === null || selectedIndex >= 0, 'unknown Operation IR event ' + eventId)
  const events = eventId === null ? op.events : [op.events[selectedIndex]]
  const netIds = [...new Set(events.flatMap((e) => [...e.net_refs, ...e.control_net_refs]))]
  const instanceIds = [...new Set(events.flatMap((e) => [...e.instance_refs, ...(e.resource_states ?? []).map((r) => r.instance_ref)]))]
  const captionSheetId = result.sheets.find((saved) => {
    const svg = readFileSync(saved.svg, 'utf8')
    return netIds.some((net) => activeNets(svg, net).length) || instanceIds.some((id) => activeInstance(svg, id))
  })?.id
  const sheets = []
  const found = new Set()
  for (const [i, saved] of result.sheets.entries()) {
    const baseSvg = readFileSync(saved.svg, 'utf8')
    let routes = ''
    for (const net of netIds) {
      const paths = activeNets(baseSvg, net)
      if (paths.length) found.add(net)
      routes += paths.join('')
    }
    const activeBlocks = instanceIds.flatMap((id) => {
      const box = activeInstance(baseSvg, id)
      if (!box) return []
      const [x, y, w, h] = box
      return [`<rect class="op-instance" data-instance="${esc(id)}" x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#c54b09" stroke-width="3"/>`]
    }).join('')
    if (!routes && !activeBlocks) { sheets.push({ id: saved.id, svg: null, png: null, width: 0, height: 0 }); continue }
    const specSheet = spec.sheets.find((s) => s.id === saved.id)
    const [width, baseHeight] = specSheet.size
    const captionLines = saved.id === captionSheetId
      ? events.flatMap((e, n) => {
        const sequence = eventId === null ? n + 1 : selectedIndex + 1
        const time = e.time === undefined ? '' : ` @ ${e.time}`
        return [
          `${sequence}  ${e.label || e.kind}${time}`,
          ...Object.entries(e.states ?? {}).map(([k, v]) => `${k}=${v}`),
          ...(e.resource_states ?? []).flatMap((r) => {
            const label = circuit.modules.find((m) => m.id === op.module_id)?.instances.find((x) => x.id === r.instance_ref)?.label ?? r.instance_ref
            return Object.entries(r.values).map(([k, v]) => `${label}: ${k}=${v}`)
          }),
        ]
      }) : []
    const footerHeight = captionLines.length ? 14 + captionLines.length * 18 : 0
    let body = `<g id="base" opacity="0.32">${content(baseSvg)}</g><g id="operation">${activeBlocks}`
    body += `<g class="op-routes" opacity="0.9">${routes}</g>`
    let seq = 0
    for (const e of events) {
      seq++
      const refs = [...new Set(e.net_refs.concat(e.control_net_refs))]
      const first = refs.map((net) => activeNets(baseSvg, net)[0]).find(Boolean)
      const point = first?.match(/points="(-?[\d.]+),(-?[\d.]+)/)
      const n = eventId === null ? seq : selectedIndex + 1
      const marked = new Set()
      if (point) {
        const x = Number(point[1]), y = Number(point[2])
        body += `<g class="op-marker" data-event="${esc(e.id)}"><circle cx="${x}" cy="${y}" r="9" fill="#c54b09"/><text x="${x}" y="${y + 3.5}" text-anchor="middle" font-size="10" font-weight="bold" fill="white">${n}</text></g>`
        marked.add(instanceIds.find((id) => (e.instance_refs ?? []).includes(id)))
      }
      for (const [offset, id] of [...new Set([...(e.instance_refs ?? []), ...(e.resource_states ?? []).map((r) => r.instance_ref)])].entries()) {
        if (marked.has(id)) continue
        const box = activeInstance(baseSvg, id)
        if (!box) continue
        const [x, y, w] = box, cx = x + w - 4 + offset * 12, cy = y + 4
        body += `<g class="op-marker" data-event="${esc(e.id)}" data-instance="${esc(id)}"><circle cx="${cx}" cy="${cy}" r="9" fill="#c54b09"/><text x="${cx}" y="${cy + 3.5}" text-anchor="middle" font-size="10" font-weight="bold" fill="white">${n}</text></g>`
      }
    }
    captionLines.forEach((line, n) => { body += `<text class="op-caption" x="20" y="${baseHeight + 20 + n * 18}" font-family="Arial,Meiryo,sans-serif" font-size="14" fill="#a63f08">${esc(line)}</text>` })
    body += '</g>'
    const height = baseHeight + footerHeight
    const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="white"/>${body}</svg>`
    sheets.push({ id: saved.id, svg: overlaySvg, png: png(overlaySvg), width, height })
  }
  const missing = netIds.filter((n) => !found.has(n))
  check(!missing.length, 'Operation IR Net(s) are absent from the saved direct drawing: ' + missing.join(', '))
  check(sheets.some((s) => s.svg), 'no operation routes found on saved direct drawing')
  mkdirSync(join(outDir, 'sheets'), { recursive: true })
  let y = 0, inner = '', maxWidth = 0, totalHeight = 0
  const gap = 24
  for (const s of sheets.filter((x) => x.svg)) {
    writeFileSync(join(outDir, 'sheets', s.id + '.svg'), s.svg, { flag: 'wx' })
    writeFileSync(join(outDir, 'sheets', s.id + '.png'), s.png, { flag: 'wx' })
    const part = content(s.svg)
    inner += `<g transform="translate(0 ${y})">${part}</g>`
    y += s.height + gap
    maxWidth = Math.max(maxWidth, s.width)
    totalHeight = y - gap
  }
  const overlaySvg = sheets.filter((x) => x.svg).length === 1
    ? sheets.find((x) => x.svg).svg
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${maxWidth} ${totalHeight}" width="${maxWidth}" height="${totalHeight}"><rect width="${maxWidth}" height="${totalHeight}" fill="#dde2ea"/>${inner}</svg>`
  const overlayPng = png(overlaySvg)
  const overlayOp = { ...op, events }
  writeFileSync(join(outDir, 'operation-ir.json'), json(overlayOp), { flag: 'wx' })
  writeFileSync(join(outDir, 'overlay.svg'), overlaySvg, { flag: 'wx' })
  writeFileSync(join(outDir, 'overlay.png'), overlayPng, { flag: 'wx' })
  const baseSheetHashes = Object.fromEntries(result.sheets.map((s) => [s.id, sha(readFileSync(s.svg))]))
  writeFileSync(join(outDir, 'manifest.json'), json({
    schema_version: '0.1', mode: 'frozen-direct-overlay', module_id: op.module_id,
    circuit_hash: op.circuit_hash, operation_ir_hash: hash(json(op)),
    base_geometry_hash: hash(json(spec)), base_preview_hash: sha(readFileSync(join(candidateDir, 'preview.png'))),
    base_sheet_hashes: baseSheetHashes, overlay_hash: hash(overlaySvg),
    ...(eventId !== null ? { selected_event_id: eventId } : {}),
    ...(op.provenance ? { provenance: op.provenance } : {}),
    geometry_modified: false, placement_recomputed: false, routing_recomputed: false,
  }), { flag: 'wx' })
  return 'PASS'
}
