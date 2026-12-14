// Operation overlays for direct drawings. This decorates saved Net paths and
// can temporarily route selected hidden control Nets from frozen boxes/pins.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'
import { createCanvas, Image } from '@napi-rs/canvas'
import { check, hash, json, project, validate } from './model.js'
import { routeControlOverlay } from './layout.js'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const projected = (module) => project({ ...module, groups: module.groups ?? [] })
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const png = (svg) => new Resvg(svg, { fitTo: { mode: 'zoom', value: 1 }, font: { defaultFontFamily: 'Meiryo' } }).render().asPng()
function imageFrom(bytes) { const image = new Image(); image.src = bytes; return image }
function compositePagePng(baseBytes, operationSvg, width, height, topMargin) {
  const canvas = createCanvas(Math.ceil(width), Math.ceil(height)), ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'; ctx.fillRect(0, 0, width, height)
  ctx.globalAlpha = 0.32
  ctx.drawImage(imageFrom(baseBytes), 0, topMargin, width, height - topMargin)
  ctx.globalAlpha = 1
  ctx.drawImage(imageFrom(png(operationSvg)), 0, 0, width, height)
  return canvas.toBuffer('image/png')
}
const operationStatusNames = {
  stall: 'STALL', backpressure: 'BACKPRESSURE', 'credit-wait': 'CREDIT WAIT', 'credit-return': 'CREDIT RETURN',
  resumed: 'RESUMED', selected: 'SELECTED', full: 'FULL', ready: 'READY',
}
function compactOperationValues(values, limit = 4) {
  const entries = Object.entries(values ?? {})
  const shown = entries.slice(0, limit).map(([key, value]) => `${key}=${value}`)
  if (entries.length > limit) shown.push(`+${entries.length - limit}`)
  return shown.join(', ')
}
const operationRouteColors = ['#c54b09', '#1769aa', '#8b4f9f', '#008577', '#b12c57', '#765b00']
const operationRouteColor = (index) => operationRouteColors[index % operationRouteColors.length]
const operationStatusColor = (status) =>
  status === 'stall' || status === 'backpressure' ? '#b53b36'
    : status === 'credit-wait' ? '#8a5e24'
      : status === 'credit-return' ? '#c17a1a' : status === 'full' ? '#6e4b94' : '#26735f'

function activeNets(svg, netId, dataColor = operationRouteColor(0), isControlRef = false, netState = null) {
  const stateColor = netState?.status === 'blocked' ? '#b53b36' : netState?.status === 'waiting' ? '#64748b' : netState?.status === 'held' ? '#8a5e24' : dataColor
  const routeColor = isControlRef ? '#7046a3' : stateColor
  const routeWidth = netState && netState.status !== 'active' ? '2.8' : isControlRef ? '2.8' : '3.6'
  const routeDash = isControlRef || (netState && netState.status !== 'active') ? ' stroke-dasharray="7 5"' : ''
  const stateAttr = netState ? ` data-net-state="${esc(netState.status)}"` : ''
  const safe = netId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const groups = [...svg.matchAll(new RegExp(`<g data-net="${safe}"[^>]*>([\\s\\S]*?)<\\/g>`, 'g'))]
  const rendered = groups.flatMap((m) => {
    const inner = m[1]
    const control = /data-kind="control"/.test(m[0].slice(0, m[0].indexOf('>')))
    const paths = [...inner.matchAll(/<polyline class="wire"[^>]*points="([^"]+)"[^>]*\/>/g)]
      .map((p) => `<polyline class="op-active" data-control="${control}" data-net="${esc(netId)}"${stateAttr} points="${p[1]}" fill="none" stroke="${control ? '#7046a3' : stateColor}" stroke-width="${routeWidth}" stroke-linejoin="round"${routeDash}/>`)
    const arrows = [...inner.matchAll(/<polygon class="arrow"[^>]*points="([^"]+)"[^>]*\/>/g)]
      .map((p) => `<polygon class="op-active-arrow" data-control="${control}" data-net="${esc(netId)}"${stateAttr} points="${p[1]}" fill="${control ? '#7046a3' : stateColor}"/>`)
    return [...paths, ...arrows]
  })
  const attr = (tag, key) => tag.match(new RegExp(`\\b${key}="([^"]*)"`))?.[1]
  // The shared xbus trunk is a drawing abstraction for independent indexed
  // Nets. Highlight the trunk as a bundle guide and only the selected index's
  // taps as the actual member route; never paint sibling taps as active.
  const tags = [...svg.matchAll(/<g\b[^>]*>|<\/g>/g)]
  const stack = [], xlines = []
  for (const tagMatch of tags) {
    const tag = tagMatch[0], offset = tagMatch.index
    if (tag.startsWith('</')) {
      const node = stack.pop()
      if (node?.isXline) xlines.push({ start: node.start, end: offset + tag.length })
      continue
    }
    const isXline = /\bclass="xline"/.test(tag)
    if (!tag.endsWith('/>')) stack.push({ start: offset, isXline })
  }
  for (const { start, end } of xlines) {
    const xml = svg.slice(start, end)
    const memberTags = [...xml.matchAll(/<g\b[^>]*\bdata-net-id="([^"]+)"[^>]*\/>/g)]
    const member = memberTags.find((m) => m[1] === netId)
    if (!member) continue
    const memberIndex = attr(member[0], 'data-index')
    const trunk = [...xml.matchAll(/<polyline\b[^>]*\bclass="trunk"[^>]*\bpoints="([^"]+)"[^>]*\/>/g)]
    const arrows = [...xml.matchAll(/<polygon\b[^>]*\bclass="arrowhead"[^>]*\bpoints="([^"]+)"[^>]*\/>/g)]
    if (memberIndex !== undefined && memberIndex !== '-') {
      for (const line of trunk) rendered.push(`<polyline class="op-bundle-guide" data-net="${esc(netId)}" data-bundle-index="${esc(memberIndex)}" data-control="${isControlRef}"${stateAttr} points="${line[1]}" fill="none" stroke="${routeColor}" stroke-width="2.2" stroke-dasharray="5 5" stroke-linejoin="round"/>`)
      const tapGroups = [...xml.matchAll(/<g\b[^>]*\bclass="tap"[^>]*>[\s\S]*?<\/g>/g)]
      for (const tap of tapGroups) {
        const tapIndex = attr(tap[0].slice(0, tap[0].indexOf('>')), 'data-index')
        if (tapIndex !== memberIndex) continue
        for (const p of tap[0].matchAll(/<polyline\b[^>]*\bclass="stub"[^>]*\bpoints="([^"]+)"[^>]*\/>/g)) rendered.push(`<polyline class="op-active" data-net="${esc(netId)}" data-bundle-index="${esc(memberIndex)}" data-control="${isControlRef}"${stateAttr} points="${p[1]}" fill="none" stroke="${routeColor}" stroke-width="${routeWidth}" stroke-linejoin="round"${routeDash}/>`)
        for (const p of tap[0].matchAll(/<polygon\b[^>]*\bclass="arrowhead"[^>]*\bpoints="([^"]+)"[^>]*\/>/g)) rendered.push(`<polygon class="op-active-arrow" data-net="${esc(netId)}" data-bundle-index="${esc(memberIndex)}" data-control="${isControlRef}"${stateAttr} points="${p[1]}" fill="${routeColor}"/>`)
      }
      // Metadata makes explicit that this dashed trunk is a view-only bundle
      // guide; the individual member remains identified by its Net ID/index.
    } else {
      for (const line of trunk) rendered.push(`<polyline class="op-active" data-net="${esc(netId)}" data-control="${isControlRef}"${stateAttr} points="${line[1]}" fill="none" stroke="${routeColor}" stroke-width="${routeWidth}" stroke-linejoin="round"${routeDash}/>`)
      for (const arrow of arrows) rendered.push(`<polygon class="op-active-arrow" data-net="${esc(netId)}" data-control="${isControlRef}"${stateAttr} points="${arrow[1]}" fill="${routeColor}"/>`)
    }
  }
  return rendered
}

function activeInstances(svg, instanceId) {
  const safe = instanceId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return [...svg.matchAll(new RegExp(`<g data-inst="${safe}"[^>]*data-bbox="(-?[\\d.]+),(-?[\\d.]+),([\\d.]+),([\\d.]+)"`, 'g'))]
    .map((match) => match.slice(1).map(Number))
}

function activePorts(svg, portId) {
  // Operation IR uses Circuit IR references (`@.top_port` or
  // `instance.port`); direct drawings annotate top-level boundary ports as
  // `top.<port>`. Resolve that presentation alias without changing the IR.
  const drawingId = portId.startsWith('@.') ? `top.${portId.slice(2)}` : portId
  const safe = drawingId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return [...svg.matchAll(new RegExp(`<circle\\b([^>]*\\bdata-port="${safe}"[^>]*)\\/>`, 'g'))]
    .flatMap((match) => {
      const x = match[1].match(/\bcx="(-?[\d.]+)"/)
      const y = match[1].match(/\bcy="(-?[\d.]+)"/)
      return x && y ? [[Number(x[1]), Number(y[1])]] : []
    })
}

function directGeometry(svg, module) {
  const node_rects = {}, portPoints = {}
  for (const m of svg.matchAll(/<g\b([^>]*\bdata-inst="([^"]+)"[^>]*)>/g)) {
    const bbox = m[1].match(/\bdata-bbox="(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)"/)
    if (bbox) node_rects[m[2]] = { x: Number(bbox[1]), y: Number(bbox[2]), w: Number(bbox[3]), h: Number(bbox[4]) }
  }
  for (const m of svg.matchAll(/<circle\b([^>]*\bdata-port="([^"]+)"[^>]*)\/>/g)) {
    const x = m[1].match(/\bcx="(-?[\d.]+)"/), y = m[1].match(/\bcy="(-?[\d.]+)"/)
    if (x && y) portPoints[m[2]] = [Number(x[1]), Number(y[1])]
  }
  const centers = Object.fromEntries(Object.entries(node_rects).map(([id, r]) => [id, [r.x + r.w / 2, r.y + r.h / 2]]))
  const pins = {}
  for (const [id, [px, py]] of Object.entries(portPoints)) {
    const dot = id.indexOf('.')
    if (dot < 1) continue
    const inst = id.slice(0, dot), rect = node_rects[inst]
    if (!rect) continue
    const dist = { left: Math.abs(px - rect.x), right: Math.abs(px - rect.x - rect.w), top: Math.abs(py - rect.y), bottom: Math.abs(py - rect.y - rect.h) }
    const side = Object.keys(dist).sort((a, b) => dist[a] - dist[b])[0]
    check(dist[side] <= 2, `direct overlay pin ${id} is not on its saved instance edge`)
    const offset = side === 'left' || side === 'right' ? py - rect.y - rect.h / 2 : px - rect.x - rect.w / 2
    pins[id] = { side, offset }
  }
  return { layout: { node_rects, heading_rects: {}, routes: [] }, plan: { centers, pins }, portPoints }
}

function routedControlElements(routes) {
  const out = []
  for (const route of routes) {
    const points = route.points.map((p) => p.map((v) => Number(v.toFixed(1))))
    if (points.length < 2) continue
    const pointList = points.map((p) => p.join(',')).join(' ')
    const [x, y] = points.at(-1), [px, py] = points.at(-2)
    const dx = Math.sign(x - px), dy = Math.sign(y - py), size = 8, wing = 3.5
    const b1 = [x - dx * size - dy * wing, y - dy * size + dx * wing]
    const b2 = [x - dx * size + dy * wing, y - dy * size - dx * wing]
    out.push(`<g data-net="${esc(route.net_id)}" data-kind="control"><polyline class="op-active" data-control="true" data-net="${esc(route.net_id)}" points="${pointList}" fill="none" stroke="#7046a3" stroke-width="2.8" stroke-dasharray="7 5" stroke-linejoin="round"/><polygon class="op-active-arrow" data-control="true" data-net="${esc(route.net_id)}" points="${[ [x, y], b1, b2 ].map((p) => p.join(',')).join(' ')}" fill="#7046a3"/></g>`)
  }
  return out
}

function routeHiddenControls(svg, circuit, moduleId, missingNetIds) {
  if (!missingNetIds.length) return []
  const module = circuit.modules.find((m) => m.id === moduleId)
  check(module, 'Operation IR module missing from saved direct drawing: ' + moduleId)
  const top = projected(module), geometry = directGeometry(svg, module)
  const endpointPins = (net) => [net.source, ...net.sinks].filter((e) => e.instance_id && !e.instance_id.startsWith('boundary_')).map((e) => `${e.instance_id}.${e.port_id}`)
  const requested = missingNetIds.filter((id) => {
    const n = top.nets.find((x) => x.id === id)
    check(n && ['control', 'clock', 'reset'].includes(n.kind), `cannot synthesize missing non-control Net ${id} from a direct SVG`)
    return endpointPins(n).every((p) => geometry.portPoints[p])
  })
  const unresolved = missingNetIds.filter((id) => !requested.includes(id))
  check(!unresolved.length, 'saved direct geometry has no coordinates for hidden control Net endpoint(s): ' + unresolved.join(', '))
  const missingBoxes = [...new Set(requested.flatMap((id) => endpointPins(top.nets.find((n) => n.id === id)).map((p) => p.slice(0, p.indexOf('.')))).filter((id) => !geometry.layout.node_rects[id]))]
  check(!missingBoxes.length, 'saved direct geometry has no instance boxes for hidden control endpoint(s): ' + missingBoxes.join(', '))
  return routeControlOverlay(top, geometry.layout, geometry.plan, requested)
}

function content(svg) {
  const match = svg.match(/^<svg\b[^>]*>([\s\S]*)<\/svg>\s*$/)
  check(match, 'invalid saved direct SVG')
  return match[1]
}

function wrapOperationText(value, maxChars) {
  const words = String(value).split(/\s+/)
  const lines = []
  let line = ''
  for (const word of words) {
    if (line && line.length + word.length + 1 > maxChars) {
      lines.push(line)
      line = word
    } else line += (line ? ' ' : '') + word
  }
  if (line) lines.push(line)
  return lines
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
  const portIds = [...new Set(events.flatMap((e) => e.port_refs ?? []))]
  const missingControlIds = [...new Set(events.flatMap((e) => e.control_net_refs))].filter((id) => !result.sheets.some((saved) => activeNets(readFileSync(saved.svg, 'utf8'), id).length))
  let routedControls = []
  if (missingControlIds.length) {
    const controlModule = circuit.modules.find((m) => m.id === op.module_id)
    check(controlModule, 'Operation IR module missing from saved direct drawing: ' + op.module_id)
    const unresolved = new Set(missingControlIds)
    for (const saved of result.sheets) {
      const source = readFileSync(saved.svg, 'utf8')
      const geometry = directGeometry(source, controlModule)
      const routable = [...unresolved].filter((id) => {
        const n = projected(controlModule).nets.find((x) => x.id === id)
        return n && [n.source, ...n.sinks].filter((e) => e.instance_id && !e.instance_id.startsWith('boundary_')).every((e) => geometry.portPoints[`${e.instance_id}.${e.port_id}`])
      })
      if (!routable.length) continue
      const routes = routeHiddenControls(source, circuit, op.module_id, routable)
      routedControls.push(...routes.map((route) => ({ ...route, sheet_id: saved.id })))
      routes.forEach((route) => unresolved.delete(route.net_id))
    }
    check(!unresolved.size, 'saved direct sheets have no coordinates for hidden control Net endpoint(s): ' + [...unresolved].join(', '))
  }
  const instanceIds = [...new Set(events.flatMap((e) => [...e.instance_refs, ...(e.resource_states ?? []).map((r) => r.instance_ref)]))]
  const captionSheetId = result.sheets.find((saved) => {
    const svg = readFileSync(saved.svg, 'utf8')
    return netIds.some((net) => activeNets(svg, net).length) || portIds.some((id) => activePorts(svg, id).length) || instanceIds.some((id) => activeInstances(svg, id).length)
  })?.id
    const hasIndexedBundleRef = netIds.some((net) => result.sheets.some((saved) => {
      const svg = readFileSync(saved.svg, 'utf8')
      const safe = net.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return new RegExp(`<g\\b[^>]*\\bdata-xmember="[^"]+"[^>]*\\bdata-index="[0-9]+"[^>]*\\bdata-net-id="${safe}"`).test(svg)
    }))
    const sheets = []
  const found = new Set()
  const foundPorts = new Set()
  for (const [i, saved] of result.sheets.entries()) {
    const baseSvg = readFileSync(saved.svg, 'utf8')
    const baseContent = content(baseSvg)
    const readableBaseLabels = [...baseContent.matchAll(/<text\b[\s\S]*?<\/text>/g)].map(([text]) => text).join('')
    let routes = ''
    const netColors = new Map()
    events.forEach((event, index) => {
      const color = operationRouteColor(index)
      for (const net of event.net_refs ?? []) if (!netColors.has(net)) netColors.set(net, color)
    })
    for (const net of netIds) {
      const isControl = events.some((e) => e.control_net_refs.includes(net))
      const netState = [...events].reverse().flatMap((e) => e.net_states ?? []).find((state) => state.net_ref === net)
      const paths = activeNets(baseSvg, net, isControl ? '#7046a3' : netColors.get(net) ?? operationRouteColor(0), isControl, netState)
      if (paths.length) found.add(net)
      routes += paths.join('')
    }
    const pageControls = routedControls.filter((route) => route.sheet_id === saved.id && netIds.includes(route.net_id))
    routes += routedControlElements(pageControls).join('')
    for (const route of pageControls) found.add(route.net_id)
    const activeBlocks = instanceIds.flatMap((id) => {
      const boxes = activeInstances(baseSvg, id)
      if (boxes.length !== 1) return [] // Duplicate logical IDs can denote separate child resources on a summary sheet.
      const [x, y, w, h] = boxes[0]
      return [`<rect class="op-instance" data-instance="${esc(id)}" x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#c54b09" stroke-width="3"/>`]
    }).join('')
    const pagePorts = portIds.flatMap((id) => activePorts(baseSvg, id).map(([x, y]) => ({ id, x, y })))
    pagePorts.forEach((port) => foundPorts.add(port.id))
    if (!routes && !activeBlocks && !pagePorts.length) { sheets.push({ id: saved.id, svg: null, png: null, width: 0, height: 0 }); continue }
    const specSheet = spec.sheets.find((s) => s.id === saved.id)
    const [width, baseHeight] = specSheet.size
    const captionLines = saved.id === captionSheetId
      ? events.flatMap((e, n) => {
        const sequence = eventId === null ? n + 1 : selectedIndex + 1
        const time = e.time === undefined ? '' : ` @ ${e.time}`
        const module = circuit.modules.find((m) => m.id === op.module_id)
        const state = Object.entries(e.states ?? {}).map(([k, v]) => `${k}=${v}`).join(' · ')
        const resources = (e.resource_states ?? []).map((r) => {
          const label = module?.instances.find((x) => x.id === r.instance_ref)?.label ?? r.instance_ref
          const values = compactOperationValues(r.values)
          const status = r.status ? `${operationStatusNames[r.status]}${r.status_detail ? ' ' + r.status_detail : ''}` : ''
          return `${label}: ${[status, values].filter(Boolean).join(' · ')}`
        })
        const lines = [`STEP ${sequence} OF ${op.events.length}  ${e.label || e.kind}${time}`]
        if (state) lines.push(`Event: ${state}`)
        lines.push(...resources)
        return lines.flatMap((line) => wrapOperationText(line, Math.max(32, Math.floor((width - 64) / 8))))
      }) : []
    if (captionLines.length && events.some((e) => (e.net_refs ?? []).length || (e.control_net_refs ?? []).length)) captionLines.unshift(...wrapOperationText('Solid=event data path / dashed=waiting or held / purple dashed=control / orange outline=participating resource / number=STEP index / dots: red=stall or backpressure, brown=credit wait, purple=full, amber=credit return, green=ready/resumed/selected', Math.max(32, Math.floor((width - 64) / 8))))
    if (captionLines.length && hasIndexedBundleRef) captionLines.unshift('Indexed bundle guide is an abstraction; only the selected Net/index tap is active.')
    if (captionLines.length > 8) captionLines.splice(8, captionLines.length - 8, 'Additional event details are retained in Operation IR.')
    const headerHeight = captionLines.length ? 20 + captionLines.length * 18 : 0
    let body = `<g id="base" opacity="0.32">${baseContent}</g><g id="base-readable-labels" opacity="0.78" pointer-events="none">${readableBaseLabels}</g><g id="operation">${activeBlocks}`
    for (const e of events) for (const portId of e.port_refs ?? []) {
      for (const [x, y] of activePorts(baseSvg, portId)) {
        body += `<g class="op-port-marker" data-event="${esc(e.id)}" data-port="${esc(portId)}"><title>${esc(portId)}</title><circle cx="${x}" cy="${y}" r="7" fill="white" fill-opacity="0.8" stroke="#c54b09" stroke-width="2.8"/><circle cx="${x}" cy="${y}" r="2" fill="#c54b09"/></g>`
      }
    }
    body += `<g class="op-routes" opacity="0.9">${routes}</g>`
    let seq = 0
    for (const e of events) {
      seq++
      const refs = [...new Set(e.net_refs.concat(e.control_net_refs))]
      const first = refs.map((net) => activeNets(baseSvg, net)[0]).find(Boolean)
      const point = first?.match(/points="(-?[\d.]+),(-?[\d.]+)/)
      const n = eventId === null ? seq : selectedIndex + 1
      if (point) {
        const x = Number(point[1]), y = Number(point[2])
        body += `<g class="op-marker" data-event="${esc(e.id)}"><circle cx="${x}" cy="${y}" r="9" fill="#c54b09"/><text x="${x}" y="${y + 3.5}" text-anchor="middle" font-size="10" font-weight="bold" fill="white">${n}</text></g>`
      } else {
        const fallback = [...new Set([...(e.instance_refs ?? []), ...(e.resource_states ?? []).map((r) => r.instance_ref)])]
          .flatMap((id) => activeInstances(baseSvg, id).map((box) => ({ id, box })))
        if (fallback.length === 1) {
          const { id, box: [x, y, w] } = fallback[0]
          const cx = x + w - 10, cy = y + 10
          body += `<g class="op-marker" data-event="${esc(e.id)}" data-instance="${esc(id)}"><circle cx="${cx}" cy="${cy}" r="9" fill="#c54b09"/><text x="${cx}" y="${cy + 3.5}" text-anchor="middle" font-size="10" font-weight="bold" fill="white">${n}</text></g>`
        }
      }
      for (const state of e.resource_states ?? []) {
        if (!state.status) continue
        const label = [operationStatusNames[state.status], state.status_detail].filter(Boolean).join(' ')
        const boxes = activeInstances(baseSvg, state.instance_ref)
        if (boxes.length !== 1) continue
        for (const [x, y] of boxes) body += `<g class="op-resource-status" data-event="${esc(e.id)}" data-instance="${esc(state.instance_ref)}" data-status="${esc(state.status)}"><title>${esc(label)}</title><circle cx="${x + 7}" cy="${y + 7}" r="6" fill="${operationStatusColor(state.status)}" stroke="white" stroke-width="1.25"/><text x="${x + 17}" y="${y + 11}" font-family="Arial,sans-serif" font-size="10" font-weight="bold" fill="${operationStatusColor(state.status)}">${esc(operationStatusNames[state.status])}</text></g>`
      }
    }
    if (captionLines.length) {
      body += `<rect class="op-state-panel" x="12" y="${-headerHeight + 8}" width="${width - 24}" height="${headerHeight - 16}" rx="7" fill="#fff8ef" stroke="#c54b09" stroke-width="1.4"/>`
      captionLines.forEach((line, n) => { body += `<text class="op-caption" x="24" y="${-headerHeight + 26 + n * 18}" font-family="Arial,Meiryo,sans-serif" font-size="13" font-weight="${n === 0 ? 700 : 400}" fill="#8d3708">${esc(line)}</text>` })
    }
    body += '</g>'
    const height = baseHeight + headerHeight
    const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-headerHeight} ${width} ${height}" width="${width}" height="${height}"><rect x="0" y="${-headerHeight}" width="${width}" height="${height}" fill="white"/>${body}</svg>`
    const operationMarkup = body.slice(body.indexOf('<g id="operation">'))
    const operationSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-headerHeight} ${width} ${height}" width="${width}" height="${height}">${operationMarkup}</svg>`
    const basePngPath = saved.png && existsSync(saved.png) ? saved.png : join(candidateDir, 'sheets', saved.id + '.png')
    check(existsSync(basePngPath), 'frozen direct sheet is missing its base PNG: ' + saved.id)
    sheets.push({ id: saved.id, svg: overlaySvg, png: compositePagePng(readFileSync(basePngPath), operationSvg, width, height, headerHeight), width, height, top_margin: headerHeight })
  }
  const missing = netIds.filter((n) => !found.has(n))
  check(!missing.length, 'Operation IR Net(s) are absent from the saved direct drawing: ' + missing.join(', '))
  const missingPorts = portIds.filter((port) => !foundPorts.has(port))
  check(!missingPorts.length, 'Operation IR Port(s) are absent from the saved direct drawing: ' + missingPorts.join(', '))
  check(sheets.some((s) => s.svg), 'no operation routes found on saved direct drawing')
  mkdirSync(join(outDir, 'sheets'), { recursive: true })
  let y = 0, inner = '', maxWidth = 0, totalHeight = 0
  const gap = 24
  for (const s of sheets.filter((x) => x.svg)) {
    writeFileSync(join(outDir, 'sheets', s.id + '.svg'), s.svg, { flag: 'wx' })
    writeFileSync(join(outDir, 'sheets', s.id + '.png'), s.png, { flag: 'wx' })
    const part = content(s.svg)
    inner += `<g transform="translate(0 ${y + (s.top_margin ?? 0)})">${part}</g>`
    y += s.height + gap
    maxWidth = Math.max(maxWidth, s.width)
    totalHeight = y - gap
  }
  const overlaySvg = sheets.filter((x) => x.svg).length === 1
    ? sheets.find((x) => x.svg).svg
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${maxWidth} ${totalHeight}" width="${maxWidth}" height="${totalHeight}"><rect width="${maxWidth}" height="${totalHeight}" fill="#dde2ea"/>${inner}</svg>`
  let overlayPng
  if (sheets.filter((x) => x.svg).length === 1) overlayPng = sheets.find((x) => x.svg).png
  else {
    const canvas = createCanvas(Math.ceil(maxWidth), Math.ceil(totalHeight)), ctx = canvas.getContext('2d')
    ctx.fillStyle = '#dde2ea'; ctx.fillRect(0, 0, maxWidth, totalHeight)
    let top = 0
    for (const sheet of sheets.filter((x) => x.svg)) { ctx.drawImage(imageFrom(sheet.png), 0, top); top += sheet.height + gap }
    overlayPng = canvas.toBuffer('image/png')
  }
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
    temporary_control_routes: [...new Set(routedControls.map((route) => route.net_id))],
    temporary_control_route_count: routedControls.length,
    geometry_modified: false, placement_recomputed: false, routing_recomputed: false,
  }), { flag: 'wx' })
  return 'PASS'
}
