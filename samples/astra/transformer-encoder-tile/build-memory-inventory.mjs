import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = JSON.parse(fs.readFileSync(path.join(here, 'resource-inventory.json'), 'utf8'))
const operationsBytes = fs.readFileSync(path.join(here, 'operations.json'))
const operations = JSON.parse(operationsBytes)
const bytesPerKiB = 1024
const wordBits = source.memory_model.general_port_width_bits
assert.equal(wordBits, 128, 'this fixture contract expects 128-bit macro ports')
const partitions = [
  { bucket: 'input_residual_pingpong', macros: [
    { id: 'input_residual_ping', logical_role: 'current input / residual working bank A' },
    { id: 'input_residual_pong', logical_role: 'current input / residual working bank B' },
  ] },
  { bucket: 'head0_qkv', macros: ['q', 'k', 'v'].map((tensor) => ({ id: `head0_${tensor}`, logical_role: `head 0 ${tensor.toUpperCase()} matrix / 64 x 64 INT16` })) },
  { bucket: 'head1_qkv', macros: ['q', 'k', 'v'].map((tensor) => ({ id: `head1_${tensor}`, logical_role: `head 1 ${tensor.toUpperCase()} matrix / 64 x 64 INT16` })) },
  { bucket: 'score_rows', macros: [0, 1].flatMap((head) => ['lo', 'hi'].map((stripe) => ({
    id: `score_head${head}_${stripe}`,
    logical_role: `head ${head} score-row tile, ${stripe === 'lo' ? 'indices 0..31' : 'indices 32..63'}; 32 signed INT16 scores per query row`,
    head_index: head,
    stripe,
  }))) },
  { bucket: 'probability', macros: [0, 1].map((head) => ({ id: `probability_head${head}`, logical_role: `head ${head} full probability matrix / 64 x 64 unsigned Q1.15`, head_index: head })) },
  { bucket: 'per_head_context', macros: [0, 1].map((head) => ({ id: `context_head${head}`, logical_role: `head ${head} context matrix / 64 x 64 INT16`, head_index: head })) },
  { bucket: 'merged_context', macros: [{ id: 'merged_context', logical_role: 'concatenated context / 64 x 128 INT16' }] },
  { bucket: 'ffn_hidden', macros: [0, 1, 2, 3].map((stripe) => ({ id: `ffn_hidden_feature${stripe}`, logical_role: `FFN hidden activations / 64 tokens x 128-feature stripe ${stripe} of 4`, stripe })) },
  { bucket: 'output', macros: [{ id: 'encoder_output', logical_role: 'encoder output / 64 x 128 INT16' }] },
  { bucket: 'weight_pingpong', macros: [0, 1].map((bank) => ({ id: `weight_tile_${bank === 0 ? 'ping' : 'pong'}`, logical_role: `DMA/compute weight-tile staging bank ${bank === 0 ? 'ping' : 'pong'}; tile shape not fixed` })) },
  { bucket: 'layernorm_parameters', macros: [0, 1].flatMap((stage) => ['gamma', 'beta'].map((parameter) => ({ id: `layernorm${stage}_${parameter}`, logical_role: `LayerNorm call site ${stage} ${parameter} / 128 INT16 values`, stage, parameter }))) },
]
const macros = []
for (const { bucket, macros: members } of partitions) {
  const totalKiB = source.scratchpad_kib[bucket]
  assert(Number.isInteger(totalKiB) && totalKiB > 0, `invalid capacity ${bucket}`)
  const bucketBytes = totalKiB * bytesPerKiB
  assert.equal(bucketBytes % members.length, 0, `${bucket} capacity not evenly partitioned`)
  const capacityBytes = bucketBytes / members.length
  assert.equal(capacityBytes * 8 % wordBits, 0, `${bucket} capacity is not word aligned`)
  for (const member of members) {
    macros.push({
      ...member,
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
const scoreBytesPerHead = macros.filter(m => m.capacity_bucket === 'score_rows' && m.head_index === 0).reduce((sum,m)=>sum+m.capacity_bytes,0)
const scoreRowBytes = source.design_point.sequence * 2
const scoreRowsPerHead = scoreBytesPerHead / scoreRowBytes
const operationIds = operations.operations.map((op) => op.id)
assert.equal(new Set(operationIds).size, operationIds.length, 'operation IDs must be unique')
assert.deepEqual(operationIds, [
  'ProjectQKV', 'AttentionHead0', 'AttentionHead1', 'AttentionOutputAndNorm',
  'FFNExpandAndContract', 'FinalResidualAndNorm', 'DmaBackpressure',
], 'operation contract IDs/order changed')
assert(operations.shared_resource_exclusion.includes('matrix_engine'))
assert(operations.shared_resource_exclusion.includes('layernorm_engine'))
assert.equal(source.shared_resources.matrix_engine, 1)
assert.equal(source.shared_resources.softmax_engines, 2)
assert.equal(source.shared_resources.layernorm_engines, 1)
for (const head of [0, 1]) {
  const op = operations.operations.find((item) => item.id === `AttentionHead${head}`)
  assert(op, `missing AttentionHead${head}`)
  assert.deepEqual(op.row_schedule, {
    query_rows: source.design_point.sequence,
    score_buffer_rows_per_head: scoreRowsPerHead,
    retire_before_reuse: true,
    full_score_matrix_buffered: false,
  }, `AttentionHead${head} score-tile schedule does not match capacity`)
  assert.equal(op.engine, `matrix_engine then softmax_head${head}`)
}
const operationById = Object.fromEntries(operations.operations.map((op) => [op.id, op]))
assert.deepEqual(operationById.ProjectQKV.steps, ['fetch_weight_tile', 'read_input_x', 'project_q', 'write_q_banks', 'project_k', 'write_k_banks', 'project_v', 'write_v_banks'])
assert.deepEqual(operationById.AttentionOutputAndNorm.steps, ['concat_context_heads', 'wo_projection', 'residual_add_x', 'layernorm_use_0'])
assert.deepEqual(operationById.FFNExpandAndContract.steps, ['w1_projection', 'store_hidden', 'relu', 'w2_projection'])
assert.deepEqual(operationById.FinalResidualAndNorm.steps, ['residual_add_post_attention_norm', 'layernorm_use_1', 'write_output'])
assert.equal(operationById.AttentionOutputAndNorm.engine, 'matrix_engine_then_layernorm_engine')
assert.equal(operationById.FinalResidualAndNorm.engine, 'matrix_engine_then_layernorm_engine')
assert.deepEqual(operationById.DmaBackpressure.trace_values, { queue_occupancy: 'UNKNOWN', outstanding_id: 'UNKNOWN', cycle: 'UNKNOWN' })
assert.equal(macros.length, 28)
assert.equal(totalBytes, source.scratchpad_kib.total * bytesPerKiB)
assert.equal(scoreRowsPerHead, 8, '2 KiB score capacity should buffer eight complete rows per head')
const result = {
  schema_version: '0.1',
  status: 'synthetic capacity partition; port timing and macro implementation not verified',
  design_contract: 'Transformer encoder tile resource-inventory.json',
  source_hashes: {
    resource_inventory_sha256: createHash('sha256').update(fs.readFileSync(path.join(here, 'resource-inventory.json'))).digest('hex'),
    operation_contract_sha256: createHash('sha256').update(operationsBytes).digest('hex'),
  },
  total_capacity_kib: totalBytes / bytesPerKiB,
  macro_count: macros.length,
  common_port_width_bits: wordBits,
  ports_per_macro: '1R1W',
  derived_buffer_contract: {
    score_rows_per_head: scoreRowsPerHead,
    score_entries_per_row: source.design_point.sequence,
    score_width_bits: 16,
    full_score_matrix_buffered: false,
    score_row_tile_ownership: 'one independent eight-row tile per attention head; overwrite requires prior row retirement',
  },
  macros,
  limitations: [
    'Macro count and partitioning are explicit fixture assumptions, not an RTL macro map.',
    'The two 512-byte score stripes per head together hold eight complete 64-entry INT16 rows. No full 64 x 64 score matrix is buffered; each head uses its 1 KiB score tile under sequencer ownership.',
    'The 128-bit word is used for score rows and packed probability/parameter banks as specified; no claim is made that this is the optimal physical organization.',
    'Read/write collision semantics, SRAM latency, bandwidth sufficiency and physical macro dimensions remain unknown.',
  ],
}
fs.writeFileSync(path.join(here, 'memory-macro-inventory.json'), `${JSON.stringify(result, null, 2)}\n`)
console.log(JSON.stringify({ output: 'memory-macro-inventory.json', macros: macros.length, total_capacity_kib: totalBytes / bytesPerKiB, depths_by_kib: Object.fromEntries([...new Set(macros.map(m => m.capacity_kib))].sort((a,b)=>a-b).map(kib => [kib, macros.find(m => m.capacity_kib === kib).depth_words_per_port])), score_tile_bytes_per_head: scoreBytesPerHead, score_rows_per_head: scoreRowsPerHead, operations_checked: operationIds.length }, null, 2))
