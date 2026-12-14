import fs from 'node:fs'

const root = 'samples/astra/jpeg-gray-baseline'
const profile = JSON.parse(fs.readFileSync(`${root}/marker-profile.json`, 'utf8'))

function canonicalCodes(table, symbols) {
  const codes = new Map()
  let code = 0
  let at = 0
  for (let length = 1; length <= 16; length++) {
    const count = table.bits_by_code_length_1_to_16[length - 1]
    for (let i = 0; i < count; i++) {
      codes.set(symbols[at++], code.toString(2).padStart(length, '0'))
      code++
    }
    code <<= 1
  }
  if (at !== symbols.length) throw new Error('Huffman count/symbol mismatch')
  return codes
}

function segment(marker, payload) {
  const length = payload.length + 2
  if (length > 0xffff) throw new Error('JPEG segment too large')
  return Buffer.from([0xff, marker, length >> 8, length & 0xff, ...payload])
}

const q = profile.quantization
if (q.natural_order_8x8.length !== 64 || q.zigzag_natural_indices.length !== 64) {
  throw new Error('Expected an 8x8 quantization matrix and zig-zag map')
}
const computedZigzag = q.zigzag_natural_indices.map((index) => q.natural_order_8x8[index])
if (JSON.stringify(computedZigzag) !== JSON.stringify(q.dqt_payload_values_zigzag)) {
  throw new Error('DQT zig-zag values do not match natural-order matrix')
}

const dcCodes = canonicalCodes(profile.dc_huffman, profile.dc_huffman.symbols_in_canonical_order)
const acSymbols = profile.ac_huffman.symbols_in_canonical_order_hex.map((value) => Number.parseInt(value, 16))
const acCodes = canonicalCodes(profile.ac_huffman, acSymbols)
for (const [symbol, expected] of Object.entries(profile.dc_huffman.expected_codes)) {
  const key = Number(symbol.replace('category_', ''))
  if (dcCodes.get(key) !== expected.bits) throw new Error(`DC code mismatch: ${symbol}`)
}
for (const [symbol, expected] of Object.entries(profile.ac_huffman.expected_codes)) {
  const key = Number.parseInt(symbol.slice(-2), 16)
  if (acCodes.get(key) !== expected.bits) throw new Error(`AC code mismatch: ${symbol}`)
}

const dcBits = dcCodes.get(0)
const eobBits = acCodes.get(0x00)
function packBits(bits) {
  let padded = bits
  while (padded.length % 8) padded += '1'
  const bytes = []
  for (let at = 0; at < padded.length; at += 8) {
    bytes.push(Number.parseInt(padded.slice(at, at + 8), 2))
  }
  return bytes
}
const scanBytesT01 = packBits(dcBits + eobBits)
const dcCategory1 = dcCodes.get(1)
const scanBytesT08 = packBits(dcCategory1 + '1' + eobBits)
const scanBytesT02 = packBits(dcBits + acCodes.get(0x01) + '1' + eobBits)
const scanBitsT02Zrl = dcBits + acCodes.get(0xf0) + acCodes.get(0x01) + '1' + eobBits
const scanBytesT02Zrl = packBits(scanBitsT02Zrl)
if (scanBytesT01.length !== 1 || scanBytesT01[0] !== 0x2b) throw new Error('Neutral block scan byte mismatch')
if (scanBytesT08.length !== 1 || scanBytesT08[0] !== 0x5a) throw new Error('Constant nonzero block scan byte mismatch')
if (scanBytesT02.length !== 2 || scanBytesT02[0] !== 0x0d || scanBytesT02[1] !== 0x7f) {
  throw new Error('Injected nonzero AC scan bytes mismatch')
}
if (scanBitsT02Zrl !== '00' + acCodes.get(0xf0) + '00' + '1' + eobBits) {
  throw new Error('Run-16 ZRL entropy symbol sequence mismatch')
}
if (Buffer.from(scanBytesT02Zrl).toString('hex').toUpperCase() !== '3FC9AF') {
  throw new Error('Run-16 ZRL reference byte vector mismatch')
}

const dqt = segment(0xdb, [q.table_id, ...q.dqt_payload_values_zigzag])
const sof0 = segment(0xc0, [8, 0, 8, 0, 8, 1, 1, 0x11, 0])
const dc = profile.dc_huffman
const ac = profile.ac_huffman
const dhtPayload = [
  0x00, ...dc.bits_by_code_length_1_to_16, ...dc.symbols_in_canonical_order,
  0x10, ...ac.bits_by_code_length_1_to_16, ...acSymbols,
]
const dht = segment(0xc4, dhtPayload)
const sos = segment(0xda, [1, 1, 0x00, 0, 63, 0])
function makeJpeg(scanBytes) {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]), dqt, sof0, dht, sos, Buffer.from(scanBytes),
    Buffer.from([0xff, 0xd9]),
  ])
}
const jpegT01 = makeJpeg(scanBytesT01)
const jpegT08 = makeJpeg(scanBytesT08)
const jpegT02 = makeJpeg(scanBytesT02)
const jpegT02Zrl = makeJpeg(scanBytesT02Zrl)
const fdct = JSON.parse(fs.readFileSync(`${root}/fdct-profile.json`, 'utf8'))
const constantFirstPass = 8 * 2 * fdct.weight_matrix_q15[0][0]
const constantSecondPass = 8 * constantFirstPass * fdct.weight_matrix_q15[0][0]
const constantDcQ16 = Math.floor(constantSecondPass / 65536 + 0.5)
const constantDcQuantized = Math.floor(constantDcQ16 / (16 * 65536) + 0.5)
if (constantDcQ16 !== fdct.known_vector.expected_dc_q16_approx || constantDcQuantized !== 1) {
  throw new Error('FDCT constant-block reference vector mismatch')
}

const out = `${root}/golden-vectors`
fs.writeFileSync(`${out}/JG-T01-neutral-8x8.jpg`, jpegT01)
fs.writeFileSync(`${out}/JG-T08-constant-130-8x8.jpg`, jpegT08)
fs.writeFileSync(`${out}/JG-T02-AC-plus1-injected-8x8.jpg`, jpegT02)
fs.writeFileSync(`${out}/JG-T02-ZRL-run16-8x8.jpg`, jpegT02Zrl)

function stuffEntropyBytes(bytes) {
  const stuffed = []
  for (const byte of bytes) {
    stuffed.push(byte)
    if (byte === 0xff) stuffed.push(0x00)
  }
  return stuffed
}
const syntheticStuffingInput = [0x12, 0xff, 0x34]
const syntheticStuffingOutput = stuffEntropyBytes(syntheticStuffingInput)
if (syntheticStuffingOutput.join(',') !== '18,255,0,52') throw new Error('Entropy FF stuffing mismatch')
function groupOutputBytes(bytes) {
  const words = []
  for (let at = 0; at < bytes.length; at += 4) {
    const lanes = bytes.slice(at, at + 4)
    words.push({
      lane_bytes_hex: Buffer.from(lanes).toString('hex').toUpperCase(),
      byte_enable: (1 << lanes.length) - 1,
    })
  }
  return words
}
const partialWordChecks = groupOutputBytes([0x11, 0x22, 0x33, 0x44, 0x55])
if (JSON.stringify(partialWordChecks) !== JSON.stringify([
  { lane_bytes_hex: '11223344', byte_enable: 0x0f },
  { lane_bytes_hex: '55', byte_enable: 0x01 },
])) throw new Error('Final partial word byte enable mismatch')
const result = {
  status: 'REFERENCE_VECTOR_GENERATED',
  generator: 'generate-JG-vectors.mjs; not hardware/harness output',
  profile_checks: {
    quant_entries: q.natural_order_8x8.length,
    zigzag_values_match_natural_table: true,
    dc_symbol_count: dc.symbols_in_canonical_order.length,
    ac_symbol_count: acSymbols.length,
    ac_code_count_sum: ac.bits_by_code_length_1_to_16.reduce((sum, count) => sum + count, 0),
    dc_category_0_code: dcBits,
    dc_category_1_code: dcCategory1,
    eob_code: eobBits,
    zrl_code: acCodes.get(0xf0),
    run0_size1_code: acCodes.get(0x01),
    injected_ac_scan_bits: 'DC0 + AC(0/1,+1) + EOB',
    zrl_run16_scan_bits: scanBitsT02Zrl,
    zrl_run16_scan_bytes_hex: Buffer.from(scanBytesT02Zrl).toString('hex').toUpperCase(),
    synthetic_entropy_stuffing_input_hex: Buffer.from(syntheticStuffingInput).toString('hex').toUpperCase(),
    synthetic_entropy_stuffing_output_hex: Buffer.from(syntheticStuffingOutput).toString('hex').toUpperCase(),
    final_partial_word_byte_enables_low_lane_first: partialWordChecks,
    constant_130_dc_q16: constantDcQ16,
    constant_130_quantized_dc: constantDcQuantized,
  },
  marker_lengths: {
    DQT: dqt.readUInt16BE(2),
    SOF0: sof0.readUInt16BE(2),
    DHT_both: dht.readUInt16BE(2),
    SOS: sos.readUInt16BE(2),
  },
  vectors: {
    JG_T01: { entropy_bytes_hex: Buffer.from(scanBytesT01).toString('hex').toUpperCase(), jpeg_bytes: jpegT01.length },
    JG_T08: { entropy_bytes_hex: Buffer.from(scanBytesT08).toString('hex').toUpperCase(), jpeg_bytes: jpegT08.length },
    JG_T02_INJECTED: { entropy_bytes_hex: Buffer.from(scanBytesT02).toString('hex').toUpperCase(), jpeg_bytes: jpegT02.length },
    JG_T02_ZRL_RUN16: { entropy_bytes_hex: Buffer.from(scanBytesT02Zrl).toString('hex').toUpperCase(), jpeg_bytes: jpegT02Zrl.length },
  },
}
fs.writeFileSync(`${out}/generator-profile-check.json`, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(result, null, 2))
