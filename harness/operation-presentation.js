// Path identity is visual policy, not Operation IR data. A stable hash keeps
// an ID's color unchanged when events are selected or rendered independently.
export const OPERATION_SHARED_NET_COLOR = '#475569'
const PATH_COLORS = ['#006f86', '#1565c0', '#0097a7', '#3949ab', '#546e7a', '#c2185b', '#ad1457', '#455a64']

export function operationPathColor(id) {
  let hash = 2166136261
  for (const char of String(id)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0
  return PATH_COLORS[hash % PATH_COLORS.length]
}

// Nets without an explicit semantic path group still receive a stable hue.
export function operationNetColor(netId) {
  return operationPathColor(`net:${netId}`)
}

export function operationSharedPathColor(pathGroupIds) {
  const ids = [...new Set(pathGroupIds)].sort()
  if (ids.length <= 1) return ids.length ? operationPathColor(ids[0]) : undefined
  return OPERATION_SHARED_NET_COLOR
}

// A physical net shared by semantic flows must not be falsely colored as only
// one of them. Use a stable neutral color and preserve all memberships in SVG
// metadata/captions instead.
