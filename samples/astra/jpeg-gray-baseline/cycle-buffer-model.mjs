import fs from 'node:fs';

const root = new URL('./', import.meta.url);
const perf = JSON.parse(fs.readFileSync(new URL('throughput-model.json', root), 'utf8'));
const resources = JSON.parse(fs.readFileSync(new URL('resource-table.json', root), 'utf8'));
const flat = resources.hierarchy.flatMap((group) => group.items);
const find = (id) => flat.find((item) => item.id === id);

const width = perf.target.width;
const height = perf.target.height;
const pixelsTotal = width * height;
const blocksPerStripe = width / 8;
const stripesPerFrame = height / 8;
const blocksTotal = blocksPerStripe * stripesPerFrame;
const pixelsPerStripe = width * 8;
const tileDepth = find('block_tile_buffer').count;
const coeffDepth = find('coefficient_buffer').count;
const outputDepthWords = find('output_fifo').depth;
const bytesPerBlock = perf.conservative_output_bound.maximum_stuffed_bytes_per_block;
const outWordsPerBlock = Math.ceil(bytesPerBlock / 4);
const gatherCyclesPerBlock = perf.stage_budget_cycles_per_block.stripe_gather;
const transformCyclesPerBlock = perf.stage_budget_cycles_per_block.transform_and_quantize;
const entropyComputeCyclesPerBlock = perf.stage_budget_cycles_per_block.entropy_symbol_service;
const clockHz = perf.clock_hz;
const targetPixelRate = perf.target.pixel_rate_per_second;
const targetFrameCycles = clockHz / perf.target.frames_per_second;

function runScenario(name, { inputPixelsPerCycle, readyAt, maxCycles = 7_000_000 }) {
  const banks = Array.from({ length: 2 }, () => ({ state: 'free', fill: 0, stripeNo: -1, blocksRead: 0 }));
  const outputFifo = new Uint8Array(outputDepthWords);
  let outputHead = 0, outputTail = 0, outputWords = 0;
  let sourceCredit = 0;
  let acceptedPixels = 0;
  let inputStallCycles = 0;
  let outputStallCycles = 0;
  let fullFifoBackpressureCycles = 0;
  let stripeRead = null;
  let nextStripeNo = 0;
  let readBlockCycles = 0;
  let tileSlotsUsed = 0;
  let tileReady = 0;
  let transform = null;
  let coeffSlotsUsed = 0;
  let coeffReady = 0;
  let entropy = null;
  let completedBlocks = 0;
  let outputBytes = 0;
  let maxOutputWords = 0;
  let maxTileSlots = 0;
  let maxCoeffSlots = 0;
  let maxOccupiedStripeBanks = 0;
  let cycles = 0;

  function pushOutputWord(validBytes) {
    if (outputWords >= outputDepthWords) return false;
    outputFifo[outputTail] = validBytes;
    outputTail = (outputTail + 1) % outputDepthWords;
    outputWords++;
    maxOutputWords = Math.max(maxOutputWords, outputWords);
    return true;
  }

  for (; cycles < maxCycles; cycles++) {
    const outReady = readyAt(cycles);
    if (!outReady) outputStallCycles++;
    if (outReady && outputWords > 0) {
      outputBytes += outputFifo[outputHead];
      outputHead = (outputHead + 1) % outputDepthWords;
      outputWords--;
    }

    const eligibleBlocks = (bank) => Math.min(blocksPerStripe,
      Math.max(0, Math.floor((bank.fill - 7 * width) / 8)));
    if (stripeRead === null) {
      const next = banks
        .map((b, i) => ({ ...b, index: i }))
        .filter((b) => b.state !== 'free' && b.blocksRead < eligibleBlocks(b))
        .sort((a, b) => a.stripeNo - b.stripeNo)[0];
      if (next && tileSlotsUsed < tileDepth) {
        stripeRead = next.index;
        readBlockCycles = gatherCyclesPerBlock;
        tileSlotsUsed++;
      }
    } else if (readBlockCycles === 0) {
      const bank = banks[stripeRead];
      if (tileSlotsUsed < tileDepth && bank.blocksRead < eligibleBlocks(bank)) {
        tileSlotsUsed++;
        readBlockCycles = gatherCyclesPerBlock;
      } else {
        stripeRead = null;
      }
    }
    if (stripeRead !== null && readBlockCycles > 0) {
      readBlockCycles--;
      if (readBlockCycles === 0) {
        tileReady++;
        const bank = banks[stripeRead];
        bank.blocksRead++;
        if (bank.blocksRead === blocksPerStripe && bank.fill === pixelsPerStripe) {
          bank.state = 'free';
          bank.fill = 0;
          bank.stripeNo = -1;
          bank.blocksRead = 0;
          stripeRead = null;
        }
      }
    }

    if (transform === null && tileReady > 0) {
      tileReady--;
      transform = transformCyclesPerBlock;
    }
    if (transform !== null && transform > 0) transform--;
    if (transform === 0 && coeffSlotsUsed < coeffDepth) {
      coeffSlotsUsed++;
      coeffReady++;
      tileSlotsUsed--;
      transform = null;
    }

    if (!entropy && coeffReady > 0) {
      coeffReady--;
      entropy = { computeLeft: entropyComputeCyclesPerBlock, bytesLeft: bytesPerBlock, wordsLeft: outWordsPerBlock };
    }
    if (entropy) {
      const payloadCanAdvance = entropy.bytesLeft > 0 && outputWords < outputDepthWords;
      const computeCanAdvance = entropy.bytesLeft === 0 || outputWords < outputDepthWords;
      if (entropy.bytesLeft > 0 && outputWords >= outputDepthWords) fullFifoBackpressureCycles++;
      if (computeCanAdvance && entropy.computeLeft > 0) entropy.computeLeft--;
      if (payloadCanAdvance && entropy.wordsLeft > 0) {
        const validBytes = Math.min(4, entropy.bytesLeft);
        if (pushOutputWord(validBytes)) {
          entropy.bytesLeft -= validBytes;
          entropy.wordsLeft--;
        }
      }
      if (entropy.computeLeft === 0 && entropy.bytesLeft === 0) {
        entropy = null;
        coeffSlotsUsed--;
        completedBlocks++;
      }
    }

    // Raster input fills one 8-row stripe bank at a time. A full bank is held
    // until its complete set of 8x8 tiles has been gathered.
    // One pending ready/valid beat is held stable during backpressure; preserve
    // only the fractional phase and do not accrue an unbounded source queue.
    if (sourceCredit < 1) sourceCredit += inputPixelsPerCycle(cycles);
    const pendingPixel = sourceCredit >= 1 && acceptedPixels < pixelsTotal;
    let writeBank = banks.find((b) => b.state === 'filling');
    if (!writeBank && pendingPixel) {
      writeBank = banks.find((b) => b.state === 'free');
      if (writeBank) {
        writeBank.state = 'filling';
        writeBank.stripeNo = nextStripeNo++;
      }
    }
    if (pendingPixel && writeBank) {
      writeBank.fill++;
      sourceCredit--;
      acceptedPixels++;
      if (writeBank.fill === pixelsPerStripe) {
        writeBank.state = 'full';
        if (writeBank.blocksRead === blocksPerStripe) {
          writeBank.state = 'free';
          writeBank.fill = 0;
          writeBank.stripeNo = -1;
          writeBank.blocksRead = 0;
        }
      }
    } else if (pendingPixel) {
      inputStallCycles++;
    }

    maxTileSlots = Math.max(maxTileSlots, tileSlotsUsed);
    maxCoeffSlots = Math.max(maxCoeffSlots, coeffSlotsUsed);
    maxOccupiedStripeBanks = Math.max(maxOccupiedStripeBanks, banks.filter((b) => b.state !== 'free').length);
    if (acceptedPixels === pixelsTotal && completedBlocks === blocksTotal && outputWords === 0 && !entropy && !transform) {
      cycles++;
      break;
    }
  }

  const acceptedRate = cycles ? acceptedPixels / cycles : 0;
  return {
    scenario: name,
    status: acceptedPixels === pixelsTotal && completedBlocks === blocksTotal && outputWords === 0 ? 'FRAME_DRAINED' : 'CYCLE_LIMIT_OR_INCOMPLETE',
    cycles,
    target_frame_cycle_budget: Number(targetFrameCycles.toFixed(3)),
    cycles_over_target_budget: Number((cycles - targetFrameCycles).toFixed(3)),
    modeled_frame_rate_fps: Number((clockHz / cycles).toFixed(4)),
    meets_60fps_frame_completion: cycles <= targetFrameCycles,
    accepted_pixels: acceptedPixels,
    expected_pixels: pixelsTotal,
    completed_blocks: completedBlocks,
    expected_blocks: blocksTotal,
    scan_bytes_drained: outputBytes,
    expected_scan_bytes: blocksTotal * bytesPerBlock,
    input_stall_cycles: inputStallCycles,
    output_not_ready_cycles: outputStallCycles,
    full_fifo_backpressure_cycles: fullFifoBackpressureCycles,
    accepted_pixels_per_cycle: Number(acceptedRate.toFixed(6)),
    average_input_cycles_per_block: Number((cycles / Math.max(1, completedBlocks)).toFixed(3)),
    max_tile_slots_used: maxTileSlots,
    max_coefficient_slots_used: maxCoeffSlots,
    max_output_fifo_words: maxOutputWords,
    output_fifo_capacity_words: outputDepthWords,
    max_occupied_stripe_banks: maxOccupiedStripeBanks,
    ending_ownership_state: {
      tile_slots_used: tileSlotsUsed,
      tile_ready_queue: tileReady,
      transform_remaining: transform,
      coefficient_slots_used: coeffSlotsUsed,
      coefficient_ready_queue: coeffReady,
      entropy_active: entropy !== null,
      active_stripe_read_bank: stripeRead,
      stripe_banks: banks.map(({ state, fill, stripeNo, blocksRead }) => ({ state, fill, stripeNo, blocksRead })),
    },
    stripe_bank_count: banks.length,
    model_scope: 'cycle-stepped service/ownership abstraction; not RTL, formal proof, or JPEG entropy simulation'
  };
}

const scenarios = [
  runScenario('target-input/output-always-ready', {
    inputPixelsPerCycle: () => targetPixelRate / clockHz,
    readyAt: () => true,
  }),
  runScenario('target-input/output-85-percent-ready', {
    inputPixelsPerCycle: () => targetPixelRate / clockHz,
    readyAt: (cycle) => cycle % 20 < 17,
  }),
  runScenario('target-input/output-75-percent-ready', {
    inputPixelsPerCycle: () => targetPixelRate / clockHz,
    readyAt: (cycle) => cycle % 20 < 15,
  }),
  runScenario('peak-input/output-always-ready', {
    inputPixelsPerCycle: () => 1,
    readyAt: () => true,
  }),
];

const result = {
  status: 'CYCLE_STEPPED_ANALYTICAL_RESOURCE_MODEL',
  assumptions: {
    input_target_rate_pixels_per_cycle: targetPixelRate / clockHz,
    stripe_gather_cycles_per_block: gatherCyclesPerBlock,
    transform_and_quantize_cycles_per_block: transformCyclesPerBlock,
    entropy_compute_cycles_per_block: entropyComputeCyclesPerBlock,
    conservative_scan_bytes_per_block: bytesPerBlock,
    output_fifo_words: outputDepthWords,
    fifo_word_bytes: 4,
    stripe_pixels_per_bank: pixelsPerStripe,
    stripe_block_count: blocksPerStripe,
    full_frame_stripe_count: stripesPerFrame,
    notes: [
      'One block payload is modeled at the conservative 418-byte envelope, not from legal Huffman output.',
      'The entropy compute stage and byte serialization overlap; the serializer emits at most one 32-bit word per cycle.',
      'The 70-cycle compute budget and all buffer capacities are proposals from the resource and throughput tables.',
      'Markers, exact SRAM ports, partial-word lane order, FDCT pipeline drain, and exact handshakes are not modeled.'
    ]
  },
  scenarios
};
const serialized = JSON.stringify(result, null, 2) + '\n';
fs.writeFileSync(new URL('cycle-buffer-model-results.json', root), serialized);
console.log(serialized);
