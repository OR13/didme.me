// Experimental did:meme pixel format v1. All crypto runs in Web Crypto.
import GF from '@zxing/library/esm/core/common/reedsolomon/GenericGF.js';
import Encoder from '@zxing/library/esm/core/common/reedsolomon/ReedSolomonEncoder.js';
import Decoder from '@zxing/library/esm/core/common/reedsolomon/ReedSolomonDecoder.js';
const encoder = new Encoder(GF.QR_CODE_FIELD_256),
  decoder = new Decoder(GF.QR_CODE_FIELD_256);
const utf = new TextEncoder(),
  domain = utf.encode('did:meme/studio/v1');
export const kinds = [
  'Message',
  'Public key',
  'Signature',
  'Ciphertext',
  'Binary',
  'File'
];
// Both grids use the same RS(255,191) code. Keep the original frame for small images.
const capacity = (words) => words * 191 - 16 - 12 - 3;
const wordCount = (n) => (n >= 768 + 36 * 255 * 8 ? 36 : 18);
export const smallLimit = capacity(18);
export const limit = capacity(36);
export const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const newKey = () =>
  'm1.' +
  btoa(String.fromCharCode(...random(32)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .slice(0, -1);
function secretBytes(str) {
  if (!str.startsWith('m1.')) {
    if (str.trim().length < 12)
      throw Error(
        'Use a generated key or a passphrase of at least 12 characters.'
      );
    return utf.encode(str.normalize('NFC'));
  }
  if (!/^m1\.[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(str))
    throw Error('Incomplete or invalid key.');
  return Uint8Array.from(
    atob(str.slice(3).replaceAll('-', '+').replaceAll('_', '/') + '='),
    (c) => c.charCodeAt(0)
  );
}
async function keys(secret, salt) {
  const raw = secretBytes(secret);
  const params = secret.startsWith('m1.')
    ? { name: 'HKDF', info: domain }
    : { name: 'PBKDF2', iterations: 600000 };
  const root = await crypto.subtle.importKey('raw', raw, params.name, false, [
    'deriveBits'
  ]);
  const bytes = new Uint8Array(
    await crypto.subtle.deriveBits(
      { ...params, salt, hash: 'SHA-256' },
      root,
      512
    )
  );
  return Promise.all(
    ['AES-GCM', 'AES-CTR'].map((name, i) =>
      crypto.subtle.importKey(
        'raw',
        bytes.slice(i * 32, i * 32 + 32),
        name,
        false,
        i ? ['encrypt'] : ['encrypt', 'decrypt']
      )
    )
  );
}
function protect(data, parity) {
  const word = new Int32Array(data.length + parity);
  word.set(data);
  encoder.encode(word, parity);
  return Uint8Array.from(word);
}
function repair(data, parity) {
  const word = Int32Array.from(data);
  decoder.decode(word, parity);
  return Uint8Array.from(word.subarray(0, -parity));
}
// Spread three copies of the 32-byte salt codeword across the grid.
// Keep neighboring bits of each body byte together to localize damage.
async function slots(n, secret) {
  const header = [],
    body = [];
  // Raw keys can place the bootstrap privately before salt recovery.
  // Passphrases use public slots to avoid a cheap unsalted password test.
  if (secret.startsWith('m1.')) {
    const root = await crypto.subtle.importKey(
      'raw',
      secretBytes(secret),
      'HKDF',
      false,
      ['deriveKey']
    );
    const k = await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: domain,
        info: utf.encode('bootstrap-v1')
      },
      root,
      { name: 'AES-CTR', length: 256 },
      false,
      ['encrypt']
    );
    const ranks = await permutation(k, n);
    const head = ranks.slice(0, 768);
    const skip = new Set(head);
    for (let i = 0; i < n; i++) if (!skip.has(i)) body.push(i);
    return { header: head, body };
  }
  let next = 0;
  for (let i = 0; i < n; i++) {
    if (i === Math.floor((next * n) / 768)) {
      header.push(i);
      next++;
    } else body.push(i);
  }
  return { header, body };
}
async function permutation(key, n) {
  const stream = await crypto.subtle.encrypt(
    { name: 'AES-CTR', counter: new Uint8Array(16), length: 64 },
    key,
    new Uint8Array(n * 16)
  );
  const ranks = new DataView(stream);
  const indices = Array.from({ length: n }, (_, i) => i);
  indices.sort((a, b) => {
    for (let j = 0; j < 16; j += 4) {
      const d = ranks.getUint32(a * 16 + j) - ranks.getUint32(b * 16 + j);
      if (d) return d;
    }
    return a - b;
  });
  return indices;
}
function gcm(salt, iv) {
  return {
    name: 'AES-GCM',
    iv,
    additionalData: new Uint8Array([...domain, ...salt])
  };
}
export async function seal(secret, type, data, n) {
  const words = wordCount(n);
  if (
    !Number.isInteger(type) ||
    !kinds[type] ||
    !data.length ||
    data.length > capacity(words) ||
    n < 37488
  )
    throw Error('Invalid payload size or type.');
  const salt = random(16),
    iv = random(12),
    [aes, map] = await keys(secret, salt);
  const message = random(capacity(words) + 3);
  message.set([type, data.length >> 8, data.length & 255]);
  message.set(data, 3);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(gcm(salt, iv), aes, message)
  );
  const { header, body } = await slots(n, secret),
    order = await permutation(map, Math.floor(body.length / 8));
  const padding = random(Math.ceil(n / 8));
  const bits = new Uint8Array(n);
  for (let i = 0; i < n; i++) bits[i] = (padding[i >> 3] >> i % 8) & 1;
  const h = protect(salt, 16);
  for (let i = 0; i < 768; i++)
    bits[header[i]] = (h[(i >> 3) % 32] >> i % 8) & 1;
  const frame = new Uint8Array([...iv, ...cipher]);
  for (let i = 0; i < words; i++) {
    const word = protect(frame.subarray(i * 191, i * 191 + 191), 64);
    for (let j = 0; j < 255; j++)
      for (let b = 0; b < 8; b++)
        bits[body[order[255 * i + j] * 8 + b]] = (word[j] >> b) & 1;
  }
  return bits;
}
export async function open(secret, bits) {
  const { header, body } = await slots(bits.length, secret);
  const h = new Uint8Array(32);
  for (let i = 0; i < 256; i++) {
    const votes =
      bits[header[i]] + bits[header[i + 256]] + bits[header[i + 512]];
    if (votes >= 2) h[i >> 3] |= 1 << i % 8;
  }
  const salt = repair(h, 16),
    [aes, map] = await keys(secret, salt),
    order = await permutation(map, Math.floor(body.length / 8));
  const words = wordCount(bits.length);
  const frame = new Uint8Array(words * 191);
  for (let i = 0; i < words; i++) {
    const word = new Uint8Array(255);
    for (let j = 0; j < 255; j++)
      for (let b = 0; b < 8; b++)
        word[j] |= bits[body[order[255 * i + j] * 8 + b]] << b;
    frame.set(repair(word, 64), 191 * i);
  }
  const msg = new Uint8Array(
    await crypto.subtle.decrypt(
      gcm(salt, frame.slice(0, 12)),
      aes,
      frame.slice(12)
    )
  );
  const type = msg[0],
    len = msg[1] * 256 + msg[2];
  if (!kinds[type] || !len || len > capacity(words))
    throw Error('Invalid message');
  return { type, data: msg.slice(3, 3 + len) };
}
