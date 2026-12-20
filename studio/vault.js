import { wordlist } from '@scure/bip39/wordlists/english';
import { cmsInfo } from './cms.js';
import { downloadInfo, hideFile, prepareImage, decodeCarrier } from './ui.js';
import { city } from './city.js';
import { dimensions, raster } from './pixels.js';
import { issueCertificate, canIssue, issuerCreated } from './issue.js';
import {
  dashboard,
  archiveCert,
  archiveCertificateImage,
  certificateRecord
} from './dashboard.js';
let refresh, render;
import { setupModel } from './auraspeak/model.js';
import { codeName, isCodeName } from './codewords.js';
import { setupAuraspeak } from './auraspeak/vault.js';
import './snow.js';
import {
  init,
  list,
  put,
  remove,
  protect,
  read,
  files,
  openFile,
  deleteFile,
  storeFile,
  saveStarterVault
} from './vault-store.js';
import {
  DSA,
  KEM,
  generate,
  spki,
  importPublic,
  pem,
  publicBytes,
  digest,
  hex,
  decode
} from './vault-crypto.js';
const $ = (id) => document.getElementById(id);
if (location.protocol === 'file:') $('studioLink').href = 'studio.html';
const api = crypto.subtle,
  ids = { dsa: DSA, kem: KEM };
let selected,
  current,
  activeFile,
  artifact,
  dirty = false;
const maxBytes = 65536;
function status(text, error = false) {
  clearTimeout(status.timer);
  if (text) status.timer = setTimeout(() => status(''), error ? 12000 : 4500);
  $('status').className = error ? 'error' : '';
  $('status').textContent = text;
}
function action(button, fn) {
  const el = typeof button === 'string' ? $(button) : button;
  el.onclick = async () => {
    status('');
    el.disabled = true;
    try {
      await fn();
    } catch (e) {
      status(e.message || 'This operation failed.', true);
    } finally {
      el.disabled = false;
    }
  };
}
function download(name, bytes) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([bytes], { type: 'application/octet-stream' })
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    status('Copied to clipboard.');
  } catch {
    throw Error('Clipboard unavailable. Allow clipboard access and try again.');
  }
}
function pick(handler) {
  const el = $('picker');
  el.value = '';
  el.onchange = async () => {
    const file = el.files[0];
    if (!file) return;
    try {
      if (!file.size || file.size > maxBytes)
        throw Error('Choose a file between 1 and 65,536 bytes.');
      await handler(new Uint8Array(await file.arrayBuffer()), file);
    } catch (e) {
      status(e.message, true);
    }
  };
  el.click();
}
const text = (bytes) => new TextDecoder().decode(bytes);
// Retain the original line endings until the user edits the text.
let attachment, originalText;
const messageBytes = () =>
  attachment || new TextEncoder().encode(originalText ?? $('body').value);
function message() {
  const bytes = messageBytes();
  if (!bytes.length || bytes.length > maxBytes)
    throw Error('Enter 1 to 65,536 bytes.');
  return { bytes };
}
function clearArtifact() {
  artifact = null;
  $('artifact').hidden = true;
  $('report').textContent = '';
}
let downloadRevision = 0;
function bodyDownload(bytes) {
  const ext = $('messageName')
    .value.trim()
    .match(/\.([a-z0-9]{1,8})$/i)?.[1];
  return downloadInfo(new Blob([bytes]), ext || (attachment ? 'bin' : 'txt'));
}
function update() {
  clearArtifact();
  const bytes = messageBytes();
  $('size').textContent = bytes.length.toLocaleString('en-US') + ' bytes';
  const revision = ++downloadRevision;
  const save = $('saveBody');
  save.textContent = 'Download';
  if (current && bytes.length && bytes.length <= maxBytes)
    bodyDownload(bytes).then(({ text }) => {
      if (revision === downloadRevision) save.textContent = 'Download ' + text;
    });
}
function entry(name, meta, active, click) {
  const button = document.createElement('button');
  button.className = 'entry';
  button.textContent = name;
  button.setAttribute('aria-pressed', String(active));
  const sub = document.createElement('small');
  sub.textContent = meta;
  button.append(sub);
  action(button, click);
  return button;
}
async function keys(id) {
  $('secretValue').hidden = true;
  $('secretValue').textContent = '';
  $('revealSecret').textContent = 'Reveal';
  const items = (await list('keys')).sort((a, b) => b.created - a.created);
  selected = items.find((k) => k.id === id) || items[0];
  $('keyCount').textContent = items.length;
  const saved = items.filter((k) => k.alg === 'Passphrase');
  for (const [select, group] of [
    ['savedPhrase', 'savedSecrets'],
    ['auraPhrase', 'auraSaved']
  ]) {
    const previous = $(select).value;
    $(group).hidden = !saved.length;
    $(select).replaceChildren(
      new Option('Enter a passphrase below', ''),
      ...saved.map((k) => new Option(k.name, k.id))
    );
    if (saved.some((k) => k.id === previous)) $(select).value = previous;
  }

  $('keys').replaceChildren(
    ...items.map((k) =>
      entry(
        k.name,
        k.alg === 'Passphrase'
          ? 'Passphrase · ' + k.id.slice(0, 10)
          : k.alg +
              ' · ' +
              (k.alg === 'Studio'
                ? 'Shared secret'
                : k.privateKey
                ? 'Key pair'
                : k.certificate
                ? 'Public key from certificate'
                : 'Public key') +
              ' · ' +
              k.id.slice(0, 10),
        k === selected,
        () => keys(k.id)
      )
    )
  );
  if (!selected) $('keys').textContent = 'No saved secrets yet.';
  $('keyInfo').hidden = !selected;
  $('ops').hidden = !selected?.publicKey;
  const phrase = selected?.alg === 'Passphrase';
  $('secretTools').hidden = !selected || !!selected.publicKey;
  $('deleteKey').textContent = 'Delete secret';
  clearArtifact();
  const studioKey = selected?.alg === 'Studio';
  $('copyHex').hidden = !studioKey;
  $('useProseSecret').hidden = !phrase;
  if (!selected) return;
  const studio = selected.alg === 'Studio',
    signing = selected.alg === DSA;
  $('fingerprint').textContent = phrase
    ? '12-word passphrase · stored encrypted'
    : studio
    ? 'Shared studio key · stored encrypted'
    : selected.certFingerprint
    ? 'Certificate SHA-256 · ' + selected.certFingerprint
    : 'Public key SHA-256 · ' + selected.id;
  $('exportKey').hidden = studio || phrase;
  $('copySecret').hidden = !!selected.publicKey;
  $('copySecret').textContent = phrase ? 'Copy passphrase' : 'Copy secret';
  $('active').textContent = selected.name + ' / ' + selected.alg;
  $('opHelp').textContent = signing
    ? selected.privateKey
      ? 'Sign the current message or verify a detached signature against it.'
      : 'Verify a detached signature against the current message.'
    : 'Exchange a shared secret with this key. Compare its SHA-256 digest separately. This does not encrypt the message.';
  $('produce').textContent = signing ? 'Sign message' : 'Encapsulate';
  $('consume').textContent = signing ? 'Verify signature' : 'Decapsulate';
  $('produce').hidden = signing && !selected.privateKey;
  $('consume').hidden = !signing && !selected.privateKey;
}
// Display labels are independent of key material and never used as identifiers.
function nickname(items) {
  const base = codeName();
  const used = new Set(items.map((k) => k.name.toLowerCase()));
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = base + ' ' + i;
  return name;
}
async function storeKey(alg, pair, secret) {
  const id = secret
    ? crypto.randomUUID()
    : hex(await digest(await spki(pair.publicKey)));
  const items = await list('keys');
  if (items.some((k) => k.id === id))
    throw Error('This public key is already saved.');
  const name = $('keyName').value.trim() || nickname(items);
  const record = {
    id,
    name,
    alg,
    created: Date.now(),
    ...(secret ? await protect(id, secret) : pair)
  };
  await put('keys', record);
  $('keyName').value = $('keyInput').value = '';
  $('imports').open = false;
  await keys(id);
  await refresh?.();
  if (location.hash.startsWith('#/secrets/')) location.hash = '/secrets/' + id;
  status(
    name +
      (pair?.certificate
        ? ' saved with its certificate. Verify the certificate fingerprint separately.'
        : ' saved in this browser.')
  );
  return id;
}
async function rawKey() {
  if (selected?.alg !== 'Studio')
    throw Error('Select a 256-bit studio key first.');
  const secret = await read(selected);
  return decode(secret.slice(3).replaceAll('-', '+').replaceAll('_', '/'));
}
// Independent uniform draws from 2,048 words. This is not a wallet mnemonic.
function randomPhrase() {
  return Array.from(
    crypto.getRandomValues(new Uint16Array(12)),
    (v) => wordlist[v & 2047]
  ).join(' ');
}
action('phrase', () => storeKey('Passphrase', null, randomPhrase()));
let draft;
function prepareCertificate(pair, phrases = [], issuers = []) {
  draft?.image?.close();
  draft = null;
  $('certBuilder').hidden = !pair;
  $('certBuilder').inert = false;
  $('certPreview').width = 1;
  $('certPreview').hidden = true;
  $('certDrop').firstElementChild.hidden = false;
  $('certPhrase').replaceChildren(
    new Option('Select a passphrase', ''),
    ...phrases.map((k) => new Option(k.name, k.id))
  );
  if (!pair) return;
  issuers.sort((a, b) => issuerCreated(b) - issuerCreated(a));
  $('certIssuer').replaceChildren(
    new Option('Single-use issuer', ''),
    new Option('Create reusable issuer…', 'new'),
    ...issuers.map(
      (i) =>
        new Option(
          i.name +
            ' · ' +
            i.id.slice(7, 15) +
            (canIssue(i) ? '' : ' · unavailable'),
          i.id
        )
    )
  );
  $('certIssuer').value = issuers.find(canIssue)?.id || 'new';
  const subjectName = isCodeName(pair.name) ? pair.name : nickname(issuers);
  const issuerName = nickname([...issuers, { name: subjectName }]);
  $('issuerName').value = issuerName;
  $('certIssuer').options[0].textContent = 'Single-use issuer · ' + issuerName;
  $('subjectName').textContent = 'Certificate subject · ' + subjectName;
  draft = { pair, version: 0, issuers, subjectName, issuerName };
  updateCertificate();
}
function updateCertificate(error) {
  const mode = $('certIssuer').value;
  const creating = mode === 'new';
  const issuer = draft?.issuers.find((i) => i.id === mode);
  const unavailable = issuer && !canIssue(issuer);
  $('issuerName').hidden = !creating;
  $('forgetIssuer').hidden = !issuer;
  $('issuerHelp').textContent = creating
    ? 'Creates a new ML-DSA signing key in this browser. The issuer name appears on certificates and the issuer is valid for one year.'
    : issuer
    ? 'Valid until ' +
      new Date(issuer.expires).toLocaleDateString() +
      '. Retiring deletes the signing key and keeps existing certificates verifiable.'
    : 'The signing key is discarded after issuing one certificate.';
  if (creating && !$('issuerName').value.trim())
    error ||= 'Enter an issuer name.';
  if (unavailable)
    error ||=
      'Choose an issuer with a signing key and at least 24 hours remaining.';
  const hasPhrase = !!$('certPhrase').value;
  const hasImage = !!draft?.image;
  const unsupported = $('dsa').disabled;
  $('makeCert').disabled = !!error || unsupported || !hasPhrase || !hasImage;
  $('certProgress').textContent =
    error ||
    (unsupported
      ? 'Certificate creation requires ML-DSA-65.'
      : !hasPhrase
      ? 'Select or generate a passphrase.'
      : !hasImage
      ? 'Upload an image or generate a city.'
      : 'Ready to create and verify the image.');
}
$('certIssuer').onchange = $('issuerName').oninput = () => updateCertificate();
action('forgetIssuer', async () => {
  const id = $('certIssuer').value;
  const state = draft;
  const issuer = state.issuers.find((i) => i.id === id);
  if (
    !issuer ||
    !confirm(
      'Permanently delete the signing key for ' +
        issuer.name +
        '? Existing certificates will remain verifiable.'
    )
  )
    return;
  await remove('local', id);
  if (state !== draft) return;
  state.issuers = state.issuers.filter((i) => i.id !== id);
  $('certIssuer').selectedOptions[0].remove();
  $('certIssuer').value = state.issuers.find(canIssue)?.id || 'new';
  updateCertificate();
});
$('certPhrase').onchange = () => updateCertificate();
async function chooseImage(file) {
  const state = draft;
  if (!state || state.busy) return;
  const version = ++state.version;
  state.image?.close();
  state.image = null;
  $('certPreview').hidden = true;
  $('certDrop').firstElementChild.hidden = false;
  updateCertificate('Preparing image…');
  try {
    const image = file
      ? await decodeCarrier(file)
      : await createImageBitmap(city());
    if (state !== draft || state.version !== version) {
      image.close();
      return;
    }
    const [w, h] = dimensions(image.width, image.height, true);
    const preview = $('certPreview');
    preview.width = w;
    preview.height = h;
    preview.getContext('2d').drawImage(raster(image, w, h), 0, 0);
    preview.hidden = false;
    $('certDrop').firstElementChild.hidden = true;
    state.image = image;

    updateCertificate();
  } catch (e) {
    if (state === draft && state.version === version)
      updateCertificate(e.message);
  }
}
$('certDrop').onclick = $('certUpload').onclick = () => $('certInput').click();
$('certInput').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) chooseImage(file);
};
$('certCity').onclick = () => chooseImage();
$('certDrop').ondragover = (e) => e.preventDefault();
$('certDrop').ondrop = (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (file) chooseImage(file);
};
action('newCertPhrase', async () => {
  const state = draft;
  const { name, id } = await savePhrase(randomPhrase());
  if (draft !== state) return;
  $('certPhrase').add(new Option(name, id));
  $('certPhrase').value = id;
  updateCertificate();
});
$('makeCert').onclick = async () => {
  const state = draft;
  const phraseId = $('certPhrase').value;
  if (!state?.image || !phraseId || state.busy) return;
  state.busy = true;
  $('certBuilder').inert = true;
  $('makeCert').disabled = true;
  $('certProgress').textContent =
    'Creating certificate and checking image recovery…';
  const { pair, image } = state;
  try {
    const phrase = (await list('keys')).find(
      (k) => k.id === phraseId && k.alg === 'Passphrase'
    );
    if (!phrase) throw Error('Select a saved passphrase.');
    const secret = await read(phrase);
    if (state !== draft) return;
    const mode = $('certIssuer').value;
    const saved =
      mode.startsWith('issuer/') &&
      (await list('local')).find((i) => i.id === mode);
    const nameInput = mode === 'new' ? $('issuerName').value.trim() : '';
    if (mode && !saved && !nameInput) throw Error('Choose a local issuer.');
    const { bundle, ca, newIssuer } = await issueCertificate(pair, {
      saved,
      subjectName: state.subjectName,
      issuerName: nameInput || state.issuerName,
      reusable: mode === 'new'
    });
    if (state !== draft) return;
    const prepared = await prepareImage(image, secret, bundle);
    if (state !== draft) return;
    const name = pair.id.slice(0, 12) + '.p7b';
    const imageId = await archiveCertificateImage(
      bundle,
      name,
      ca,
      prepared,
      phraseId,
      newIssuer
    );
    if (state !== draft) return;
    status('');
    location.hash = '/files/' + imageId;
  } catch (e) {
    if (state === draft) updateCertificate(e.message);
  } finally {
    state.busy = false;
    if (state === draft) $('certBuilder').inert = false;
  }
};
$('savedPhrase').onchange = async () => {
  const id = $('savedPhrase').value;
  if (!id) {
    $('key').value = '';
    $('key').dispatchEvent(new Event('input'));
    return;
  }
  try {
    const item = (await list('keys')).find(
      (k) => k.id === id && k.alg === 'Passphrase'
    );
    if (!item) throw Error('That secret is no longer available.');
    const secret = await read(item);
    if ($('savedPhrase').value !== id) return;
    if (fillSecret($('key'), secret)) $('show').textContent = 'Show';
    else $('savedPhrase').value = '';
  } catch (e) {
    status(e.message, true);
  }
};
async function initializeVault() {
  const saved = await list('keys');
  if (saved.some((k) => k.alg === 'Passphrase' || k.publicKey)) return false;
  const now = Date.now();
  const id = crypto.randomUUID();
  const starter = [{
    id,
    name: nickname(saved),
    alg: 'Passphrase',
    created: now,
    ...(await protect(id, randomPhrase()))
  }];
  const certificates = [];
  let issuer;
  const issuerName = nickname([...saved, ...starter]);
  for (const alg of [DSA, KEM]) {
    const name = nickname([...saved, ...starter, { name: issuerName }]);
    const keys = await generate(alg).catch((error) => {
      if (error.name === 'NotSupportedError')
        throw Error('Open the vault in a browser that supports ML-DSA and ML-KEM.');
      throw error;
    });
    const pair = {
      id: hex(await digest(await spki(keys.publicKey))),
      alg,
      name,
      created: now,
      ...keys
    };
    const { bundle, ca, newIssuer } = await issueCertificate(pair, {
      subjectName: name,
      issuerName,
      saved: issuer,
      reusable: !issuer
    });
    issuer ||= newIssuer;
    certificates.push({
      meta: { ...(await certificateRecord(bundle, name, ca)), downloadExtension: 'p7b' },
      bytes: bundle
    });
    starter.push(pair);
  }
  const created = await saveStarterVault(starter, certificates, issuer);
  await keys();
  return created;
}
async function savePhrase(secret) {
  const id = crypto.randomUUID();
  const name = nickname(await list('keys'));
  await put('keys', {
    id,
    name,
    alg: 'Passphrase',
    created: Date.now(),
    ...(await protect(id, secret))
  });
  await keys(selected?.id);
  await refresh();
  return { name, id };
}
action('freshPhrase', async () => {
  if ($('key').value && !confirm('Replace the current secret?')) return;
  const secret = randomPhrase();
  const { name, id } = await savePhrase(secret);
  $('savedPhrase').value = id;
  $('key').type = 'password';
  $('key').value = secret;
  $('show').textContent = 'Show';
  $('key').dispatchEvent(new Event('input'));
  status('Passphrase saved in Secrets as ' + name + '.');
});
action('revealSecret', async () => {
  const value = $('secretValue');
  const item = selected,
    path = location.hash;
  const secret = value.hidden ? await read(item) : '';
  if (selected !== item || location.hash !== path) return;
  value.textContent = secret;
  value.hidden = !secret;
  $('revealSecret').textContent = secret ? 'Conceal' : 'Reveal';
});
function fillSecret(input, value, prepare) {
  if (
    input.value &&
    input.value !== value &&
    !confirm('Replace the current secret?')
  )
    return false;
  prepare?.();
  input.type = 'password';
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}
function fillAuraPhrase(value) {
  if (!fillSecret($('auraSecret'), value)) return false;
  $('auraShow').textContent = 'Show passphrase';
  return true;
}
action('useProseSecret', async () => {
  if (selected?.alg !== 'Passphrase') return;
  const item = selected;
  if (!fillAuraPhrase(await read(item))) return;
  $('auraPhrase').value = item.id;
  location.hash = '/text-stego/hide';
});
$('auraPhrase').onchange = async () => {
  const id = $('auraPhrase').value;
  try {
    const item =
      id &&
      (await list('keys')).find((k) => k.id === id && k.alg === 'Passphrase');
    if (id && !item) throw Error('That passphrase is no longer available.');
    const value = item ? await read(item) : '';
    if ($('auraPhrase').value === id && !fillAuraPhrase(value))
      $('auraPhrase').value = '';
  } catch (e) {
    status(e.message, true);
  }
};
action('auraGenerate', async () => {
  if ($('auraSecret').value && !confirm('Replace the current passphrase?'))
    return;
  const phrase = randomPhrase();
  const { name, id } = await savePhrase(phrase);
  $('auraSecret').value = '';
  fillAuraPhrase(phrase);
  $('auraPhrase').value = id;
  status('Passphrase saved in Secrets as ' + name + '.');
});
action('auraShow', () => {
  const input = $('auraSecret');
  const reveal = input.type === 'password';
  input.type = reveal ? 'text' : 'password';
  $('auraShow').textContent = reveal ? 'Mask passphrase' : 'Show passphrase';
});
action('auraCopy', () => {
  if (!$('auraSecret').value)
    throw Error('Enter or generate a passphrase first.');
  return copy($('auraSecret').value);
});
action('copyHex', async () => copy(hex(await rawKey())));
for (const [id, alg] of Object.entries(ids))
  action(id, async () => storeKey(alg, await generate(alg)));
async function importKey(bytes) {
  const file = bytes;
  const bundle = cmsInfo(file);
  if (bundle?.spki) await archiveCert(file, bundle.label + '.p7b');
  bytes = bundle?.spki || publicBytes(bytes);
  for (const alg of [DSA, KEM]) {
    let publicKey;
    try {
      publicKey = await importPublic(bytes, alg);
    } catch {
      continue;
    }
    return storeKey(
      alg,
      bundle?.spki
        ? {
            publicKey,
            certificate: file,
            certFingerprint: hex(await digest(bundle.certificate))
              .toUpperCase()
              .match(/../g)
              .join(':')
          }
        : { publicKey }
    );
  }
  throw Error(
    'Choose an ML-DSA-65 or ML-KEM-768 certificate (.p7b) or public key (DER or PEM).'
  );
}
action('importKey', () =>
  importKey(new TextEncoder().encode($('keyInput').value.trim()))
);
action('keyFile', () => pick(importKey));
action('exportKey', async () =>
  download(
    selected.id.slice(0, 12) + '.pem',
    pem(await spki(selected.publicKey))
  )
);
action('copySecret', async () => copy(await read(selected)));
action('deleteKey', async () => {
  if (
    !confirm(
      'Permanently delete ' +
        selected.name +
        '?' +
        (selected.privateKey ? ' The private key will be lost.' : '')
    )
  )
    return;
  await remove('keys', selected.id);
  await keys();
  await refresh?.();
  if (location.hash.startsWith('#/secrets/')) location.hash = '/secrets';
});
function edit(id, title = '', body = '', file) {
  activeFile = file;
  current = id;
  dirty = false;
  $('messageName').value = title;
  attachment = body instanceof Uint8Array ? body : null;
  originalText = attachment ? undefined : body;
  $('body').readOnly = !!attachment;
  $('body').value = attachment ? '' : body;
  $('body').placeholder = attachment
    ? 'Binary file loaded. Choose New to write text.'
    : 'Write a message or import a file…';
  $('save').textContent = id ? 'Update file' : 'Save file';
  update();
}
function canReplace() {
  return !dirty || confirm('Discard the unsaved file changes?');
}
async function messages() {
  const items = await files();
  $('msgCount').textContent = items.length;
  $('messages').replaceChildren();
  if (!items.length) $('messages').textContent = 'No saved files yet.';
  for (const m of items) {
    const row = document.createElement('div');
    const open = entry(
      m.name,
      m.size + ' bytes · ' + new Date(m.created).toLocaleString(),
      current === m.id,
      async () => {
        if (!canReplace()) return;
        edit(m.id, m.name, await openFile(m), m);
        await messages();
      }
    );
    const del = document.createElement('button');
    del.className = 'danger';
    del.textContent = 'Delete';
    action(del, async () => {
      if (!confirm('Delete ' + m.name + ' from this browser?')) return;
      await deleteFile(m);
      await refresh?.();
      if (location.hash === '#/files/' + m.id) location.hash = '/files';
      if (m.id === current) edit();
      await messages();
    });
    row.append(open, del);
    $('messages').append(row);
  }
}
$('body').oninput = $('messageName').oninput = (event) => {
  if (event.target === $('body')) originalText = undefined;
  dirty = true;
  update();
};
action('file', () =>
  pick((bytes, file) => {
    if (messageBytes().length && !confirm('Replace the current file?')) return;
    edit(current, $('messageName').value || file.name, bytes, {
      ...activeFile,
      format: 'Binary'
    });
    dirty = true;
  })
);
action('saveBody', async () => {
  const { bytes } = message();
  const name = current
    ? (await bodyDownload(bytes)).name
    : $('messageName').value.trim() || (attachment ? 'file.bin' : 'file.txt');
  download(name, bytes);
});
action('new', async () => {
  if (canReplace()) {
    edit();
    await messages();
  }
});
action('save', async () => {
  const { bytes } = message(),
    id = current || crypto.randomUUID();
  const name =
      $('messageName').value.trim() ||
      id.slice(0, 8) + (attachment ? '.bin' : '.txt'),
    body = attachment || (originalText ?? $('body').value);
  const meta = {
    id,
    name,
    created: Date.now(),
    size: bytes.length,
    binary: !!attachment,
    format: attachment ? activeFile?.format || 'Binary' : 'Text'
  };
  await storeFile(meta, bytes, activeFile);
  edit(id, name, body, {
    ...meta,
    separatePayload: activeFile?.separatePayload
  });
  await messages();
  await refresh?.();
  if (location.hash.startsWith('#/files/')) {
    if (location.hash === '#/files/' + id) await render();
    else location.hash = '/files/' + id;
  }
  status('File saved in this browser.');
});
function showArtifact(bytes, label, report) {
  artifact = { bytes: new Uint8Array(bytes), label };
  $('artifact').hidden = false;
  $('exportArtifact').textContent = 'Download ' + label;
  $('report').textContent = report;
}
async function sharedHash(shared) {
  return 'Shared secret SHA-256 · ' + hex(await digest(shared));
}
action('produce', async () => {
  clearArtifact();
  const key = selected;
  if (key.alg === DSA) {
    const { bytes } = message();
    const sig = await api.sign(DSA, key.privateKey, bytes);
    if (!(await api.verify(DSA, key.publicKey, sig, bytes)))
      throw Error('Signature check failed.');
    showArtifact(sig, 'signature', 'Verified · ' + sig.byteLength + ' bytes');
  } else {
    const { sharedKey, ciphertext } = await api.encapsulateBits(
      KEM,
      key.publicKey
    );
    showArtifact(ciphertext, 'ciphertext', await sharedHash(sharedKey));
  }
});
action('consume', () =>
  pick(async (bytes) => {
    clearArtifact();
    if (selected.alg === DSA) {
      if (!(await api.verify(DSA, selected.publicKey, bytes, message().bytes)))
        throw Error('Signature does not match this key and message.');
      showArtifact(bytes, 'signature', 'Signature verified.');
    } else {
      const shared = await api.decapsulateBits(KEM, selected.privateKey, bytes);
      showArtifact(bytes, 'ciphertext', await sharedHash(shared));
    }
  })
);
action('exportArtifact', () =>
  download(artifact.label + '.bin', artifact.bytes)
);
action('hideArtifact', () => hideFile(artifact.bytes, artifact.label + '.bin'));
async function start() {
  $('desk').inert = true;
  if (!api)
    throw Error('Open the vault over HTTPS or localhost to use WebCrypto.');
  const available = await Promise.all(
    [DSA, KEM].map(async (alg) => {
      try {
        await generate(alg);
        return true;
      } catch {
        return false;
      }
    })
  );
  $('dsa').disabled = !available[0];
  $('kem').disabled = !available[1];
  $('support').textContent = available.every(Boolean)
    ? 'Native WebCrypto · ML-DSA-65 and ML-KEM-768 available'
    : 'This browser does not support all key types. Unavailable options are disabled.';
  await init();
  const model = $('localModel');
  function startModel() {
    if (!model.open) return;
    model.removeEventListener('toggle', startModel);
    setupModel();
  }
  model.addEventListener('toggle', startModel);
  startModel();
  setupAuraspeak({
    messageBytes,
    copy,
    useMessage(value) {
      if (!canReplace()) return false;
      edit(undefined, '', value);
      dirty = Boolean(value);
      messages();
      $('body').focus();
      return true;
    }
  });
  await keys();
  await messages();
  // Index certificates attached to keys by older versions once.
  if (!(await list('local')).some((r) => r.id === 'indexedCertificates')) {
    for (const key of await list('keys')) {
      if (key.certificate && cmsInfo(key.certificate)?.spki)
        await archiveCert(key.certificate, key.name + '.p7b');
    }
    await put('local', { id: 'indexedCertificates' });
  }
  update();
  ({ refresh, render } = await dashboard({
    generatePhrase: () => savePhrase(randomPhrase()),
    initializeVault,
    download,
    status,
    importKey,
    selectKey: keys,
    prepareCertificate,
    refreshFiles: messages,
    selectedId: () => selected?.id,
    async selectMessage(m, force = false) {
      if (m?.id && current === m.id) return true;
      if (!force && !canReplace()) return false;
      edit(m?.id, m?.name, m ? await openFile(m) : '', m);
      await messages();
      return true;
    }
  }));
  $('desk').inert = false;
}
start().catch((e) => {
  status('Vault unavailable · ' + e.message, true);
  clearTimeout(status.timer);
});
