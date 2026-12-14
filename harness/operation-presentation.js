// Path identity is visual policy, not Operation IR data. A stable hash keeps
// an ID's color unchanged when events are selected or rendered independently.
export const OPERATION_SHARED_NET_COLOR = '#475569'
const PATH_HUES = [...Array.from({ length: 14 }, (_, i) => 190 + i * 5), ...Array.from({ length: 7 }, (_, i) => 320 + i * 5)]
const PATH_SATURATIONS = [64, 76, 88, 96]
const PATH_LIGHTNESSES = [32, 38, 44, 50, 56]

function hslHex(hue, saturation, lightness) {
  const h = hue / 60, s = saturation / 100, l = lightness / 100
  const chroma = (1 - Math.abs(2 * l - 1)) * s
  const x = chroma * (1 - Math.abs(h % 2 - 1))
  const [r1, g1, b1] = h < 1 ? [chroma, x, 0] : h < 2 ? [x, chroma, 0] : h < 3 ? [0, chroma, x] : h < 4 ? [0, x, chroma] : h < 5 ? [x, 0, chroma] : [chroma, 0, x]
  const m = l - chroma / 2
  return '#' + [r1, g1, b1].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')
}

const PATH_COLORS = PATH_HUES.flatMap((hue) => PATH_SATURATIONS.flatMap((saturation) => PATH_LIGHTNESSES.map((lightness) => hslHex(hue, saturation, lightness))))

function pathHash(id) {
  let hash = 2166136261
  for (const char of String(id)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0
  return hash
}

export function operationPathColor(id) {
  return PATH_COLORS[pathHash(id) % PATH_COLORS.length]
}

// Color a whole trace at once so independent semantic paths remain distinct
// even if their preferred deterministic slots collide. The sorted full ID set
// makes event selection/order irrelevant within that trace.
export function operationPathColors(ids) {
  const result = Object.create(null), used = new Set()
  for (const id of [...new Set(ids.map(String))].sort()) {
    const start = pathHash(id) % PATH_COLORS.length
    for (let probe = 0; probe < PATH_COLORS.length; probe++) {
      const color = PATH_COLORS[(start + probe * 17) % PATH_COLORS.length]
      if (used.has(color)) continue
      result[id] = color
      used.add(color)
      break
    }
    if (result[id] === undefined) result[id] = operationPathColor(id)
  }
  return result
}

// Nets without an explicit semantic path group still receive a stable hue.
export function operationNetColor(netId) {
  return operationPathColor(`net:${netId}`)
}

export function operationSharedPathColor(pathGroupIds, colorMap = null) {
  const ids = [...new Set(pathGroupIds)].sort()
  if (ids.length <= 1) return ids.length ? colorMap?.[ids[0]] ?? operationPathColor(ids[0]) : undefined
  return OPERATION_SHARED_NET_COLOR
}

// A physical net shared by semantic flows must not be falsely colored as only
// one of them. Use a stable neutral color and preserve all memberships in SVG
// metadata/captions instead.
