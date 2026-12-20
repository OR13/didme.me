import { deflateSync } from "fflate";
import { maxCarrierCandidates, maxEnvelopeBytes, maxMessageBytes, maxTranscriptBytes } from "./limits.ts";
import { bytesPerSegment, findProseBlocks, renderProse } from "./assistant-prose.ts";

const nonceBytes = 12;
const saltBytes = 16;
const tagBytes = 16;
const minimumDeflateBytes = 2;
const encoder = new TextEncoder();
const rawContext = encoder.encode("auraspeak/deflate");
const passphraseContext = encoder.encode("auraspeak/deflate/passphrase");

export type PoemSecret = Uint8Array<ArrayBuffer> | string;

// Standalone carriers use the base AAD. Bound requests and replies extend it without adding envelope bytes.
export type ExchangeBinding = "request" | { replyTo: Uint8Array<ArrayBuffer> };

function exchangeAAD(base: Uint8Array<ArrayBuffer>, binding?: ExchangeBinding) {
  if (!binding) return base;
  const role = encoder.encode(binding === "request" ? "/request" : "/reply/");
  const requestId = binding === "request" ? undefined : binding.replyTo;
  if (requestId && requestId.length !== 32) throw new Error("Expected a 32-byte request identifier.");
  const aad = new Uint8Array(base.length + role.length + (requestId?.length ?? 0));
  aad.set(base);
  aad.set(role, base.length);
  if (requestId) aad.set(requestId, base.length + role.length);
  return aad;
}

async function prepareSecret(secret: PoemSecret, usage: KeyUsage) {
  if (typeof secret !== "string") {
    if (secret.byteLength !== 32) throw new Error("Expected a 32-byte key.");
    const key = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, [usage]);
    return { headerBytes: nonceBytes, additionalData: rawContext, getKey: () => key };
  }
  if (!secret.trim()) throw new Error("Enter a passphrase.");
  const material = await crypto.subtle.importKey("raw", encoder.encode(secret), "PBKDF2", false, ["deriveKey"]);
  return {
    headerBytes: saltBytes,
    additionalData: passphraseContext,
    getKey(randomSalt: Uint8Array<ArrayBuffer>) {
      const salt = new Uint8Array(passphraseContext.length + randomSalt.length);
      salt.set(passphraseContext);
      salt.set(randomSalt, passphraseContext.length);
      return crypto.subtle.deriveKey(
        { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
        material,
        { name: "AES-GCM", length: 256 },
        false,
        [usage],
      );
    },
  };
}

export async function encryptToPoem(
  message: Uint8Array<ArrayBuffer>,
  secret: PoemSecret,
  binding?: ExchangeBinding,
): Promise<string> {
  if (message.length > maxMessageBytes) throw new Error(`A message cannot exceed ${maxMessageBytes} bytes.`);
  const { headerBytes, additionalData, getKey } = await prepareSecret(secret, "encrypt");
  const header = crypto.getRandomValues(new Uint8Array(headerBytes));
  const key = await getKey(header);
  // In passphrase mode each salt derives a new key. Its first 12 bytes serve as the nonce.
  const nonce = header.subarray(0, nonceBytes);
  const body = deflateSync(message, { level: 9 });
  const unpaddedLength = headerBytes + tagBytes + body.length + 1;
  const padding = (bytesPerSegment - unpaddedLength % bytesPerSegment) % bytesPerSegment;
  if (unpaddedLength + padding > maxEnvelopeBytes) throw new Error(`An envelope cannot exceed ${maxEnvelopeBytes} bytes.`);
  const plaintext = new Uint8Array(body.length + padding + 1);
  plaintext.set(body);
  plaintext[plaintext.length - 1] = padding;
  const sealed = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: exchangeAAD(additionalData, binding), tagLength: tagBytes * 8 },
    key,
    plaintext,
  ));
  const bytes = new Uint8Array(header.length + sealed.length);
  bytes.set(header);
  bytes.set(sealed, header.length);
  return renderProse(bytes);
}

export async function decryptFromPoem(
  text: string,
  secret: PoemSecret,
): Promise<Uint8Array<ArrayBuffer>> {
  return (await openPoem(text, secret)).message;
}

export async function openPoem(text: string, secret: PoemSecret, binding?: ExchangeBinding) {
  if (text.length > maxTranscriptBytes || encoder.encode(text).length > maxTranscriptBytes) {
    throw new Error(`A transcript cannot exceed ${maxTranscriptBytes} UTF-8 bytes.`);
  }
  const { headerBytes, additionalData, getKey } = await prepareSecret(secret, "decrypt");
  const aad = exchangeAAD(additionalData, binding);
  let match: { envelope: Uint8Array<ArrayBuffer>; plaintext: Uint8Array<ArrayBuffer> } | undefined;
  let candidates = 0;
  for (const bytes of findProseBlocks(text, headerBytes + tagBytes + minimumDeflateBytes + 1)) {
    if (++candidates > maxCarrierCandidates) {
      throw new Error(`A transcript cannot contain more than ${maxCarrierCandidates} carrier candidates.`);
    }
    const key = await getKey(bytes.subarray(0, headerBytes));
    const plaintext = await authenticate(bytes, key, headerBytes, aad);
    if (!plaintext) continue;
    if (match) throw new Error("More than one poem authenticated. Open one poem at a time.");
    match = { envelope: bytes, plaintext };
  }

  if (!match) {
    throw new Error(candidates
      ? "Poem authentication failed. Check the shared secret and carrier text."
      : "No complete Auraspeak carrier found. Paste the full carrier text and keep it intact.");
  }
  const message = await unpackPlaintext(match.plaintext);
  const id = new Uint8Array(await crypto.subtle.digest("SHA-256", match.envelope));
  return { poem: renderProse(match.envelope), id, message };
}

async function authenticate(
  bytes: Uint8Array<ArrayBuffer>,
  key: CryptoKey,
  headerBytes: number,
  additionalData: Uint8Array<ArrayBuffer>,
) {
  const nonce = bytes.subarray(0, nonceBytes);
  const sealed = bytes.subarray(headerBytes);

  try {
    return new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, additionalData, tagLength: tagBytes * 8 },
      key,
      sealed,
    ));
  } catch {
    return undefined;
  }
}

async function unpackPlaintext(plaintext: Uint8Array<ArrayBuffer>) {
  const padding = plaintext[plaintext.length - 1];
  const messageEnd = plaintext.length - padding - 1;
  if (padding >= bytesPerSegment || messageEnd < minimumDeflateBytes ||
      plaintext.subarray(messageEnd, -1).some((byte) => byte !== 0)) {
    throw new Error("Invalid poem padding.");
  }
  const compressed = plaintext.subarray(0, messageEnd);
  const message = await inflateBounded(compressed);
  // Some runtimes accept trailing bytes. A complete stream must need its final byte.
  const prefix = await inflateBounded(compressed.subarray(0, -1)).catch(() => undefined);
  if (prefix) throw new Error("Invalid raw DEFLATE stream. Trailing bytes are forbidden.");
  return message;
}

async function inflateBounded(compressed: Uint8Array<ArrayBuffer>) {
  const reader = new Blob([compressed]).stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader();
  const message = new Uint8Array(maxMessageBytes);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read().catch(() => {
        throw new Error("Invalid raw DEFLATE stream.");
      });
      if (done) break;
      if (size + value.length > message.length) {
        await reader.cancel();
        throw new Error(`Decompressed message exceeds ${maxMessageBytes} bytes.`);
      }
      message.set(value, size);
      size += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  return message.slice(0, size);
}
