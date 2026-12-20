// Single-recipient CMS AuthEnvelopedData, matching openssl cms -aes-256-gcm.
// RFC 9629 KEMRecipientInfo with issuerAndSerialNumber and no optional UKM.
import * as asn from 'asn1js';
import { seq, set, int, oid, context, octets, der } from './der.js';
import { fields, contents, only } from './cms.js';
import { KEM } from './vault-crypto.js';

const api = crypto.subtle;
const wrap = () => seq(oid('2.16.840.1.101.3.4.1.45'));
async function wrappingKey(secret, usage) {
  const base = await api.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return api.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(),
      info: der(seq(wrap(), int(32)))
    },
    base,
    { name: 'AES-KW', length: 256 },
    false,
    [usage]
  );
}
function envelope(cert, kem, wrapped, iv, body, tag) {
  const [tbs] = contents(only(fields(cert)));
  const [, serial, , issuer] = contents(tbs);
  const recipient = seq(
    asn.fromBER(issuer.der).result,
    asn.fromBER(serial.der).result
  );
  const info = context(
    4,
    oid('1.2.840.113549.1.9.16.13.3'),
    seq(
      int(0),
      recipient,
      seq(oid('2.16.840.1.101.3.4.4.2')),
      octets(kem),
      seq(oid('1.2.840.113549.1.9.16.3.28')),
      int(32),
      wrap(),
      octets(wrapped)
    )
  );
  const encrypted = seq(
    oid('1.2.840.113549.1.7.1'),
    seq(oid('2.16.840.1.101.3.4.1.46'), seq(octets(iv), int(16))),
    new asn.Primitive({
      idBlock: { tagClass: 3, tagNumber: 0 },
      valueHex: body
    })
  );
  return der(
    seq(
      oid('1.2.840.113549.1.9.16.1.23'),
      context(0, seq(int(0), set(info), encrypted, octets(tag)))
    )
  );
}
export async function encryptFile(cert, publicKey, bytes) {
  const { sharedKey, ciphertext } = await api.encapsulateBits(KEM, publicKey);
  const kek = await wrappingKey(sharedKey, 'wrapKey');
  const cek = await api.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt'
  ]);
  const wrapped = await api.wrapKey('raw', cek, kek, 'AES-KW');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const result = new Uint8Array(
    await api.encrypt({ name: 'AES-GCM', iv }, cek, bytes)
  );
  return envelope(
    cert,
    ciphertext,
    wrapped,
    iv,
    result.slice(0, -16),
    result.slice(-16)
  );
}
export async function decryptFile(cert, privateKey, bytes) {
  const [, outer] = contents(only(fields(bytes)));
  const [, recipients, encrypted, mac] = contents(only(contents(outer, 0xa0)));
  const [, info] = contents(only(contents(recipients, 0x31)), 0xa4);
  const [, , , kem, , , , wrapped] = contents(info);
  const [, alg, body] = contents(encrypted);
  const [iv] = contents(contents(alg)[1]);
  // Reject different recipients, parameters, attributes and noncanonical encodings.
  const expected = envelope(
    cert,
    kem.value,
    wrapped.value,
    iv.value,
    body.value,
    mac.value
  );
  if (
    kem.value.length !== 1088 ||
    wrapped.value.length !== 40 ||
    iv.value.length !== 12 ||
    mac.value.length !== 16 ||
    expected.length !== bytes.length ||
    !expected.every((v, i) => bytes[i] === v)
  )
    throw Error('Unsupported CMS envelope.');
  const shared = await api.decapsulateBits(KEM, privateKey, kem.value);
  const kek = await wrappingKey(shared, 'unwrapKey');
  const cek = await api.unwrapKey(
    'raw',
    wrapped.value,
    kek,
    'AES-KW',
    'AES-GCM',
    false,
    ['decrypt']
  );
  const sealed = new Uint8Array(body.value.length + 16);
  sealed.set(body.value);
  sealed.set(mac.value, body.value.length);
  return new Uint8Array(
    await api.decrypt({ name: 'AES-GCM', iv: iv.value }, cek, sealed)
  );
}
