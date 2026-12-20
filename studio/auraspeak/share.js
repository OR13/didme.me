import { maxTranscriptBytes } from './limits.ts';

const header = Uint8Array.of(0x61, 0x73, 0x31); // as1: Auraspeak share format 1
const roles = ['standalone', 'request', 'reply'];
const maxFrameBytes = maxTranscriptBytes + 1024;
export const sharePrefix = 'YXMx';
export const shareRoute = '#/text-stego/reveal/';
const maxTokenLength = Math.ceil((maxFrameBytes * 4) / 3);
const invalid = () =>
  Error('This Auraspeak share link is invalid or too large.');

function encode(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

async function transform(input, Stream, limit) {
  const reader = new Blob([input])
    .stream()
    .pipeThrough(new Stream('deflate'))
    .getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw invalid();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export async function makeShareURL(carrier, role) {
  const input = new TextEncoder().encode(carrier);
  const type = roles.indexOf(role);
  if (type < 0 || !carrier.trim() || input.length > maxTranscriptBytes)
    throw invalid();
  const compressed = await transform(
    input,
    CompressionStream,
    maxFrameBytes - 4
  );
  const frame = new Uint8Array(4 + compressed.length);
  frame.set(header);
  frame[3] = type;
  frame.set(compressed, 4);
  return 'https://didme.me/#' + encode(frame);
}

export async function readShareToken(token) {
  try {
    if (
      token.length > maxTokenLength ||
      !token.startsWith(sharePrefix) ||
      !/^[A-Za-z0-9_-]+$/.test(token)
    )
      throw invalid();
    const bytes = Uint8Array.from(
      atob(token.replaceAll('-', '+').replaceAll('_', '/')),
      (character) => character.charCodeAt(0)
    );
    if (
      bytes.length < 5 ||
      bytes.length > maxFrameBytes ||
      !header.every((byte, i) => byte === bytes[i]) ||
      !roles[bytes[3]] ||
      encode(bytes) !== token
    )
      throw invalid();
    const plain = await transform(
      bytes.subarray(4),
      DecompressionStream,
      maxTranscriptBytes
    );
    const carrier = new TextDecoder('utf-8', {
      fatal: true,
      ignoreBOM: true
    }).decode(plain);
    if (!carrier.trim()) throw invalid();
    return { role: roles[bytes[3]], carrier };
  } catch {
    throw invalid();
  }
}
