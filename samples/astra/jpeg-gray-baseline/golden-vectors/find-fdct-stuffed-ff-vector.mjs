import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const outDir = new URL('./', import.meta.url);
const profile = JSON.parse(fs.readFileSync(new URL('marker-profile.json', root), 'utf8'));
const fdct = JSON.parse(fs.readFileSync(new URL('fdct-profile.json', root), 'utf8'));

function canonicalCodes(table, symbols) {
  const codes = new Map();
  let code = 0;
  let at = 0;
  for (let length = 1; length <= 16; length++) {
    for (let i = 0; i < table.bits_by_code_length_1_to_16[length - 1]; i++) {
      codes.set(symbols[at++], code.toString(2).padStart(length, '0'));
      code++;
    }
    code <<= 1;
  }
  if (at !== symbols.length) throw new Error('Huffman count/symbol mismatch');
  return codes;
}

const dcCodes = canonicalCodes(profile.dc_huffman, profile.dc_huffman.symbols_in_canonical_order);
const acSymbols = profile.ac_huffman.symbols_in_canonical_order_hex.map((v) => Number.parseInt(v, 16));
const acCodes = canonicalCodes(profile.ac_huffman, acSymbols);
const q15 = fdct.weight_matrix_q15;
const zigzag = profile.quantization.zigzag_natural_indices;
const quant = profile.quantization.natural_order_8x8;

function roundAway(n, d) {
  return Math.sign(n) * Math.floor((Math.abs(n) + Math.floor(d / 2)) / d);
}

function transformAndQuantize(pixels) {
  const first = Array.from({ length: 8 }, () => Array(8).fill(0));
  for (let k = 0; k < 8; k++) for (let x = 0; x < 8; x++) {
    let sum = 0;
    for (let y = 0; y < 8; y++) sum += (pixels[y * 8 + x] - 128) * q15[k][y];
    first[k][x] = sum;
  }
  const natural = Array(64).fill(0);
  for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
    let acc = 0;
    for (let x = 0; x < 8; x++) acc += first[v][x] * q15[u][x];
    const fQ16 = roundAway(acc, 65536);
    natural[v * 8 + u] = roundAway(fQ16, quant[v * 8 + u] * 65536);
  }
  return zigzag.map((index) => natural[index]);
}

function category(value) {
  return value === 0 ? 0 : Math.floor(Math.log2(Math.abs(value))) + 1;
}

function amplitude(value, size) {
  if (size === 0) return '';
  const encoded = value >= 0 ? value : (1 << size) - 1 + value;
  return encoded.toString(2).padStart(size, '0');
}

function encodeBlock(coefficients) {
  const parts = [];
  const dcSize = category(coefficients[0]);
  if (dcSize > 11) throw new Error('DC category exceeds baseline limit');
  parts.push(dcCodes.get(dcSize), amplitude(coefficients[0], dcSize));
  let run = 0;
  for (let i = 1; i < 64; i++) {
    const value = coefficients[i];
    if (value === 0) {
      run++;
      continue;
    }
    while (run >= 16) {
      parts.push(acCodes.get(0xf0));
      run -= 16;
    }
    const size = category(value);
    if (size > 10) throw new Error(`AC category exceeds baseline limit: ${size}`);
    const symbol = (run << 4) | size;
    if (!acCodes.has(symbol)) throw new Error(`Missing AC symbol 0x${symbol.toString(16)}`);
    parts.push(acCodes.get(symbol), amplitude(value, size));
    run = 0;
  }
  if (run) parts.push(acCodes.get(0));
  const bits = parts.join('');
  const padded = bits + '1'.repeat((8 - bits.length % 8) % 8);
  const bytes = [];
  for (let i = 0; i < padded.length; i += 8) bytes.push(Number.parseInt(padded.slice(i, i + 8), 2));
  return { bits, bytes };
}

function stuff(bytes) {
  const result = [];
  for (const byte of bytes) {
    result.push(byte);
    if (byte === 0xff) result.push(0x00);
  }
  return result;
}

function segment(marker, payload) {
  const length = payload.length + 2;
  return Buffer.from([0xff, marker, length >> 8, length & 0xff, ...payload]);
}

const q = profile.quantization;
const dc = profile.dc_huffman;
const ac = profile.ac_huffman;
const dqt = segment(0xdb, [q.table_id, ...q.dqt_payload_values_zigzag]);
const sof0 = segment(0xc0, [8, 0, 8, 0, 8, 1, 1, 0x11, 0]);
const dht = segment(0xc4, [
  0x00, ...dc.bits_by_code_length_1_to_16, ...dc.symbols_in_canonical_order,
  0x10, ...ac.bits_by_code_length_1_to_16, ...acSymbols,
]);
const sos = segment(0xda, [1, 1, 0x00, 0, 63, 0]);

let state = 0x51f15eed;
function randomByte() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state >>> 24;
}

let found;
for (let attempt = 1; attempt <= 100000; attempt++) {
  const pixels = Array.from({ length: 64 }, randomByte);
  const coefficients = transformAndQuantize(pixels);
  const encoded = encodeBlock(coefficients);
  if (!encoded.bytes.includes(0xff)) continue;
  found = { attempt, pixels, coefficients, ...encoded, stuffedBytes: stuff(encoded.bytes) };
  break;
}
if (!found) throw new Error('No FDCT-reachable FF byte found in the deterministic search budget');

const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]), dqt, sof0, dht, sos, Buffer.from(found.stuffedBytes), Buffer.from([0xff, 0xd9]),
]);
const imagePath = new URL('JG-T04-FDCT-reachable-ff-stuffed-8x8.jpg', outDir);
const detailsPath = new URL('JG-T04-FDCT-reachable-ff-stuffed-8x8.json', outDir);
fs.writeFileSync(imagePath, jpeg);
const details = {
  status: 'FIXED_POINT_REFERENCE_INPUT_VECTOR',
  source: 'one 8x8 sample block transformed and quantized by the declared Q15 proposal, then encoded with selected Annex K example tables; not hardware output',
  deterministic_search: { seed: '0x51F15EED', attempt: found.attempt },
  input_pixels_row_major: found.pixels,
  quantized_coefficients_zigzag: found.coefficients,
  entropy_bits_before_padding: found.bits,
  entropy_bytes_unstuffed_hex: Buffer.from(found.bytes).toString('hex').toUpperCase(),
  entropy_bytes_stuffed_hex: Buffer.from(found.stuffedBytes).toString('hex').toUpperCase(),
  ff_byte_count: found.bytes.filter((v) => v === 0xff).length,
  ff00_pair_count: found.stuffedBytes.reduce((n, v, i, a) => n + (v === 0xff && a[i + 1] === 0 ? 1 : 0), 0),
  jpeg_bytes: jpeg.length,
  limitations: [
    'The transform is the proposal model, not an implemented encoder.',
    'This single block demonstrates that the fixed-point reference path can reach an FF entropy byte for this input; it is not a normative T.83 compliance test.',
    'Pillow decoding confirms codestream syntax only and does not validate exact reconstructed samples or hardware behavior.'
  ]
};
fs.writeFileSync(detailsPath, JSON.stringify(details, null, 2) + '\n');
console.log(JSON.stringify(details, null, 2));
