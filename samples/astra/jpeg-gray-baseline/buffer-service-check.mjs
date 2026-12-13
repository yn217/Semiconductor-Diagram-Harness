import fs from 'node:fs';

const model = JSON.parse(fs.readFileSync(new URL('./throughput-model.json', import.meta.url), 'utf8'));
const resources = JSON.parse(fs.readFileSync(new URL('./resource-table.json', import.meta.url), 'utf8'));
const outputFifo = resources.hierarchy.flatMap((group) => group.items).find((item) => item.id === 'output_fifo');
const cycles = model.clock_hz / model.target.block_rate_per_second;
const bytesPerBlock = model.conservative_output_bound.maximum_stuffed_bytes_per_block;
const outBytesPerCycle = 4;
const outputCycles = bytesPerBlock / outBytesPerCycle;
const entropyCycles = model.stage_budget_cycles_per_block.entropy_symbol_service;
const blocksPerFrame = model.target.blocks_8x8_per_frame;
const targetFramesPerSecond = model.target.frames_per_second;
const result = {
  status: 'analytical-service-rate-check-not-cycle-simulation',
  source_model: 'throughput-model.json',
  target_cycles_per_block: cycles,
  entropy_service_cycles_per_block: entropyCycles,
  output_service_cycles_per_block_at_stated_worst_case: outputCycles,
  output_fifo_data_capacity_bytes: (outputFifo.width_bits - 4) / 8 * outputFifo.depth,
  one_block_envelope_fits_output_fifo: (outputFifo.width_bits - 4) / 8 * outputFifo.depth >= bytesPerBlock,
  fifo_bytes_remaining_after_one_block_envelope: (outputFifo.width_bits - 4) / 8 * outputFifo.depth - bytesPerBlock,
  effective_worst_case_pipeline_interval_cycles: Math.max(entropyCycles, outputCycles),
  target_utilization_at_stated_worst_case: Math.max(entropyCycles, outputCycles) / cycles,
  target_frame_rate_supported_by_stated_worst_case: model.clock_hz / Math.max(entropyCycles, outputCycles) / blocksPerFrame,
  required_frame_rate: targetFramesPerSecond,
  bounded_fifo_needed_for_one_block_entropy_burst_bytes: bytesPerBlock,
  conclusion: 'The claimed 70-cycle steady-state interval omits the downstream 4-byte output service. Under the model\'s deliberately conservative 418-byte/block envelope, output service takes 104.5 cycles/block and is the limiting stage. That still supports the 128.6-cycle target interval analytically, but increases estimated utilization from 0.544 to about 0.812. One block fits the proposed output FIFO, but this does not establish attainable worst-case bitstreams, multi-block burst sufficiency under stalls, or cycle-accurate ownership.',
  assumptions: [
    'One completed block contributes no more than the stated 418-byte conservative envelope.',
    'Output accepts four bytes every cycle with ready continuously asserted.',
    'Service stages are modeled as pipelined block intervals; marker overhead and arbitration are not simulated.'
  ]
};
console.log(JSON.stringify(result, null, 2));
