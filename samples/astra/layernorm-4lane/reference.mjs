import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const clamp16 = (n) => Math.max(-32768, Math.min(32767, n))
export function roundEven(n, d) {
  const neg = n < 0n, a = neg ? -n : n
  let q = a / d, r = a % d
  if (2n*r > d || (2n*r === d && q % 2n === 1n)) q++
  return Number(neg ? -q : q)
}
export function layerNorm(raw, gamma, beta) {
  if (raw.length !== 128 || gamma.length !== 128 || beta.length !== 128) throw new Error('expected 128 values per vector')
  const mean = roundEven(raw.reduce((a,x)=>a+BigInt(x),0n),128n)
  const squares = raw.reduce((a,x)=>{ const d=BigInt(x-mean); return a+d*d },0n)
  const variance = roundEven(squares,128n)
  const epsRaw = 1024
  const invstd = Math.round((2**20)/Math.sqrt(variance+epsRaw))
  const normalized = raw.map((x)=>roundEven(BigInt(x-mean)*BigInt(invstd),1024n))
  const output = normalized.map((x,i)=>clamp16(roundEven(BigInt(x)*BigInt(gamma[i]),1024n)+beta[i]))
  return { mean_raw:mean, variance_q20_raw:variance, epsilon_q20_raw:epsRaw, invstd_q10_raw:invstd, normalized_raw_q10:normalized, output_raw_q10:output }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ramp = Array.from({length:128},(_,i)=>i-64)
  const cases = [
    {id:'zero', x:Array(128).fill(0), gamma:Array(128).fill(1024), beta:Array(128).fill(0)},
    {id:'constant_offset', x:Array(128).fill(3072), gamma:Array(128).fill(1024), beta:Array(128).fill(-128)},
    {id:'signed_ramp', x:ramp, gamma:Array.from({length:128},(_,i)=>900+(i%9)*31), beta:Array.from({length:128},(_,i)=>i%7-3)},
    {id:'alternating_extremes', x:Array.from({length:128},(_,i)=>i%2?32767:-32768), gamma:Array(128).fill(1024), beta:Array(128).fill(0)},
  ].map((v)=>({id:v.id, input_sha256:null, ...v, expected:layerNorm(v.x,v.gamma,v.beta)}))
  const output = {status:'reference-model-only; not RTL golden', revision:'ln4x128-v1', cases}
  fs.writeFileSync(path.join(dir,'golden-vectors.json'),JSON.stringify(output,null,2)+'\n')
  console.log(JSON.stringify(cases.map(({id,expected})=>({id,mean:expected.mean_raw,variance:expected.variance_q20_raw,invstd:expected.invstd_q10_raw,output_count:expected.output_raw_q10.length})),null,2))
}
