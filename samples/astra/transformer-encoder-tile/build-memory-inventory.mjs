import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = JSON.parse(fs.readFileSync(path.join(here, 'resource-inventory.json'), 'utf8'))
const bytesPerKiB = 1024
const wordBits = source.memory_model.general_port_width_bits
assert.equal(wordBits, 128, 'this fixture contract expects 128-bit macro ports')
const partitions = [
  ['input_residual_pingpong', 'input_residual', 2],
  ['head0_qkv', 'head0_qkv', 3],
  ['head1_qkv', 'head1_qkv', 3],
  ['score_rows', 'score_head', 4],
  ['probability', 'probability_head', 2],
  ['per_head_context', 'context_head', 2],
  ['merged_context', 'merged_context', 1],
  ['ffn_hidden', 'ffn_hidden', 4],
  ['output', 'output', 1],
  ['weight_pingpong', 'weight_tile_pingpong', 2],
  ['layernorm_parameters', 'layernorm_parameter', 4],
]
const macros = []
for (const [bucket, prefix, count] of partitions) {
  const totalKiB = source.scratchpad_kib[bucket]
  assert(Number.isInteger(totalKiB) && totalKiB > 0, `invalid capacity ${bucket}`)
  const bucketBytes = totalKiB * bytesPerKiB
  assert.equal(bucketBytes % count, 0, `${bucket} capacity not evenly partitioned`)
  const capacityBytes = bucketBytes / count
  assert.equal(capacityBytes * 8 % wordBits, 0, `${bucket} capacity is not word aligned`)
  for (let index = 0; index < count; index++) {
    macros.push({
      id: `${prefix}_${index}`,
      capacity_bucket: bucket,
      capacity_bytes: capacityBytes,
      capacity_kib: capacityBytes / bytesPerKiB,
      read_port_width_bits: wordBits,
      write_port_width_bits: wordBits,
      ports: '1R1W',
      depth_words_per_port: capacityBytes * 8 / wordBits,
      access_semantics: 'serialized DMA/compute ownership; timing and simultaneous read/write behavior unspecified',
    })
  }
}
const totalBytes = macros.reduce((sum, macro) => sum + macro.capacity_bytes, 0)
assert.equal(macros.length, 28)
assert.equal(totalBytes, source.scratchpad_kib.total * bytesPerKiB)
const result = {
  schema_version: '0.1',
  status: 'synthetic capacity partition; port timing and macro implementation not verified',
  design_contract: 'Transformer encoder tile resource-inventory.json',
  total_capacity_kib: totalBytes / bytesPerKiB,
  macro_count: macros.length,
  common_port_width_bits: wordBits,
  ports_per_macro: '1R1W',
  macros,
  limitations: [
    'Macro count and partitioning are explicit fixture assumptions, not an RTL macro map.',
    'The 128-bit word is used for score rows and packed probability/parameter banks as specified; no claim is made that this is the optimal physical organization.',
    'Read/write collision semantics, SRAM latency, bandwidth sufficiency and physical macro dimensions remain unknown.',
  ],
}
fs.writeFileSync(path.join(here, 'memory-macro-inventory.json'), `${JSON.stringify(result, null, 2)}\n`)
console.log(JSON.stringify({ output: 'memory-macro-inventory.json', macros: macros.length, total_capacity_kib: totalBytes / bytesPerKiB, depths_by_kib: Object.fromEntries([...new Set(macros.map(m => m.capacity_kib))].sort((a,b)=>a-b).map(kib => [kib, macros.find(m => m.capacity_kib === kib).depth_words_per_port])) }, null, 2))
