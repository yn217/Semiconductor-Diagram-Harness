import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const outDir = new URL('./', import.meta.url);
const profile = JSON.parse(fs.readFileSync(new URL('marker-profile.json', root), 'utf8'));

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
  let zeroRun = 0;
  for (let i = 1; i < 64; i++) {
    const value = coefficients[i];
    if (value === 0) {
      zeroRun++;
      continue;
    }
    while (zeroRun >= 16) {
      parts.push(acCodes.get(0xf0));
      zeroRun -= 16;
    }
    const size = category(value);
    if (size > 10) throw new Error(`AC category exceeds baseline limit: ${size}`);
    const symbol = (zeroRun << 4) | size;
    if (!acCodes.has(symbol)) throw new Error(`Missing AC symbol 0x${symbol.toString(16)}`);
    parts.push(acCodes.get(symbol), amplitude(value, size));
    zeroRun = 0;
  }
  if (zeroRun) parts.push(acCodes.get(0x00));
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
const dhtPayload = [
  0x00, ...dc.bits_by_code_length_1_to_16, ...dc.symbols_in_canonical_order,
  0x10, ...ac.bits_by_code_length_1_to_16, ...acSymbols,
];
const dht = segment(0xc4, dhtPayload);
const sos = segment(0xda, [1, 1, 0x00, 0, 63, 0]);

let state = 0x6d2b79f5;
function random() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state;
}

let found;
for (let attempt = 1; attempt <= 10000; attempt++) {
  const coefficients = new Array(64).fill(0);
  coefficients[0] = (random() % 2047) - 1023;
  for (let i = 1; i < 64; i++) {
    const selector = random() % 8;
    if (selector < 2) continue;
    const magnitude = (random() % 1023) + 1;
    coefficients[i] = selector % 2 ? magnitude : -magnitude;
  }
  const encoded = encodeBlock(coefficients);
  if (!encoded.bytes.includes(0xff)) continue;
  found = { attempt, coefficients, ...encoded, stuffedBytes: stuff(encoded.bytes) };
  break;
}
if (!found) throw new Error('No FF byte found in the deterministic search budget');

const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]), dqt, sof0, dht, sos, Buffer.from(found.stuffedBytes), Buffer.from([0xff, 0xd9]),
]);
const imagePath = new URL('JG-T04-entropy-ff-stuffed-8x8.jpg', outDir);
const detailsPath = new URL('JG-T04-entropy-ff-stuffed-8x8.json', outDir);
fs.writeFileSync(imagePath, jpeg);
const detail = {
  status: 'ENTROPY_INJECTION_REFERENCE_VECTOR',
  source: '64 quantized zig-zag coefficients injected at the entropy encoder input; not from FDCT/quantizer or hardware',
  selected_tables: { dc: 'T.81 Annex K.3 typical luminance example', ac: 'T.81 Annex K.5 typical luminance example' },
  deterministic_search: { seed: '0x6D2B79F5', attempt: found.attempt },
  quantized_coefficients_zigzag: found.coefficients,
  entropy_bits_before_padding: found.bits,
  entropy_bytes_unstuffed_hex: Buffer.from(found.bytes).toString('hex').toUpperCase(),
  entropy_bytes_stuffed_hex: Buffer.from(found.stuffedBytes).toString('hex').toUpperCase(),
  ff_byte_count: found.bytes.filter((v) => v === 0xff).length,
  ff00_pair_count: found.stuffedBytes.reduce((n, v, i, a) => n + (v === 0xff && a[i + 1] === 0 ? 1 : 0), 0),
  marker_segments: { dqt_length: dqt.readUInt16BE(2), sof0_length: sof0.readUInt16BE(2), dht_length: dht.readUInt16BE(2), sos_length: sos.readUInt16BE(2) },
  jpeg_bytes: jpeg.length,
  validation_scope: 'valid single-component baseline Huffman scan syntax; decoder confirmation required; not an input-domain FDCT vector',
};
fs.writeFileSync(detailsPath, JSON.stringify(detail, null, 2) + '\n');
console.log(JSON.stringify(detail, null, 2));
