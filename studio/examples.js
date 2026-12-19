import { ml_kem768 as kem } from '@noble/post-quantum/ml-kem.js';
import { ml_dsa65 as dsa } from '@noble/post-quantum/ml-dsa.js';
import { newKey, random, seal, open, limit } from './codec.js';
import { landscape } from './landscape.js';
import { raster, transform } from './pixels.js';

const $ = (id) => document.getElementById(id);
const utf = new TextEncoder();
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const choose = (items) => items[random(1)[0] % items.length];
const maxText = limit - 1088 - 12 - 16;
function phrase() {
  return (
    choose([
      'Meet me',
      'Leave the map',
      'Look for the lantern',
      'Wait for the ferry'
    ]) +
    ' ' +
    choose([
      'by the lake',
      'at the old bridge',
      'near the pines',
      'below the ridge'
    ]) +
    ' ' +
    choose(['at dawn', 'after sunset', 'at midnight', 'before the rain']) +
    '. ' +
    choose(['🦉', '🌲', '🌙', '⛵']) +
    ' ' +
    Array.from(random(3), (v) => v.toString(16).padStart(2, '0')).join('')
  );
}
async function aes(shared) {
  try {
    const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, [
      'deriveKey'
    ]);
    return await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(),
        info: utf.encode('did:meme/example/kem/v1')
      },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } finally {
    shared.fill(0);
  }
}
// One-time demo key pairs live only in the example. Only public material,
// ciphertext or a detached signature enters the steganographic encoder.
async function makePayload(kind, msg) {
  if (kind === 'kem') {
    if (!msg.length || msg.length > maxText)
      throw Error('Enter 1–2,291 UTF-8 bytes.');
    const pair = kem.keygen();
    try {
      const { cipherText, sharedSecret } = kem.encapsulate(pair.publicKey);
      const iv = random(12);
      const body = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          await aes(sharedSecret),
          msg
        )
      );
      return {
        type: 3,
        data: new Uint8Array([...cipherText, ...iv, ...body]),
        clear: () => pair.secretKey.fill(0),
        async check(data) {
          const key = await aes(
            kem.decapsulate(data.slice(0, 1088), pair.secretKey)
          );
          const recovered = new Uint8Array(
            await crypto.subtle.decrypt(
              { name: 'AES-GCM', iv: data.slice(1088, 1100) },
              key,
              data.slice(1100)
            )
          );
          if (!same(recovered, msg)) throw Error('Decryption mismatch');
          return 'Decrypted · ' + new TextDecoder().decode(recovered);
        }
      };
    } catch (e) {
      pair.secretKey.fill(0);
      throw e;
    }
  }
  if (kind === 'sign') {
    if (!msg.length || msg.length > maxText)
      throw Error('Enter 1–2,291 UTF-8 bytes.');
    const { secretKey, publicKey } = dsa.keygen();
    try {
      const data = dsa.sign(msg, secretKey);
      return {
        type: 2,
        data,
        check(sig) {
          if (!dsa.verify(sig, msg, publicKey))
            throw Error('Signature mismatch');
          return 'Signature verified against the example message.';
        }
      };
    } finally {
      secretKey.fill(0);
    }
  }
  if (kind === 'full')
    return {
      type: 4,
      data: random(limit),
      check: () => 'All 3,407 random bytes matched.'
    };
  const { publicKey, secretKey } = (kind === 'kemKey' ? kem : dsa).keygen();
  secretKey.fill(0);
  return {
    type: 1,
    data: publicKey,
    check: () => 'Public key matched byte for byte.'
  };
}
const encode = (canvas, format, q) =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error('Image export failed.'))),
      format,
      q
    )
  );
let active,
  run = 0;
function clear() {
  run++;
  if (active) {
    active.payload.clear?.();
    for (const url of active.urls) URL.revokeObjectURL(url);
  }
  active = null;
  $('demoKey').value = '';
  $('demoKey').type = 'password';
  $('seeKey').textContent = 'Show';
  $('demoResults').hidden = true;
  $('report').replaceChildren();
  $('summary').textContent = $('demoStatus').textContent = '';
  $('demoSize').textContent = '';
  $('demoPng').hidden = true;
  $('demoCanvas').width = 1;
  $('demoCanvas').hidden = true;
  $('demoPng').removeAttribute('href');
  $('demoJpg').removeAttribute('href');
  $('demoJpg').hidden = true;
  $('again').disabled = false;
  $('retest').disabled = false;
}
async function recover(blob, secret) {
  const image = await createImageBitmap(blob);
  try {
    const ctx = raster(image, 896, 896).getContext('2d');
    return await open(secret, transform(ctx.getImageData(0, 0, 896, 896), 26));
  } finally {
    image.close();
  }
}
async function evaluate(sample, blob, wrong = false) {
  const item = await recover(blob, wrong ? newKey() : sample.secret).catch(
    () => null
  );
  if (wrong) return item ? null : 'Rejected';
  if (
    !item ||
    item.type !== sample.payload.type ||
    !same(item.data, sample.payload.data)
  )
    return null;
  return sample.payload.check(item.data);
}
function row(label, pass, success = 'Exact match') {
  const line = document.createElement('div');
  line.className = 'row testline';
  const title = document.createElement('span');
  title.textContent = label;
  const result = document.createElement('b');
  result.textContent = pass ? success : 'Failed';
  if (!pass) result.className = 'error';
  line.append(title, result);
  $('report').append(line);
}
function download(id, blob, sample) {
  const url = URL.createObjectURL(blob);
  sample.urls.push(url);
  $(id).href = url;
  $(id).hidden = false;
  $(id).textContent =
    (id === 'demoPng' ? 'PNG' : 'JPEG') +
    ' · ' +
    Math.ceil(blob.size / 1000) +
    ' KB';
}
async function checks(sample) {
  const n = ++run;
  $('retest').disabled = true;
  $('report').replaceChildren();
  $('demoStatus').textContent = 'Reading the exported files…';
  const q80 = await encode($('demoCanvas'), 'image/jpeg', 0.8);
  const small = await encode(
    raster($('demoCanvas'), 672, 672),
    'image/jpeg',
    0.8
  );
  const tests = [
    ['Original PNG', sample.png],
    ['JPEG · 94%', sample.jpg],
    ['JPEG · 80%', q80],
    ['672 × 672 · JPEG 80%', small],
    ['Wrong shared key', sample.png, true]
  ];
  for (const [name, blob, wrong] of tests) {
    if (n !== run) return;
    const answer = await evaluate(sample, blob, wrong);
    if (n !== run) return;
    row(name, !!answer, wrong ? 'Rejected' : 'Exact match');
    if (blob === sample.png && !wrong) {
      if (!answer) throw Error('PNG recovery failed. Generate a new example.');
      $('summary').textContent = answer;
      if (!sample.urls.length) download('demoPng', blob, sample);
    }
    if (blob === sample.jpg && answer && sample.urls.length === 1)
      download('demoJpg', blob, sample);
  }
  $('demoStatus').textContent =
    'Tests complete. Only verified downloads are available.';
  $('retest').disabled = false;
}
async function generate(shuffle) {
  clear();
  const n = run;
  const kind = $('scenario').value;
  if (shuffle) $('demoMessage').value = phrase();
  $('demoText').hidden = !['kem', 'sign'].includes(kind);
  const msg = utf.encode($('demoMessage').value);
  $('demoCount').textContent = msg.length + ' / 2,291 bytes';
  $('demoStatus').textContent = 'Generating an example…';
  $('again').disabled = true;
  let payload;
  try {
    payload = await makePayload(kind, msg);
    if (n !== run) {
      payload.clear?.();
      return;
    }
    const secret = newKey();
    const sample = (active = { payload, secret, urls: [] });
    const canvas = $('demoCanvas');
    canvas.width = canvas.height = 896;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(landscape(choose([0, 1, 2])), 0, 0);
    const image = ctx.getImageData(0, 0, 896, 896);
    const bits = await seal(
      secret,
      payload.type,
      payload.data,
      (896 * 896 * 3) / 64
    );
    if (n !== run) return;
    transform(image, 26, bits);
    ctx.putImageData(image, 0, 0);
    sample.png = await encode(canvas, 'image/png');
    sample.jpg = await encode(canvas, 'image/jpeg', 0.94);
    if (n !== run) return;
    $('demoSize').textContent =
      '896 × 896 · ' +
      payload.data.length.toLocaleString('en-US') +
      ' / 3,407 bytes embedded';
    $('demoKey').value = secret;
    $('demoCanvas').hidden = false;
    $('demoResults').hidden = false;
    $('again').disabled = false;
    await checks(sample);
  } catch (e) {
    if (n === run || active?.payload === payload) {
      clear();
      $('demoStatus').textContent = e.message;
    }
  }
}
$('examples').onclick = () => {
  $('lab').showModal();
  generate(true);
};
$('dismiss').onclick = () => $('lab').close();
$('lab').onclose = () => {
  clear();
  $('demoMessage').value = '';
};
$('scenario').onchange = $('again').onclick = () => generate(true);
$('demoMessage').oninput = () => {
  clear();
  $('demoCount').textContent =
    utf.encode($('demoMessage').value).length + ' / 2,291 bytes';
  $('demoStatus').textContent =
    'Run your message to generate a new cover and key.';
};
$('custom').onclick = () => generate(false);
$('retest').onclick = () => {
  const s = active;
  checks(s).catch((e) => {
    if (s === active) {
      $('demoStatus').textContent = e.message;
      $('retest').disabled = false;
    }
  });
};
$('seeKey').onclick = () => {
  const reveal = $('demoKey').type === 'password';
  $('demoKey').type = reveal ? 'text' : 'password';
  $('seeKey').textContent = reveal ? 'Mask' : 'Show';
};
$('copyDemo').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('demoKey').value);
    $('demoStatus').textContent = 'Example key copied.';
  } catch {
    $('demoStatus').textContent = 'Show the example key and copy it manually.';
  }
};
