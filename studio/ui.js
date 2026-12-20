import { cmsInfo } from './cms.js';
import { embed, unpack } from './image-payload.js';
import { imageLabel, publicBytes } from './vault-crypto.js';
import { city } from './city.js';
import { trials, reportRow, verdict } from './trials.js';
import { kinds, limit, smallLimit } from './codec.js';
import { dimensions, raster } from './pixels.js';
const $ = (id) => document.getElementById(id);
let generated = false,
  repeat,
  fileBytes;
let certificateId;
function canReplaceImage() {
  return !fileBytes || confirm('Replace the selected file in Image stego?');
}
export function hideFile(bytes, name, id) {
  const data = publicBytes(bytes);
  if (!imageLabel(data))
    throw Error(
      'Choose a CMS certificate, signature or encrypted message, or a supported raw ML-DSA or ML-KEM file.'
    );
  if (!canReplaceImage()) return;
  certificateId = id;
  if (id) {
    if (generated) {
      loading++;
      source?.close();
      source = null;
      generated = false;
    }
    $('key').type = 'password';
    $('show').textContent = 'Show';
    $('certLink').href = '#/files/' + id;
    $('savedPhrase').value = '';
  }
  fileBytes = data;
  $('message').textContent =
    name + ' · ' + data.length.toLocaleString('en-US') + ' bytes';
  $('media').textContent = imageLabel(data);
  mode(true);
  if (!source && !id) newCity();
  if (location.hash !== '#/stego/hide') location.hash = '/stego/hide';
  $('workspace').scrollIntoView({ block: 'start' });
}
let hiding = true,
  source = null,
  version = 0,
  loading = 0,
  url,
  jpegURL;
const problem =
  'No recoverable content found. Check the passphrase or try the original image.';
function status(text, error = false) {
  $('imageStatus').className = error ? 'error' : '';
  $('imageStatus').textContent = text;
}
function certificateHeadings(done) {
  $('title').textContent = done ? 'Certificate hidden' : 'Hide certificate';
  $('intro').textContent = done
    ? 'Download the verified PNG and share the passphrase separately.'
    : 'Choose a passphrase, then upload an image or generate a city.';
  $('editorTitle').textContent = done
    ? 'Certificate protection'
    : '1. Protect the certificate';
  $('visualTitle').textContent = done
    ? 'Protected image'
    : '2. Choose an image';
  for (const id of ['title', 'visualTitle', 'editorTitle'])
    $(id).dataset.text = $(id).textContent;
  $('go').hidden = done;
}
function invalidate() {
  if ($('go').hidden) certificateHeadings(false);
  version++;
  repeat = null;
  $('wrongKey').replaceChildren();
  $('retest').hidden = true;
  $('retest').disabled = false;
  $('after').hidden = true;
  $('before').hidden = false;
  $('liveRows').replaceChildren();
  $('quickRisk').textContent = 'See which edits can destroy a message';

  if (url && hiding && source) preview();
  if (url) URL.revokeObjectURL(url);
  if (jpegURL) URL.revokeObjectURL(jpegURL);
  jpegURL = null;
  $('jpeg').hidden = true;
  $('jpeg').removeAttribute('href');
  url = null;
  $('result').hidden = true;
  $('download').removeAttribute('href');
  $('label').textContent = $('content').textContent = '';
  $('content').hidden = true;
  status('');
  $('go').disabled = false;
}
function preview() {
  $('preview').hidden = !source;
  $('empty').hidden = !!source;
  $('drop').setAttribute(
    'aria-label',
    source ? 'Change image' : 'Choose image'
  );
  if (!source) {
    $('coverInfo').textContent = hiding
      ? 'Generate a city or choose your own image.'
      : 'Select the received image.';
    $('preview').width = 1;
    return;
  }
  const [w, h] = dimensions(
    source.width,
    source.height,
    hiding ? fileBytes?.length > smallLimit : undefined
  );
  const c = $('preview');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(raster(source, w, h), 0, 0);
  $('coverInfo').textContent =
    source.width +
    ' × ' +
    source.height +
    ' → ' +
    w +
    ' × ' +
    h +
    (hiding
      ? ' · Center crop preview · Click to replace'
      : ' · Recovery grid · Click to replace');
}
function mode(hide) {
  invalidate();
  if (hiding !== hide) loading++;
  if (!hide && generated) {
    source?.close();
    source = null;
    generated = false;
  }
  hiding = hide;
  $('workspace').classList.toggle('revealView', !hide);
  $('quickRisk').hidden = $('survival').hidden = !hide;
  $('make').hidden = !hide;
  $('visualTitle').textContent = hide ? 'Carrier image' : 'Received image';
  $('editorTitle').textContent = hide ? 'Hidden content' : 'Unlock content';
  $('explain').textContent = hide
    ? 'Hide a key, signature or ciphertext to test which edits it survives.'
    : 'If recovery fails, ask for the original file and check the passphrase.';

  $('payload').hidden = !hide;
  $('title').textContent = hide ? 'Hide a secret' : 'Reveal a secret';
  $('intro').textContent = hide
    ? 'Generate a city or upload your own carrier image.'
    : 'Choose a shared image and enter the passphrase to unlock its contents.';
  $('hint').textContent = hide
    ? 'Save the passphrase before closing. Passphrases must have at least 12 characters.'
    : 'Use the exact passphrase the sender shared with you.';
  const guided = hide && !!certificateId;
  $('workspace').classList.toggle('certFlow', guided);
  $('certLink').hidden = !guided;
  $('freshPhrase').hidden = !hide;
  const target = document.querySelector(
    guided ? '#workspace .visual' : '#workspace .editor'
  );
  target.append($('go'), $('imageStatus'), $('result'));
  if (guided) {
    certificateHeadings(false);
    $('go').textContent = 'Hide certificate';
    $('explain').textContent =
      'Hide the certificate to test which edits it survives.';
    $('hint').textContent =
      'Use at least 12 characters. Generated passphrases are saved in Secrets.';
  }
  for (const id of ['title', 'visualTitle', 'editorTitle'])
    $(id).dataset.text = $(id).textContent;
  if (!guided) $('go').textContent = hide ? 'Degen Encrypt' : 'Reveal content';
  preview();
}
export async function decodeCarrier(file) {
  const error =
    'Choose a readable PNG, JPEG or WebP under 20 MB and 40 megapixels.';
  if (
    file.size > 20000000 ||
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
  )
    throw Error(error);
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error(error);
  });
  if (bitmap.width * bitmap.height > 40000000) {
    bitmap.close();
    throw Error(error);
  }
  return bitmap;
}
export async function load(file) {
  if (!file) return;
  $('workspace').scrollIntoView({ block: 'start' });
  generated = false;
  const id = ++loading;
  invalidate();
  source?.close();
  source = null;
  preview();
  try {
    const bitmap = await decodeCarrier(file);
    if (loading !== id) {
      bitmap.close();
      return;
    }
    invalidate();
    source = bitmap;
    preview();
  } catch {
    if (id === loading)
      status(
        'Choose a readable PNG, JPEG or WebP under 20 MB and 40 megapixels.',
        true
      );
  }
}
async function newCity() {
  const task = ++loading;
  invalidate();
  source?.close();
  source = null;
  generated = true;
  preview();
  const id = version;
  $('coverInfo').textContent = 'Generating a night city…';
  try {
    const art = await createImageBitmap(city());
    if (task !== loading) {
      art.close();
      return;
    }
    source = art;
    preview();
    $('coverInfo').textContent =
      'Night city · ' +
      $('preview').width +
      ' × ' +
      $('preview').height +
      ' · Click or drop to replace';
    return id === version;
  } catch {
    if (task === loading) {
      preview();
      status('Cover generation failed. Choose another image.', true);
    }
  }
}
$('make').onclick = newCity;
$('upload').onclick = $('drop').onclick = () => $('cover').click();
$('cover').onchange = (e) => {
  load(e.target.files[0]);
  e.target.value = '';
};
$('drop').ondragover = (e) => {
  e.preventDefault();
  $('drop').classList.add('drag');
};
$('drop').ondragleave = () => $('drop').classList.remove('drag');
$('drop').ondrop = (e) => {
  e.preventDefault();
  $('drop').classList.remove('drag');
  load(e.dataTransfer.files[0]);
};
export function setStegoMode(hide) {
  if (hiding !== hide) mode(hide);
}
export function revealFile(file) {
  setStegoMode(false);
  if (location.hash !== '#/stego/reveal') location.hash = '/stego/reveal';
  return load(file);
}
$('key').oninput = (e) => {
  if (e.isTrusted) $('savedPhrase').value = '';
  invalidate();
};
$('importFile').onclick = () => $('payloadFile').click();
$('payloadFile').onchange = async () => {
  const file = $('payloadFile').files[0];
  $('payloadFile').value = '';
  if (!file) return;
  if (!file.size || file.size > limit)
    return status('Choose a file up to 6,845 bytes.', true);
  const id = version;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (id === version) hideFile(bytes, file.name);
  } catch (e) {
    status(e.message, true);
  }
};
$('show').onclick = () => {
  const show = $('key').type === 'password';
  $('key').type = show ? 'text' : 'password';
  $('show').textContent = show ? 'Mask' : 'Show';
};
$('copy').onclick = async () => {
  if (!$('key').value) return status('Enter or generate a secret first.', true);
  try {
    await navigator.clipboard.writeText($('key').value);
    status('Secret copied to clipboard.');
  } catch {
    status('Select Show and copy the secret manually.', true);
  }
};
const mediaHint = $('media').textContent;
$('reset').onclick = () => {
  generated = false;
  loading++;
  source?.close();
  source = null;
  $('savedPhrase').value = '';
  certificateId = undefined;
  fileBytes = null;
  $('message').textContent = '';
  $('media').textContent = mediaHint;
  for (const id of ['key', 'payloadFile', 'cover']) $(id).value = '';
  $('key').type = 'password';
  $('show').textContent = 'Show';
  mode(hiding);
};
// A display ID for the exact downloaded bytes, independent of the object URL.
export async function downloadInfo(blob, extension) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    await blob.arrayBuffer()
  );
  const shortId = Array.from(new Uint8Array(digest, 0, 4), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  const name = shortId + '.' + extension;
  // Keep small messages distinguishable from zero, down to one byte.
  const mb = (blob.size / 1_000_000).toFixed(blob.size < 10000 ? 6 : 2);
  return { blob, name, text: name + ' · ' + mb + ' MB' };
}
function link(element, info) {
  element.download = info.name;
  element.textContent = info.text;
  element.setAttribute('aria-label', 'Download ' + info.text);
  element.hidden = false;
  element.href = URL.createObjectURL(info.blob);
  return element.href;
}
function present(info, label, jpeg) {
  url = link($('download'), info);
  if (jpeg) jpegURL = link($('jpeg'), jpeg);
  $('label').textContent = label;
  $('result').hidden = false;
  status('');
}
export async function prepareImage(image, secret, data) {
  const canvas = raster(
    image,
    ...dimensions(image.width, image.height, data.length > smallLimit)
  );
  const result = await embed(canvas, secret, 4, data);
  if (!(await result.verified(result.png)))
    throw Error('Recovery check failed. Try another cover.');
  return { ...result, canvas };
}
$('go').onclick = () => runImage();
async function runImage() {
  invalidate();
  const id = version,
    secret = $('key').value;
  if (!source) return status('Choose an image first.', true);
  if (!secret) return status('Enter a passphrase.', true);
  if (/^m1\.|^[0-9a-f]{64}$/i.test(secret.trim()))
    return status('Raw keys are not supported. Enter a passphrase.', true);
  if (!crypto.subtle)
    return status('Open over HTTPS, localhost or as a local file.', true);
  $('go').disabled = true;
  status(
    hiding
      ? 'Embedding and checking the downloads…'
      : 'Checking for a protected payload…'
  );
  try {
    if (!hiding) {
      const canvas = raster(source, ...dimensions(source.width, source.height));
      const { type, data } = await unpack(canvas, secret);
      if (id !== version) return;
      // Older type 5 images carry a NUL-terminated media label before the file.
      const bytes = type === 5 ? data.subarray(data.indexOf(0) + 1) : data;
      const label = imageLabel(bytes);
      const ext =
        type === 0
          ? 'txt'
          : cmsInfo(bytes)?.ext ||
            (label?.endsWith('DER SPKI') ? 'der' : 'bin');
      const info = await downloadInfo(new Blob([bytes]), ext);
      if (id !== version) return;
      $('content').hidden = type !== 0;
      if (type === 0)
        $('content').textContent = new TextDecoder().decode(bytes);
      present(info, (label || kinds[type]) + ' · ' + bytes.length + ' bytes');
      return;
    }
    if (!fileBytes)
      throw Error(
        'Choose a certificate, public key, signature or ciphertext first.'
      );
    const data = fileBytes;
    const { canvas, png, verified } = await prepareImage(source, secret, data);
    if (id !== version) return;
    const jpg = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.94)
    );
    const validJpeg = await verified(jpg).catch(() => false);
    if (id !== version) return;
    const [pngInfo, jpgInfo] = await Promise.all([
      downloadInfo(png, 'png'),
      validJpeg ? downloadInfo(jpg, 'jpg') : null
    ]);
    if (id !== version) return;
    $('preview').getContext('2d').drawImage(canvas, 0, 0);
    present(
      pngInfo,
      'Verified · ' + data.length + ' bytes recovered exactly',
      jpgInfo
    );
    if (certificateId) certificateHeadings(true);
    $('after').hidden = false;
    $('before').hidden = true;
    if (!validJpeg)
      status('Only the PNG passed verification. Send the original file.');
    async function checkCopies(reuseExports = false) {
      $('liveRows').replaceChildren();
      $('wrongKey').replaceChildren();
      $('verdict').classList.remove('warning');
      $('verdict').textContent = 'Testing image edits…';
      $('retest').disabled = true;
      const lost = [];
      for (const [name, getBlob] of trials(canvas, png, jpg)) {
        if (id !== version) return;
        const blob = await getBlob();
        const ok =
          reuseExports && blob === png
            ? true
            : reuseExports && blob === jpg
            ? validJpeg
            : await verified(blob);
        if (id !== version) return;
        reportRow($('liveRows'), name, ok);
        if (!ok) lost.push(name);
      }
      const accepted = await verified(png, 'Incorrect passphrase: ' + secret);
      if (id !== version) return;
      reportRow(
        $('wrongKey'),
        'Wrong passphrase',
        !accepted,
        'Rejected',
        'Accepted'
      );
      verdict($('verdict'), lost);
      $('quickRisk').textContent = 'View recovery results';
      $('retest').hidden = $('retest').disabled = false;
    }
    repeat = checkCopies;
    await checkCopies(true);
  } catch (e) {
    if (id === version) status(hiding ? e.message : problem, true);
  } finally {
    if (id === version) $('go').disabled = false;
  }
}
$('retest').onclick = async () => {
  const id = version;
  try {
    await repeat?.();
  } catch (e) {
    if (id === version) {
      status(e.message, true);
      $('retest').disabled = false;
    }
  }
};
mode(location.hash !== '#/stego/reveal');
if (hiding) newCity();
