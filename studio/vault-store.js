// Private keys remain native, non-extractable CryptoKeys. The local AES key
// protects record contents, but is accessible to scripts on this origin.
let db, root;
function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function change(store, method, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    tx.objectStore(store)[method](value);
  });
}
export async function init() {
  const req = indexedDB.open('didme.vault', 2);
  req.onupgradeneeded = () => {
    for (const name of ['keys', 'messages', 'local', 'resources', 'payloads'])
      if (!req.result.objectStoreNames.contains(name))
        req.result.createObjectStore(name, { keyPath: 'id' });
  };
  db = await request(req);
  db.onversionchange = () => db.close();
  const getRoot = () =>
    request(db.transaction('local').objectStore('local').get('root'));
  let record = await getRoot();
  if (!record) {
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    // Simultaneous tabs can race on first open. Never overwrite a root.
    try {
      await change('local', 'add', { id: 'root', key });
    } catch (e) {
      if (e.name !== 'ConstraintError') throw e;
    }
    record = await getRoot();
  }
  root = record.key;
}
export const list = (store) =>
  request(db.transaction(store).objectStore(store).getAll());
export const put = (store, item) =>
  change(store, store === 'keys' ? 'add' : 'put', item);
export const remove = (store, id) => change(store, 'delete', id);
const params = (id, iv) => ({
  name: 'AES-GCM',
  iv,
  additionalData: new TextEncoder().encode(id)
});
export async function protect(id, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    params(id, iv),
    root,
    typeof value === 'string' ? new TextEncoder().encode(value) : value
  );
  return { iv, cipher };
}
export async function read({ id, iv, cipher, binary }) {
  const bytes = new Uint8Array(
    await crypto.subtle.decrypt(params(id, iv), root, cipher)
  );
  if (binary) return bytes;
  const value = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  // Earlier saved files used Base64 text. Read them without rewriting storage.
  if (binary === undefined && /^data:[^,]*;base64,/i.test(value)) {
    try {
      return Uint8Array.from(atob(value.slice(value.indexOf(',') + 1)), (c) =>
        c.charCodeAt(0)
      );
    } catch {
      return value;
    }
  }
  return value;
}

// Keep large encrypted payloads out of list queries. Commit both records together.
export async function saveResource(meta, bytes, newIssuer) {
  const payload = bytes && {
    id: meta.id,
    binary: true,
    ...(await protect(meta.id, bytes))
  };
  return new Promise((resolve, reject) => {
    const stores = ['resources', 'payloads'];
    if (newIssuer) stores.push('local');
    const tx = db.transaction(stores, 'readwrite');
    if (newIssuer) tx.objectStore('local').add(newIssuer);
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    for (const [store, value] of [
      ['resources', meta],
      ['payloads', payload]
    ]) {
      const table = tx.objectStore(store);
      if (payload) table.put(value);
      else table.delete(meta.id);
    }
  });
}
// First-run setup is atomic: a failed write never leaves only half a vault.
export async function saveStarterVault(keys, certificates, issuer) {
  const payloads = await Promise.all(certificates.map(async ({ meta, bytes }) => ({
    id: meta.id,
    binary: true,
    ...(await protect(meta.id, bytes))
  })));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['keys', 'resources', 'payloads', 'local'], 'readwrite');
    const secrets = tx.objectStore('keys');
    let created = false;
    tx.oncomplete = () => resolve(created);
    tx.onabort = () => reject(tx.error ?? Error('Could not save starter items.'));
    const existing = secrets.getAll();
    existing.onsuccess = () => {
      // Re-check inside the transaction so simultaneous tabs cannot seed twice.
      if (existing.result.some((k) => k.alg === 'Passphrase' || k.publicKey)) return;
      for (const key of keys) secrets.add(key);
      for (const { meta } of certificates) tx.objectStore('resources').add(meta);
      for (const payload of payloads) tx.objectStore('payloads').add(payload);
      tx.objectStore('local').add(issuer);
      created = true;
    };
  });
}
export async function resourceBytes(id) {
  return read(
    await request(db.transaction('payloads').objectStore('payloads').get(id))
  );
}

// Present both existing encrypted record layouts as files without rewriting data.
export async function files(resources = null) {
  const [saved, stored] = await Promise.all([
    list('messages'),
    resources ?? list('resources')
  ]);
  return [
    ...saved.map((item) => ({
      ...item,
      type: 'files',
      format: item.format || (item.binary ? 'Binary' : 'Text')
    })),
    ...stored
      .filter((item) => item.type === 'files')
      .map((item) => ({ ...item, binary: true, separatePayload: true }))
  ].sort((a, b) => b.created - a.created);
}
export const openFile = (item) =>
  item.separatePayload ? resourceBytes(item.id) : read(item);
export const deleteFile = (item) =>
  item.separatePayload ? saveResource(item, null) : remove('messages', item.id);
export async function storeFile(meta, bytes, previous) {
  if (previous?.separatePayload)
    return saveResource({ ...meta, type: 'files' }, bytes);
  return put('messages', { ...meta, ...(await protect(meta.id, bytes)) });
}

// Upgrade old image records without resurrecting an image deleted in another tab.
export async function cacheCertificate(id, certificateId, savedBundle) {
  const tx = db.transaction('resources', 'readwrite');
  const table = tx.objectStore('resources');
  const record = await request(table.get(id));
  if (record?.certificateId === certificateId && !record.savedBundle)
    await request(table.put({ ...record, savedBundle }));
}
