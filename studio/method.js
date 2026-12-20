import { demos } from './method-fixtures.js';
import { didPattern, documentFromBundle } from './did-meme.js';
import { toNQuads, fromNQuads } from './did-rdf.js';
import { unpack } from './image-payload.js';
import { dimensions, raster } from './pixels.js';

const $ = (id) => document.getElementById(id);
const examples = demos;
const form = $('resolver');
let last;
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
function report(message, failed = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', failed);
}
function clear() {
  last = null;
  $('output').hidden = true;
  $('document').textContent = '';
}
async function resolveImage(file, phrase, expectedDid) {
  if (expectedDid !== undefined && !didPattern.test(expectedDid))
    throw Error('invalidDid');
  if (!file?.size || file.size > 20_000_000)
    throw Error('Choose a PNG or JPEG up to 20 MB.');
  if (phrase.trim().length < 12 || /^m1\.|^[0-9a-f]{64}$/i.test(phrase.trim()))
    throw Error('Enter the original passphrase (at least 12 characters).');
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const png =
    head.length === 8 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => b === head[i]);
  const jpeg = head[0] === 255 && head[1] === 216 && head[2] === 255;
  if (!png && !jpeg) throw Error('Choose a PNG or JPEG image.');
  let bitmap;
  let recovered;
  try {
    bitmap = await createImageBitmap(file);
    if (bitmap.width * bitmap.height > 40_000_000)
      throw Error('Image exceeds 40 megapixels.');
    try {
      recovered = await unpack(
        raster(bitmap, ...dimensions(bitmap.width, bitmap.height)),
        phrase
      );
    } catch {
      throw Error(
        'notFound: could not recover an authenticated payload from that image.'
      );
    }
  } finally {
    bitmap?.close();
  }
  if (recovered.type !== 4)
    throw Error('Image does not contain a v1 binary certificate payload.');
  return documentFromBundle(recovered.data, expectedDid);
}
async function show(file, phrase, expectedDid) {
  if (form.inert) return;
  clear();
  form.inert = true;
  report('Recovering the certificate…');
  try {
    const doc = await resolveImage(file, phrase, expectedDid);
    const nq = await toNQuads(doc);
    const restored = await fromNQuads(nq, doc.id);
    if ((await toNQuads(restored)) !== nq)
      throw Error('RDF round-trip did not preserve this document.');
    last = { json: JSON.stringify(doc, null, 2) + '\n', nq };
    $('document').textContent = last.json;
    $('output').hidden = false;
    report(
      expectedDid
        ? 'Resolved. Certificate thumbprint matched.'
        : 'Derived locally. Compare this DID through a trusted channel before relying on it.'
    );
  } catch (error) {
    report(error.message, true);
  } finally {
    form.inert = false;
  }
}
form.onsubmit = (event) => {
  event.preventDefault();
  show(
    $('image').files[0],
    $('phrase').value,
    $('expected').value.trim() || undefined
  );
};
for (const [index, button] of ['alice', 'bob'].entries()) {
  $(button).onclick = () => {
    const fixture = examples[index];
    const [media, b64] = fixture.src.split(',');
    const mime = media.slice(5, media.indexOf(';'));
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    show(
      new File([bytes], 'example.jpg', { type: mime }),
      fixture.secret,
      fixture.did
    );
  };
}
$('download-json').onclick = () =>
  last && download('document.did', last.json, 'application/did');
$('download-nq').onclick = () =>
  last && download('did.nq', last.nq, 'application/n-quads');

for (const id of ['resolve', 'alice', 'bob']) $(id).disabled = false;
