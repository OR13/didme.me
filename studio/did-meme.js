import { certificateInfo, contents, fields, only } from './cms.js';

export const cidContext = 'https://www.w3.org/ns/cid/v1';
export const documentContext = cidContext;
// A SHA-256 digest encodes to 43 base64url characters. The two pad bits are zero.
export const didPattern =
  /^did:meme:[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048](?![\s\S])/;
const hex = (bytes) =>
  Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('');
const b64url = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const require = (ok) => {
  if (!ok) throw Error('Invalid certificate carrier.');
};
const isOid = (item, value) => item?.tag === 6 && hex(item.value) === value;
const exact = (item, tag, value) =>
  item?.tag === tag && hex(item.value) === value;
const profiles = {
  '608648016503040312': {
    alg: 'ML-DSA-65',
    size: 1952,
    usage: '0780',
    relationships: ['authentication', 'assertionMethod']
  },
  '608648016503040402': {
    alg: 'https://didme.me/method#ML-KEM-768',
    size: 1184,
    usage: '0520',
    relationships: ['keyAgreement']
  }
};

function extractCertificate(bundle) {
  const outer = contents(only(fields(bundle)));
  require(outer.length === 2 && isOid(outer[0], '2a864886f70d010702'));
  const signed = contents(only(contents(outer[1], 0xa0)));
  require(signed.length === 5 &&
    exact(signed[0], 2, '01') &&
    exact(signed[1], 0x31, '') &&
    exact(signed[4], 0x31, ''));
  require(isOid(only(contents(signed[2])), '2a864886f70d010701'));
  return only(contents(signed[3], 0xa0));
}

export async function documentFromBundle(bundle, expectedDid) {
  if (expectedDid !== undefined && !didPattern.test(expectedDid))
    throw Error('invalidDid');
  const leaf = extractCertificate(bundle);
  const certificate = certificateInfo(leaf.der);
  require(certificate);
  const cert = contents(leaf);
  require(cert.length === 3);
  const tbs = contents(cert[0]);
  require(exact(only(contents(tbs[0], 0xa0)), 2, '02'));
  const spki = contents(only(fields(certificate.spki)));
  require(spki.length === 2);
  const algorithm = only(contents(spki[0]));
  require(algorithm.tag === 6);
  const profile = profiles[hex(algorithm.value)];
  if (!profile) throw Error('Unsupported subject public-key algorithm.');
  const key = spki[1];
  require(key.tag === 3 &&
    key.value[0] === 0 &&
    key.value.length === profile.size + 1);
  const extensions = contents(only(contents(tbs.at(-1), 0xa3)));
  const seen = new Set();
  const values = new Map();
  for (const extension of extensions) {
    const ext = contents(extension);
    require(ext[0]?.tag === 6 &&
      (ext.length === 2 || (ext.length === 3 && exact(ext[1], 1, 'ff'))) &&
      ext.at(-1)?.tag === 4);
    const oid = hex(ext[0].value);
    require(!seen.has(oid));
    seen.add(oid);
    if (oid === '551d13' || oid === '551d0f')
      values.set(oid, only(fields(ext.at(-1).value)));
  }
  require(exact(values.get('551d13'), 0x30, '') &&
    exact(values.get('551d0f'), 3, profile.usage));
  const id =
    'did:meme:' +
    b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', leaf.der)));
  if (expectedDid !== undefined && id !== expectedDid) throw Error('notFound');
  const method = id + '#0';
  return {
    '@context': documentContext,
    id,
    verificationMethod: [
      {
        id: method,
        type: 'JsonWebKey',
        controller: id,
        publicKeyJwk: {
          kty: 'AKP',
          alg: profile.alg,
          pub: b64url(key.value.subarray(1))
        }
      }
    ],
    ...Object.fromEntries(
      profile.relationships.map((relationship) => [relationship, [method]])
    )
  };
}
