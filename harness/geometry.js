import { check } from './model.js'
export function pinPoint(r, { side, offset }) {
  const cx = r.x + r.w / 2,
    cy = r.y + r.h / 2
  if (side === 'left' || side === 'right')
    return [side === 'left' ? r.x : r.x + r.w, cy + offset]
  return [cx + offset, side === 'top' ? r.y : r.y + r.h]
}
export const overlaps = (a, b) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
export function bounds(rects, pad = 0) {
  const x = Math.min(...rects.map((r) => r.x)) - pad,
    y = Math.min(...rects.map((r) => r.y)) - pad
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) + pad - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) + pad - y,
  }
}
export function segments(points) {
  return points.slice(1).map((b, i) => [points[i], b])
}
export function strip([[x, y], [u, v]], half) {
  return {
    x: Math.min(x, u) - (x === u ? half : 0),
    y: Math.min(y, v) - (y === v ? half : 0),
    w: Math.abs(x - u) || 2 * half,
    h: Math.abs(y - v) || 2 * half,
  }
}
export function anchor([x, y], [u, v], r, id) {
  check((x === u) !== (y === v), 'expected orthogonal segment ' + id)
  return [x + (Math.sign(u - x) * r.w) / 2, y + (Math.sign(v - y) * r.h) / 2]
}
