// Read only the DER shapes used by the four OpenSSL examples. This identifies
// the carrier and extracts public SPKI bytes. It does not establish trust.
export function fields(bytes) {
  const items = [];
  for (let at = 0; at < bytes.length; ) {
    const start = at,
      tag = bytes[at++];
    let length = bytes[at++];
    if (length === undefined) throw Error('Missing DER length');
    if (length >= 128) {
      const count = length - 128;
      if (count < 1 || count > 3 || !bytes[at])
        throw Error('Unsupported DER length');
      length = 0;
      for (let i = 0; i < count; i++) length = length * 256 + bytes[at++];
      if (!(length >= 128)) throw Error('Invalid DER length');
    }
    if (at + length > bytes.length) throw Error('Truncated DER');
    items.push({
      tag,
      value: bytes.subarray(at, at + length),
      der: bytes.subarray(start, at + length)
    });
    at += length;
  }
  return items;
}
export function contents(item, tag = 0x30) {
  if (item?.tag !== tag) throw Error('Unexpected DER tag');
  return fields(item.value);
}
export function only(items) {
  if (items.length !== 1) throw Error('Expected one item');
  return items[0];
}
function oid(item) {
  if (item?.tag !== 6) throw Error('Expected object identifier');
  return Array.from(item.value, (v) => v.toString(16).padStart(2, '0')).join(
    ''
  );
}
export function cmsInfo(bytes) {
  if (bytes[0] !== 0x30) return null;
  try {
    const [type, explicit] = contents(only(fields(bytes)));
    const data = contents(only(contents(explicit, 0xa0)));
    if (oid(type) === '2a864886f70d0109100117') {
      const [method, info] = contents(only(contents(data[1], 0x31)), 0xa4);
      const kem = contents(info);
      const encrypted = contents(data[2]);
      if (
        oid(method) === '2a864886f70d0109100d03' &&
        oid(only(contents(kem[2]))) === '608648016503040402' &&
        kem[3].tag === 4 &&
        kem[3].value.length === 1088 &&
        oid(contents(encrypted[1])[0]) === '60864801650304012e' &&
        encrypted[2].tag === 0x80 &&
        data.at(-1).tag === 4
      )
        return { label: 'CMS · ML-KEM-768 + AES-256-GCM', ext: 'cms' };
      return null;
    }
    if (oid(type) !== '2a864886f70d010702') return null;
    const signers = contents(data.at(-1), 0x31);
    if (!signers.length) {
      const cert = contents(only(contents(data[3], 0xa0)));
      const tbs = contents(cert[0]);
      const spki = tbs[tbs[0].tag === 0xa0 ? 6 : 5];
      const [algorithm, key] = contents(spki);
      const id = oid(only(contents(algorithm)));
      if (key.tag !== 3 || key.value[0] !== 0) return null;
      const alg =
        id === '608648016503040312' && key.value.length === 1953
          ? 'ML-DSA-65'
          : id === '608648016503040402' && key.value.length === 1185
          ? 'ML-KEM-768'
          : null;
      return alg
        ? {
            label: 'CMS · ' + alg + ' certificate',
            ext: 'p7b',
            spki: spki.der,
            certificate: only(contents(data[3], 0xa0)).der
          }
        : null;
    }
    const signer = contents(only(signers));
    const index = signer[3].tag === 0xa0 ? 4 : 3;
    if (
      oid(only(contents(signer[index]))) === '608648016503040312' &&
      signer[index + 1].tag === 4 &&
      signer[index + 1].value.length === 3309
    )
      return { label: 'CMS · ML-DSA-65 signature', ext: 'cms' };
  } catch {
    return null;
  }
  return null;
}

// Decode display fields only. No certificate trust or signature checks here.
export function certificateInfo(bytes) {
  try {
    const [tbs, signature, signatureBits] = contents(only(fields(bytes)));
    if (signatureBits.tag !== 3) return null;
    oid(contents(signature)[0]);
    const parts = contents(tbs);
    const [serial, method, issuer, dates, subject, key] = parts.slice(
      parts[0].tag === 0xa0 ? 1 : 0
    );
    if (serial.tag !== 2 || contents(key)[1].tag !== 3) return null;
    oid(contents(method)[0]);
    const algorithm = oid(contents(contents(key)[0])[0]);
    const alg =
      {
        '608648016503040312': 'ML-DSA-65',
        '608648016503040402': 'ML-KEM-768',
        '2a864886f70d010101': 'RSA',
        '2a8648ce3d0201': 'EC',
        '2b6570': 'Ed25519'
      }[algorithm] || 'Other';
    const str = (item) =>
      new TextDecoder(item.tag === 30 ? 'utf-16be' : 'utf-8').decode(
        item.value
      );
    const name = (item) =>
      contents(item)
        .flatMap((set) =>
          contents(set, 49).map((field) => {
            const [attr, val] = contents(field);
            return (
              ({ 550403: 'CN', '55040a': 'O', 550406: 'C', '55040b': 'OU' }[
                oid(attr)
              ] || 'Attribute') +
              '=' +
              str(val)
            );
          })
        )
        .join(', ') || '—';
    const time = (item) => {
      let s = str(item);
      if (item.tag === 23) s = (Number(s.slice(0, 2)) < 50 ? '20' : '19') + s;
      return s.replace(
        /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)Z$/,
        '$1-$2-$3 $4:$5:$6 UTC'
      );
    };
    const [from, to] = contents(dates);
    return {
      alg,
      spki: key.der,
      subject: name(subject),
      issuer: name(issuer),
      from: time(from),
      to: time(to),
      serial: Array.from(serial.value, (x) =>
        x.toString(16).padStart(2, '0')
      ).join('')
    };
  } catch {
    return null;
  }
}

// Extra fields from the X.509 v3 profile issued by this vault.
export function issuedFields(bytes) {
  const [tbs, signature, signatureBits] = contents(only(fields(bytes)));
  const parts = contents(tbs);
  const ext = contents(only(contents(parts.at(-1), 0xa3)));
  const values = new Map(
    ext.map((item) => {
      const fields = contents(item);
      return [oid(fields[0]), fields.at(-1).value];
    })
  );
  const usage = only(fields(values.get('551d0f'))).value[1];
  return {
    version: only(contents(parts[0], 0xa0)).value[0] + 1,
    signature:
      oid(contents(signature)[0]) === '608648016503040312'
        ? 'ML-DSA-65'
        : 'Unknown',
    signatureBytes: signatureBits.value.subarray(1),
    tbs: tbs.der,
    usage:
      usage === 128
        ? 'Digital signature'
        : usage === 32
        ? 'Key encipherment'
        : 'Other',
    ca: contents(only(fields(values.get('551d13'))))[0]?.value[0] === 255,
    subjectId: only(fields(values.get('551d0e'))).value,
    issuerId: only(contents(only(fields(values.get('551d23'))))).value
  };
}
