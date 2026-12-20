import { DSA, digest, hex, importPublic } from './vault-crypto.js';
import { certificateInfo } from './cms.js';
import { list, protect, read, saveResource } from './vault-store.js';
import { city } from './city.js';
import { decodeCarrier, prepareImage } from './ui.js';
import { dimensions, raster } from './pixels.js';

export async function verifySignedImage(item, signature) {
  const original = await read(item.original);
  const cert = certificateInfo(item.signerCert);
  const key = await importPublic(cert.spki, DSA);
  if (
    signature.length !== 3309 ||
    !(await crypto.subtle.verify(DSA, key, signature, original))
  )
    throw Error('The signature does not match the saved original.');
  return { original, cert };
}

export function signingView(
  panel,
  pair,
  certificate,
  phrases,
  preferred,
  generatePhrase,
  active
) {
  panel.onchange = null;
  panel.append(document.getElementById('signView').content.cloneNode(true));
  const get = (id) => panel.querySelector('#' + id);
  const text = get('signText'),
    file = get('signFile'),
    phrase = get('signPhrase'),
    image = get('signImage'),
    preview = get('signPreview'),
    submit = get('signSubmit'),
    status = get('signStatus');
  const live = () => active() && submit.isConnected;
  for (const p of phrases) phrase.add(new Option(p.name, p.id));
  if (phrases.some((p) => p.id === preferred)) phrase.value = preferred;
  let binary = false,
    carrier,
    revision = 0;
  const update = (error = '') => {
    const length = binary
      ? file.files[0]?.size
      : new TextEncoder().encode(text.value).length;
    submit.disabled = !length || length > 65536 || !carrier || !phrase.value;
    status.textContent =
      error || (length > 65536 ? 'Choose up to 64 KiB.' : '');
  };
  for (const mode of panel.querySelectorAll('[name="signSource"]'))
    mode.onchange = () => {
      binary = mode.value === 'file';
      text.hidden = binary;
      file.hidden = !binary;
      update();
    };
  text.oninput = file.onchange = phrase.onchange = () => update();
  get('signNewPhrase').onclick = async () => {
    panel.inert = true;
    try {
      const saved = await generatePhrase();
      phrase.add(new Option(saved.name, saved.id, true, true));
      update();
    } catch (e) {
      update(e.message);
    } finally {
      panel.inert = false;
    }
  };
  async function choose(upload) {
    const current = ++revision;
    carrier = null;
    preview.hidden = true;
    update();
    try {
      const source = upload ? await decodeCarrier(upload) : city();
      try {
        if (current !== revision || !live()) return;
        carrier = raster(
          source,
          ...dimensions(source.width, source.height, true)
        );
        preview.width = carrier.width;
        preview.height = carrier.height;
        preview.getContext('2d').drawImage(carrier, 0, 0);
        preview.hidden = false;
        update();
      } finally {
        source.close?.();
      }
    } catch (e) {
      if (current === revision) update(e.message);
    }
  }
  get('signCity').onclick = () => choose();
  get('signUpload').onclick = () => image.click();
  image.onchange = () => {
    if (image.files.length) choose(image.files[0]);
    image.value = '';
  };
  submit.onclick = async () => {
    if (submit.disabled) return;
    panel.inert = true;
    submit.disabled = true;
    status.textContent = 'Signing and checking image recovery…';
    try {
      const input = binary
        ? new Uint8Array(await file.files[0].arrayBuffer())
        : new TextEncoder().encode(text.value);
      const phraseId = phrase.value;
      const selected = (await list('keys')).find(
        (x) => x.id === phraseId && x.alg === 'Passphrase'
      );
      if (!selected) throw Error('Select a saved passphrase.');
      const signature = new Uint8Array(
        await crypto.subtle.sign(DSA, pair.privateKey, input)
      );
      const id = crypto.randomUUID(),
        originalId = id + '/original';
      const record = {
        id,
        type: 'images',
        phraseId,
        signerCert: certificate,
        original: {
          id: originalId,
          binary: true,
          ...(await protect(originalId, input))
        },
        originalText: !binary,
        created: Date.now(),
        mime: 'image/png'
      };
      await verifySignedImage(record, signature);
      const { png, canvas } = await prepareImage(
        carrier,
        await read(selected),
        signature
      );
      const bytes = new Uint8Array(await png.arrayBuffer());
      if (!live()) return;
      await saveResource(
        {
          ...record,
          name: hex(await digest(bytes)).slice(0, 8),
          size: bytes.length,
          format: 'Signature · ' + canvas.width + ' × ' + canvas.height
        },
        bytes
      );
      if (live()) location.hash = '/files/' + id;
    } catch (e) {
      update(e.message);
    } finally {
      panel.inert = false;
    }
  };
  update();
}
