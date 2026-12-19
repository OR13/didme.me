import './welcome.js';
import { city } from './city.js';
import { trials, reportRow, verdict } from './trials.js';
import './examples.js';
import { landscape } from './landscape.js';
import { seal, open, newKey, kinds, limit } from './codec.js';
import { dimensions, raster, transform } from './pixels.js';
const $ = (id) => document.getElementById(id);
const utf = new TextEncoder();
let initialCover = false;
let hiding = true,
  source = null,
  version = 0,
  loading = 0,
  url,
  jpegURL;
const problem =
  'No recoverable content found. Check the secret or try the original image.';
function status(text, error = false) {
  $('status').className = error ? 'error' : '';
  $('status').textContent = text;
}
function invalidate() {
  version++;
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
  $('count').textContent =
    utf.encode($('message').value).length.toLocaleString('en-US') +
    ' / 3,407 bytes';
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
      ? 'Generate an 896 × 896 cover or choose your own image.'
      : 'Select the received image.';
    $('preview').width = 1;
    return;
  }
  const [w, h] = dimensions(source.width, source.height);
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
  if (!hide && initialCover) {
    source?.close();
    source = null;
    initialCover = false;
  }
  hiding = hide;
  $('hide').setAttribute('aria-pressed', hide);
  $('reveal').setAttribute('aria-pressed', !hide);
  $('generator').hidden = !hide;
  $('visualTitle').textContent = hide ? 'Cover image' : 'Received image';
  $('editorTitle').textContent = hide ? 'Hidden content' : 'Unlock content';
  $('explain').textContent = hide
    ? 'Hide a message to test seven versions of your image here.'
    : 'If recovery fails, ask for the original file and check the key.';

  $('payload').hidden = $('generate').hidden = !hide;
  $('title').textContent = hide ? 'Hide a secret' : 'Reveal a secret';
  $('intro').textContent = hide
    ? 'Embed a message or file. Send the key separately.'
    : 'Choose a studio image and enter the shared secret to unlock its contents.';
  $('hint').textContent = hide
    ? 'Save the key before closing. Passphrases must have at least 12 characters.'
    : 'Use the exact key or passphrase the sender shared with you.';
  $('go').textContent = hide ? 'Hide & verify' : 'Reveal content';
  preview();
}
async function load(file) {
  if (!file) return;
  initialCover = false;
  const id = ++loading;
  invalidate();
  source?.close();
  source = null;
  preview();
  try {
    if (
      file.size > 20000000 ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
    )
      throw Error();
    const bitmap = await createImageBitmap(file);
    if (loading !== id) {
      bitmap.close();
      return;
    }
    if (bitmap.width * bitmap.height > 40000000) {
      bitmap.close();
      throw Error();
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
$('make').onclick = async () => {
  initialCover = false;
  const task = ++loading;
  invalidate();
  try {
    const index = $('theme').selectedIndex;
    const art = await createImageBitmap(
      index === 0 ? city() : landscape(index - 1)
    );
    if (task !== loading) {
      art.close();
      return;
    }
    invalidate();
    source?.close();
    source = art;
    preview();
    $('coverInfo').textContent =
      '896 × 896 · Up to 3,407 bytes · Click image to replace';
  } catch {
    if (task === loading)
      status('Cover generation failed. Choose another image.', true);
  }
};
$('tryTests').onclick = () => $('examples').click();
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
$('hide').onclick = () => mode(true);
$('reveal').onclick = () => mode(false);
$('message').oninput = $('key').oninput = $('file').onchange = invalidate;
$('kind').onchange = () => {
  invalidate();
  $('file').value = '';
  $('textBox').hidden = $('kind').selectedIndex !== 0;
  $('fileBox').hidden = !$('textBox').hidden;
};
$('generate').onclick = () => {
  if (
    $('key').value &&
    !confirm('Replace the current secret? Save it first if you need it.')
  )
    return;
  invalidate();
  $('key').value = newKey();
  status('Key generated. Copy it and store it separately.');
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
$('reset').onclick = () => {
  loading++;
  source?.close();
  source = null;
  for (const id of ['key', 'message', 'file', 'cover']) $(id).value = '';
  $('key').type = 'password';
  $('show').textContent = 'Show';
  $('kind').selectedIndex = 0;
  $('kind').onchange();
  mode(true);
};
function unpack(canvas, secret) {
  const { width: w, height: h } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, w, h);
  return open(secret, transform(pixels, 26));
}
function present(blob, name, label) {
  url = URL.createObjectURL(blob);
  $('label').textContent = label;
  $('download').href = url;
  $('download').download = name;
  $('download').textContent =
    'Download ' + name + ' · ' + Math.ceil(blob.size / 1000) + ' KB';
  $('result').hidden = false;
  status('');
}
$('go').onclick = async () => {
  invalidate();
  const id = version,
    secret = $('key').value;
  if (!source) return status('Choose an image first.', true);
  if (!secret) return status('Enter a shared key or passphrase.', true);
  if (!crypto.subtle)
    return status('Open over HTTPS, localhost or as a local file.', true);
  $('go').disabled = true;
  status(
    hiding
      ? 'Embedding and checking the downloads…'
      : 'Checking for a protected payload…'
  );
  try {
    const [w, h] = dimensions(source.width, source.height);
    const canvas = raster(source, w, h);
    if (!hiding) {
      const { type, data } = await unpack(canvas, secret);
      if (id !== version) return;
      if (type === 0) {
        $('content').textContent = new TextDecoder('utf-8', {
          fatal: true
        }).decode(data);
        $('content').hidden = false;
      }
      const filename = [
        'message.txt',
        'public-key.bin',
        'signature.bin',
        'ciphertext.bin',
        'payload.bin'
      ][type];
      present(
        new Blob([data], { type: 'application/octet-stream' }),
        filename,
        kinds[type] + ' · ' + data.length + ' bytes'
      );
      return;
    }
    const type = $('kind').selectedIndex,
      file = $('file').files[0];
    if (type && !file) throw Error('Select a payload file.');
    if (type && file.size > limit) throw Error('The file exceeds 3,407 bytes.');
    const data = type
      ? new Uint8Array(await file.arrayBuffer())
      : utf.encode($('message').value);
    if (!data.length || data.length > limit)
      throw Error('Choose a payload between 1 and 3,407 bytes.');
    const bits = await seal(secret, type, data, (w * h * 3) / 64);
    if (id !== version) return;
    const ctx = canvas.getContext('2d'),
      pixels = ctx.getImageData(0, 0, w, h);
    transform(pixels, 26, bits);
    ctx.putImageData(pixels, 0, 0);
    const png = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    );
    if (!png) throw Error('PNG export failed.');
    async function verified(blob) {
      if (!blob) return false;
      const bitmap = await createImageBitmap(blob);
      const check = raster(bitmap, ...dimensions(bitmap.width, bitmap.height));
      bitmap.close();
      const recovered = await unpack(check, secret).catch(() => null);
      return (
        recovered &&
        recovered.type === type &&
        recovered.data.length === data.length &&
        data.every((v, i) => v === recovered.data[i])
      );
    }
    if (!(await verified(png)))
      throw Error('Recovery check failed. Try another cover.');
    if (id !== version) return;
    const jpg = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.94)
    );
    const validJpeg = await verified(jpg).catch(() => false);
    if (id !== version) return;
    initialCover = false;
    $('preview').getContext('2d').drawImage(canvas, 0, 0);
    present(
      png,
      'meme.png',
      'Verified · ' + data.length + ' bytes recovered exactly'
    );
    $('after').hidden = false;
    $('before').hidden = true;
    $('verdict').classList.remove('warning');
    $('verdict').textContent = 'Checking seven versions of this image…';
    if (validJpeg) {
      jpegURL = URL.createObjectURL(jpg);
      $('jpeg').href = jpegURL;
      $('jpeg').textContent =
        'Download meme.jpg · ' + Math.ceil(jpg.size / 1000) + ' KB';
      $('jpeg').hidden = false;
    } else status('Only the PNG passed verification. Send the original file.');
    const lost = [];
    for (const [name, getBlob] of trials(canvas, png, jpg)) {
      if (id !== version) return;
      const blob = await getBlob();
      const ok =
        blob === png ? true : blob === jpg ? validJpeg : await verified(blob);
      if (id !== version) return;
      reportRow($('liveRows'), name, ok);
      if (!ok) lost.push(name);
    }
    verdict($('verdict'), lost);
    $('quickRisk').textContent = 'See results for all seven copies';
  } catch (e) {
    if (id === version) status(hiding ? e.message : problem, true);
  } finally {
    if (id === version) $('go').disabled = false;
  }
};
mode(true);

$('make').click();
initialCover = true;
