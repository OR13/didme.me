import { cmsInfo } from './cms.js';
export const DSA = 'ML-DSA-65',
  KEM = 'ML-KEM-768';
const api = crypto.subtle;
export const encode = (data) =>
  btoa(String.fromCharCode(...new Uint8Array(data)));
export const decode = (value) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
export const hex = (data) =>
  Array.from(new Uint8Array(data), (n) => n.toString(16).padStart(2, '0')).join(
    ''
  );
export const digest = (data) => api.digest('SHA-256', data);
export const generate = (alg) =>
  api.generateKey(
    alg,
    false,
    alg === DSA ? ['sign', 'verify'] : ['encapsulateBits', 'decapsulateBits']
  );
export const spki = (key) => api.exportKey('spki', key);
export async function importPublic(bytes, alg) {
  return api.importKey('spki', bytes, alg, true, [
    alg === DSA ? 'verify' : 'encapsulateBits'
  ]);
}

// DER SPKI headers include the algorithm identifier and BIT STRING length.
// Raw artifacts have no such header. Their size identifies a candidate format,
// not a verified signature or proof of successful decapsulation.
const dsaHeader = '308207b2300b0609608648016503040312038207a100';
const kemHeader = '308204b2300b0609608648016503040402038204a100';
const formats = [
  [DSA, 'public-key', 1974, dsaHeader],
  [KEM, 'public-key', 1206, kemHeader],
  [DSA, 'signature', 3309],
  [KEM, 'ciphertext', 1088]
];
export function imageLabel(bytes) {
  const cms = cmsInfo(bytes);
  if (cms) return cms.label;
  for (const [alg, kind, size, prefix] of formats) {
    if (
      bytes.length !== size ||
      (prefix && hex(bytes.subarray(0, 22)) !== prefix)
    )
      continue;
    return prefix
      ? alg + ' public key · DER SPKI'
      : 'Possible ' + alg + ' ' + kind + ' · raw';
  }
  return null;
}
export function pem(bytes) {
  return [
    '-----BEGIN PUBLIC KEY-----',
    ...encode(bytes).match(/.{1,64}/g),
    '-----END PUBLIC KEY-----',
    ''
  ].join('\n');
}
export function publicBytes(bytes) {
  if (bytes[0] !== 45) return bytes;
  const match =
    /^-----BEGIN PUBLIC KEY-----\s+([a-zA-Z0-9+/=\s]+)-----END PUBLIC KEY-----\s*$/.exec(
      new TextDecoder().decode(bytes)
    );
  return match ? decode(match[1]) : bytes;
}
