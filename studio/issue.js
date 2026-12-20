// A local ML-DSA issuer can certify signing and KEM keys alike.
// Reusable issuer keys stay non-extractable in this browser.
import * as asn from 'asn1js';
import { DSA, KEM, generate, digest, hex, spki } from './vault-crypto.js';
import { cmsInfo, certificateInfo } from './cms.js';
import { limit } from './codec.js';
import { seq, set, int, oid, context, octets, bits, der } from './der.js';
const algorithm = () => seq(oid('2.16.840.1.101.3.4.3.18'));
const cn = (value) =>
  seq(set(seq(oid('2.5.4.3'), new asn.Utf8String({ value }))));
const extension = (number, value, critical = false) =>
  seq(
    oid('2.5.29.' + number),
    ...(critical ? [new asn.Boolean({ value: true })] : []),
    octets(der(value))
  );
const time = (valueDate) =>
  valueDate.getUTCFullYear() < 2050
    ? new asn.UTCTime({ valueDate })
    : new asn.GeneralizedTime({ valueDate });
function serial() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[0] = (bytes[0] & 127) | 64;
  return new asn.Integer({ valueHex: bytes });
}
async function subject(key) {
  const data = await spki(key);
  const decoded = asn.fromBER(data);
  if (decoded.offset !== data.byteLength) throw Error('Invalid public key.');
  const id = new Uint8Array(
    await digest(decoded.result.valueBlock.value[1].valueBlock.valueHexView)
  ).slice(0, 20);
  return { publicInfo: decoded.result, id };
}
export function issuerCreated(issuer) {
  return issuer.created ?? issuer.expires - 365 * 86400000;
}
export function canIssue(issuer) {
  const key = issuer?.signer?.privateKey;
  return !!(
    issuer?.ca &&
    issuer.signer?.publicKey &&
    key?.type === 'private' &&
    key.algorithm.name === DSA &&
    key.usages.includes('sign') &&
    !key.extractable &&
    issuer.expires >= Date.now() + 86400000
  );
}
export async function issueCertificate(
  pair,
  { saved, subjectName, issuerName, reusable }
) {
  if (!pair?.privateKey || ![DSA, KEM].includes(pair.alg))
    throw Error('Select a key pair first.');
  if (saved && (reusable || !canIssue(saved)))
    throw Error('Choose an available local issuer.');
  const signer = saved ? saved.signer : await generate(DSA);
  const root = await subject(signer.publicKey);
  const leaf = await subject(pair.publicKey);
  const issuer = cn(saved?.name || issuerName);
  const now = Date.now();
  const day = 86400000;
  const expires = saved?.expires ?? now + (reusable ? 365 : 1) * day;
  if (expires < now + day)
    throw Error('Choose an issuer with at least 24 hours remaining.');
  if (
    saved &&
    (saved.signer.privateKey.extractable ||
      hex(certificateInfo(saved.ca).spki) !== hex(await spki(signer.publicKey)))
  )
    throw Error('Invalid saved issuer.');
  async function sign(info, isCA) {
    const usage = isCA
      ? bits(Uint8Array.of(4), 2)
      : pair.alg === DSA
      ? bits(Uint8Array.of(128), 7)
      : bits(Uint8Array.of(32), 5);
    const extensions = seq(
      extension(
        19,
        isCA ? seq(new asn.Boolean({ value: true }), int(0)) : seq(),
        true
      ),
      extension(15, usage, true),
      extension(14, octets(info.id)),
      extension(
        35,
        seq(
          new asn.Primitive({
            idBlock: { tagClass: 3, tagNumber: 0 },
            valueHex: root.id
          })
        )
      )
    );
    const name = isCA ? issuer : cn(subjectName);
    const tbs = seq(
      context(0, int(2)),
      serial(),
      algorithm(),
      issuer,
      seq(
        time(new Date(now - 60000)),
        time(new Date(isCA ? expires : now + day))
      ),
      name,
      info.publicInfo,
      context(3, extensions)
    );
    const bytes = der(tbs);
    const signature = await crypto.subtle.sign(DSA, signer.privateKey, bytes);
    if (!(await crypto.subtle.verify(DSA, signer.publicKey, signature, bytes)))
      throw Error('Certificate signature check failed.');
    return seq(tbs, algorithm(), bits(signature));
  }
  const ca = saved?.ca || der(await sign(root, true));
  const cert = await sign(leaf, false);
  // Certificates-only CMS SignedData. Keep the issuer separate for image capacity.
  const signed = seq(
    int(1),
    set(),
    seq(oid('1.2.840.113549.1.7.1')),
    context(0, cert),
    set()
  );
  const bundle = der(seq(oid('1.2.840.113549.1.7.2'), context(0, signed)));
  const parsed = cmsInfo(bundle);
  if (
    bundle.length > limit ||
    !parsed?.spki ||
    hex(await digest(parsed.spki)) !== pair.id
  )
    throw Error('Unable to package this certificate.');
  const newIssuer = reusable && {
    id: 'issuer/' + hex(await digest(ca)),
    name: issuerName,
    created: now,
    signer,
    ca,
    expires
  };
  return { bundle, ca, newIssuer };
}
