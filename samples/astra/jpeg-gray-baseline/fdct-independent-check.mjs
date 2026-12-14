import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const profile = JSON.parse(fs.readFileSync(path.join(dir, 'fdct-profile.json'), 'utf8'))
const marker = JSON.parse(fs.readFileSync(path.join(dir, 'marker-profile.json'), 'utf8'))
const q15 = profile.weight_matrix_q15
const qtable = marker.quantization.natural_order_8x8
const nround = (x) => Math.sign(x) * Math.floor(Math.abs(x) + 0.5)
const roundDiv = (n, d) => Math.sign(n) * Math.floor((Math.abs(n) + Math.floor(d / 2)) / d)
const c = (k) => k === 0 ? 1 / Math.sqrt(2) : 1
const w = Array.from({ length: 8 }, (_, k) => Array.from({ length: 8 }, (_, n) =>
  c(k) * Math.cos(Math.PI * (2 * n + 1) * k / 16)))
const q15Generated = w.map((row) => row.map((x) => nround(32768 * x)))
const q15Diffs = []
for (let k = 0; k < 8; k++) for (let n = 0; n < 8; n++) {
  const d = q15[k][n] - q15Generated[k][n]
  if (d !== 0) q15Diffs.push({ k, n, declared: q15[k][n], generated: q15Generated[k][n], delta: d })
}

const rowAbs = q15.map((row) => row.reduce((s, x) => s + Math.abs(x), 0))
const maxRowAbs = Math.max(...rowAbs)
const pass1Bound = 128 * maxRowAbs
const pass2AccumBound = pass1Bound * maxRowAbs
const pass2Q16Bound = Math.ceil(pass2AccumBound / 65536 + 0.5)
const signedFits = (bits, bound) => bound <= 2 ** (bits - 1) - 1

function fixedTransform(samples) {
  const t = Array.from({ length: 8 }, (_, v) => Array.from({ length: 8 }, (_, x) => {
    let sum = 0
    for (let y = 0; y < 8; y++) sum += samples[y * 8 + x] * q15[v][y]
    return sum
  }))
  return Array.from({ length: 64 }, (_, i) => {
    const v = i >> 3, u = i & 7
    let sum = 0
    for (let x = 0; x < 8; x++) sum += t[v][x] * q15[u][x]
    return roundDiv(sum, 65536)
  })
}

function exactTransform(samples) {
  const out = new Array(64)
  for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
    let sum = 0
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      sum += samples[y * 8 + x] * w[v][y] * w[u][x]
    }
    out[v * 8 + u] = sum / 4
  }
  return out
}

function quantRound(value, step) { return nround(value / step) }
let tested = 0
let maxAbsError = 0
let maxErrorCase = null
let quantMismatches = 0
let maxFixedAbs = 0
let maxQuantAbs = 0
let maxMismatchDistanceToHalfStep = 0
let exactHalfBoundaryMismatches = 0
const examples = []

function check(samples, label) {
  const fixed = fixedTransform(samples)
  const exact = exactTransform(samples)
  for (let i = 0; i < 64; i++) {
    const error = Math.abs(fixed[i] / 65536 - exact[i])
    if (error > maxAbsError) {
      maxAbsError = error
      maxErrorCase = { label, v: i >> 3, u: i & 7, fixedQ16: fixed[i], exact: exact[i] }
    }
    maxFixedAbs = Math.max(maxFixedAbs, Math.abs(fixed[i]))
    const step = qtable[i]
    const fq = roundDiv(fixed[i], step * 65536)
    const eq = quantRound(exact[i], step)
    maxQuantAbs = Math.max(maxQuantAbs, Math.abs(fq))
    if (fq !== eq) {
      quantMismatches++
      const scaled = Math.abs(exact[i] / step)
      const distanceToHalf = Math.abs((scaled - Math.floor(scaled)) - 0.5)
      maxMismatchDistanceToHalfStep = Math.max(maxMismatchDistanceToHalfStep, distanceToHalf)
      if (distanceToHalf < 1e-10) exactHalfBoundaryMismatches++
      if (examples.length < 8) examples.push({ label, v: i >> 3, u: i & 7, step, fixedQ16: fixed[i], exactCoefficient: exact[i], fixedQuant: fq, exactQuant: eq, exactDistanceToHalfStep: distanceToHalf })
    }
  }
  tested++
}

// Uniform blocks exhaust every legal sample value and check the DC-only family.
for (let p = 0; p <= 255; p++) check(Array(64).fill(p - 128), `uniform-${p}`)

// Every pixel position, with every legal 8-bit value against a neutral background.
for (let pos = 0; pos < 64; pos++) for (let p = 0; p <= 255; p++) {
  const a = Array(64).fill(0)
  a[pos] = p - 128
  check(a, `impulse-${pos}-${p}`)
}

// Deterministic pseudo-random full-range blocks; no external dependency or mutable seed.
let seed = 0x6d2b79f5
const random = () => {
  seed = (Math.imul(seed ^ (seed >>> 15), seed | 1) + 0x6d2b79f5) | 0
  seed ^= seed + Math.imul(seed ^ (seed >>> 7), seed | 61)
  return ((seed ^ (seed >>> 14)) >>> 0) & 255
}
for (let n = 0; n < 2048; n++) check(Array.from({ length: 64 }, () => random() - 128), `random-${n}`)

const result = {
  profile_id: profile.profile_id,
  method: 'independent direct cosine-matrix double reference vs declared two-pass integer Q15/Q16 pipeline',
  corpus: {
    uniform_blocks: 256,
    single_pixel_impulse_blocks: 64 * 256,
    seeded_random_blocks: 2048,
    total_blocks: tested,
    total_coefficients: tested * 64,
  },
  matrix: {
    max_abs_coefficient_delta_from_recomputed_q15: Math.max(0, ...q15Diffs.map((x) => Math.abs(x.delta))),
    coefficient_differences: q15Diffs,
    row_abs_sums_q15: rowAbs,
    declared_row_abs_sums_match: JSON.stringify(rowAbs) === JSON.stringify(profile.row_absolute_sums_q15),
  },
  bounds: {
    first_pass_abs_bound: pass1Bound,
    first_pass_27bit_fits: signedFits(27, pass1Bound),
    second_pass_accumulator_abs_bound: pass2AccumBound,
    second_pass_accumulator_44bit_fits: signedFits(44, pass2AccumBound),
    rounded_second_pass_q16_abs_bound: pass2Q16Bound,
    second_pass_q16_28bit_fits: signedFits(28, pass2Q16Bound),
  },
  comparison: {
    max_abs_unquantized_error: maxAbsError,
    max_error_case: maxErrorCase,
    quantized_coefficient_mismatches_vs_exact_math: quantMismatches,
    mismatches_on_exact_half_step: exactHalfBoundaryMismatches,
    maximum_exact_distance_to_half_step_among_mismatches: maxMismatchDistanceToHalfStep,
    mismatch_examples: examples,
    max_abs_observed_fixed_q16: maxFixedAbs,
    max_abs_observed_quantized_coefficient: maxQuantAbs,
  },
  interpretation: 'Finite deterministic evidence only; this is not exhaustive over all 256^64 blocks, not an ISO conformance result, and does not prove the claimed all-input coefficient/category bounds.',
}

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
