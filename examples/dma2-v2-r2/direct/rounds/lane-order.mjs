// Brute-force lane order for the right-hand corridor of Chan (flow sheet): counts perpendicular crossings between different nets.
const nets = {
  awvs: X => [[930, 299], [X, 299], [X, 262], [1075, 262]],
  awvd: X => [[790, 565], [X, 565], [X, 286], [1075, 286]],
  agd: X => [[1075, 459], [X, 459], [X, 651], [790, 651]],
  wvs: X => [[930, 365], [X, 365], [X, 547], [1230, 547]],
  wbsel: X => [[930, 387], [X, 387], [X, 688], [1180, 688]],
  wad: X => [[1180, 728], [X, 728], [X, 671], [790, 671]],
  was: X => [[1180, 708], [X, 708], [X, 453], [930, 453]],
}
const fixed = { ags: [[1075, 431], [930, 431]], wvd: [[790, 625], [1230, 625]] }
const segs = p => p.slice(1).map((q, i) => [p[i], q])
const cross = (a, b) => { const ha = a[0][1] === a[1][1], hb = b[0][1] === b[1][1]; if (ha === hb) return 0; const [h, v] = ha ? [a, b] : [b, a]; const x = v[0][0], y = h[0][1]; return x > Math.min(h[0][0], h[1][0]) + 0.5 && x < Math.max(h[0][0], h[1][0]) - 0.5 && y > Math.min(v[0][1], v[1][1]) + 0.5 && y < Math.max(v[0][1], v[1][1]) - 0.5 ? 1 : 0 }
const names = Object.keys(nets)
const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]))
let best = []
for (const p of perms(names)) {
  const paths = { ...fixed }; p.forEach((n, i) => { paths[n] = nets[n](945 + i * 16) })
  const ids = Object.keys(paths); let k = 0
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) for (const s of segs(paths[ids[i]])) for (const t of segs(paths[ids[j]])) k += cross(s, t)
  best.push([k, p.join(' ')])
}
best.sort((a, b) => a[0] - b[0]); console.log(best.slice(0, 6), 'worst', best[best.length - 1][0])
