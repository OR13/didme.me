import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
const url = new URL('../public/vault.html', import.meta.url).href;
async function vault(t) {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const p = await browser.newPage({ reducedMotion: 'reduce' });
  p.setDefaultTimeout(6000);
  await p.goto(url + '#/workbench');
  await p.waitForSelector('#desk:not([inert])');
  return p;
}
async function download(p, selector) {
  const [file] = await Promise.all([
    p.waitForEvent('download'),
    p.click(selector)
  ]);
  if (selector.endsWith('#exportKey'))
    assert.match(file.suggestedFilename(), /^[a-f0-9]{12}\.pem$/);
  const bytes = readFileSync(await file.path());
  if (['#downloadJpeg', '#downloadRecovered'].includes(selector)) {
    const id = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
    const ext = selector === '#downloadJpeg' ? 'jpg' : 'p7b';
    const name = id + '.' + ext;
    assert.equal(file.suggestedFilename(), name);
    assert.equal(
      await p.textContent(selector),
      'Download ' + ext.toUpperCase()
    );
  }
  return bytes;
}
async function upload(p, selector, buffer) {
  const [picker] = await Promise.all([
    p.waitForEvent('filechooser'),
    p.click(selector)
  ]);
  await picker.setFiles({
    name: 'test.bin',
    mimeType: 'application/octet-stream',
    buffer
  });
}
test('overview starts with one action and creates usable starter resources locally', async (t) => {
  const p = await vault(t);
  await p.setViewportSize({ width: 320, height: 720 });
  await p.goto(url + '#/overview');
  await p.waitForSelector('#getStarted');
  assert.equal(await p.locator('#shortcuts').isVisible(), false);
  assert.equal(await p.locator('#browse').isVisible(), false);
  assert.equal(await p.locator('#recent').isVisible(), false);
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 320);
  await p.click('#getStarted');
  assert.deepEqual(await p.locator('#shortcuts a').allTextContents(), [
    'Hide in images', 'Hide in text', 'Generate secrets'
  ]);
  await p.waitForSelector('#shortcuts:visible');
  assert.equal(await p.locator('#getStarted').isVisible(), false);
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 320);
  await p.reload();
  await p.waitForSelector('#shortcuts:visible');
  assert.equal(await p.locator('#routes [data-type="secrets"] span').textContent(), '3');
  await p.getByRole('link', { name: 'Hide in images', exact: true }).click();
  await p.waitForSelector('#workspace:visible');
  assert.equal(await p.locator('#savedPhrase option').count(), 2);
  await p.goto(url + '#/overview');
  await p.getByRole('link', { name: 'Hide in text', exact: true }).click();
  await p.waitForSelector('#auraPhrase');
  assert.equal(await p.locator('#auraPhrase option').count(), 2);
  await p.goto(url + '#/secrets');
  await p.waitForSelector('#records .record:nth-child(3)');
  const keyName = (algorithm) => p.locator('#records .record')
    .filter({ hasText: algorithm }).locator('b').textContent();
  const names = await Promise.all(['Passphrase', 'ML-DSA-65', 'ML-KEM-768'].map(keyName));
  const [, signing, encryption] = names;
  const codeName = /^[A-Z][a-z]+ [A-Z][a-z]+(?: [0-9]+)?$/;
  assert.equal(new Set(names).size, 3);
  for (const name of names) assert.match(name, codeName);
  await p.goto(url + '#/certificates');
  await p.locator('.certRow:nth-child(3)').waitFor();
  const subjects = await p.locator('.certRow td:first-child').allTextContents();
  assert.equal(new Set(subjects).size, 3);
  for (const subject of subjects) assert.match(subject, codeName);
  await p.getByRole('link', { name: signing, exact: true }).click();
  await p.getByRole('button', { name: 'Sign', exact: true }).waitFor();
  const certDownload = p.waitForEvent('download');
  await p.getByRole('button', { name: /^Download/ }).first().click();
  assert.match((await certDownload).suggestedFilename(), /\.p7b$/);
  await p.goto(url + '#/certificates');
  await p.getByRole('link', { name: encryption, exact: true }).click();
  await p.getByRole('button', { name: 'Encrypt', exact: true }).waitFor();
  assert.match(await p.locator('#resource').innerText(), /Available in this browser/);
  await p.goto(url + '#/overview');
  await p.getByRole('link', { name: 'Generate secrets', exact: true }).click();
  await p.waitForURL(url + '#/secrets/new');
  await p.waitForSelector('#phrase:visible');
});

test('first-run failure keeps the vault empty and can be retried', async (t) => {
  const p = await vault(t);
  await p.goto(url + '#/overview');
  await p.waitForSelector('#getStarted');
  await p.evaluate(() => {
    const original = crypto.subtle.generateKey.bind(crypto.subtle);
    crypto.subtle.generateKey = (algorithm, ...args) =>
      algorithm === 'ML-KEM-768'
        ? Promise.reject(new DOMException('Unavailable', 'NotSupportedError'))
        : original(algorithm, ...args);
  });
  await p.click('#getStarted');
  await p.waitForSelector('#status.error');
  assert.match(await p.locator('#status').innerText(), /supports ML-DSA and ML-KEM/);
  assert.equal(await p.locator('#routes [data-type="secrets"] span').textContent(), '0');
  assert.equal(await p.locator('#routes [data-type="certificates"] span').textContent(), '0');
  assert.equal(await p.locator('#getStarted').isEnabled(), true);
});

test('native WebCrypto and OpenSSL exchange in both directions', async (t) => {
  const p = await vault(t);
  const cwd = mkdtempSync(join(tmpdir(), 'vault-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = (name) => join(cwd, name);
  const openssl = (args, input) =>
    execFileSync('openssl', args.split(' '), { cwd, input });
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const msg = 'Night market 🌃';
  writeFileSync(file('message'), msg);
  await p.fill('#body', msg);
  await p.click('#dsa');
  await p.waitForSelector('#exportKey');
  writeFileSync(file('browser.pem'), await download(p, '#exportKey'));
  await p.click('#produce');
  writeFileSync(file('sig'), await download(p, '#exportArtifact'));
  openssl(
    'pkeyutl -verify -rawin -pubin -keyform PEM -inkey browser.pem -in message -sigfile sig'
  );

  async function importFromOpenSSL(alg) {
    openssl('genpkey -algorithm ' + alg + ' -out key.pem');
    const der = openssl('pkey -in key.pem -pubout -outform DER');
    await p.click('#imports summary');
    await upload(p, '#keyFile', der);
    await p.waitForFunction(
      (id) => document.querySelector('#fingerprint').textContent.includes(id),
      hash(der)
    );
  }
  await importFromOpenSSL('ML-DSA-65');
  const sig = openssl('pkeyutl -sign -rawin -inkey key.pem -in message');
  await upload(p, '#consume', sig);
  await p.waitForSelector('#artifact');
  assert.match(await p.textContent('#report'), /verified/i);

  await p.click('#kem');
  await p.waitForSelector('#produce');
  writeFileSync(file('kem.pem'), await download(p, '#exportKey'));
  const ct = openssl(
    'pkeyutl -encap -pubin -keyform PEM -inkey kem.pem -secret shared'
  );
  await upload(p, '#consume', ct);
  await p.waitForSelector('#artifact');
  assert(
    (await p.textContent('#report')).endsWith(
      hash(readFileSync(file('shared')))
    )
  );

  await importFromOpenSSL('ML-KEM-768');
  await p.click('#produce');
  const browserCT = await download(p, '#exportArtifact');
  const secret = openssl('pkeyutl -decap -inkey key.pem', browserCT);
  assert((await p.textContent('#report')).endsWith(hash(secret)));
});
test('one click saves distinct code names across reloads', async (t) => {
  const p = await vault(t);
  for (const [i, id] of ['dsa', 'kem', 'phrase', 'phrase'].entries()) {
    await p.click('#' + id);
    await p.waitForFunction(
      (n) => document.querySelectorAll('#keys .entry').length === n,
      i + 1
    );
  }
  const names = () =>
    p
      .locator('#keys .entry')
      .evaluateAll((rows) => rows.map((el) => el.firstChild.textContent));
  const before = await names();
  assert.equal(new Set(before).size, 4);
  for (const name of before)
    assert.match(name, /^[A-Z][a-z]+ [A-Z][a-z]+( [0-9]+)?$/);
  await p.reload();
  await p.waitForSelector('#keys .entry');
  assert.deepEqual(await names(), before);
  assert.equal(await p.locator('#interop, #challenge').count(), 0);
  assert.equal(
    await p.getAttribute('.sourceLink[href="https://github.com/OR13/didme.me"]', 'href'),
    'https://github.com/OR13/didme.me'
  );
});
test('stored keys and messages survive reload, public import and deletion', async (t) => {
  const p = await vault(t);
  await p.fill('#keyName', 'Signing key');
  await p.click('#dsa');
  await p.waitForSelector('#exportKey');
  const publicPem = await download(p, '#exportKey');
  await p.fill('#body', 'hello vault');
  await p.click('#save');
  await p.waitForSelector('#messages .entry');
  await p.reload();
  await p.click('#messages .entry');
  await p.waitForFunction(
    () => document.querySelector('#body').value === 'hello vault'
  );
  await p.click('#produce');
  await p.waitForSelector('#exportArtifact');
  const signature = await download(p, '#exportArtifact');
  assert.equal(signature.length, 3309);
  p.once('dialog', (d) => d.accept());
  await p.click('#deleteKey');
  await p.waitForSelector('#deleteKey', { state: 'hidden' });
  await p.click('#imports summary');
  await upload(p, '#keyFile', publicPem);
  await p.waitForSelector('#consume');
  assert.equal(await p.isVisible('#produce'), false);
  await upload(p, '#consume', signature);
  await p.waitForSelector('#artifact');
  await p.fill('#body', 'different');
  await upload(p, '#consume', signature);
  await p.waitForSelector('#status.error');
  await p.click('#kem');
  await p.waitForSelector('#produce');
  await p.click('#produce');
  await p.waitForSelector('#artifact');
  const ct = await download(p, '#exportArtifact');
  const hash = await p.textContent('#report');
  assert.equal(ct.length, 1088);
  await p.reload();
  await p.waitForSelector('#consume');
  await upload(p, '#consume', ct);
  await p.waitForSelector('#artifact');
  assert.equal(await p.textContent('#report'), hash);
  await p.click('#phrase');
  await p.waitForFunction(
    () => document.querySelector('#keyCount').textContent === '3'
  );
  p.once('dialog', (d) => d.accept());
  await p.click('#messages .danger');
  await p.waitForSelector('#messages .entry', { state: 'hidden' });
});

test('OpenSSL CMS demo certificates, recovered message and signature agree', async (t) => {
  const { images, demoCA } = JSON.parse(readFileSync('demos.json'));
  const cwd = mkdtempSync(join(tmpdir(), 'cms-interop-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (args) =>
    execFileSync('openssl', args.split(' '), {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe']
    });
  const p = await vault(t);
  for (const { body, file, kind, alg } of images) {
    const bytes = Buffer.from(body, 'base64');
    writeFileSync(join(cwd, file), bytes);
    if (kind !== 'public-key') continue;
    const cert = file.replace('.p7b', '.crt');
    run(`cms -cmsout -inform DER -in ${file} -certsout ${cert} -noout`);
    const fingerprint = run(`x509 -in ${cert} -noout -sha256 -fingerprint`)
      .toString()
      .trim()
      .split('=')[1];
    await p.click('#imports summary');
    await upload(p, '#keyFile', bytes);
    await p.waitForFunction(
      (hash) =>
        document.querySelector('#fingerprint').textContent.includes(hash),
      fingerprint
    );
    assert((await p.textContent('#keys')).includes(alg));
    const publicPem = await download(p, '#exportKey');
    assert.deepEqual(run(`x509 -in ${cert} -pubkey -noout`), publicPem);
    assert.equal(await p.locator('#hideKey').count(), 0);
    await p.click('#routes a[href="#/files"]');
    await p.click('.record:has-text("' + alg + '")');
    await p.getByText('Hide certificate in image', { exact: true }).click();
    await p.click('#make');
    await p.waitForSelector('#preview');
    assert.match(await p.textContent('#media'), /CMS.*certificate/);
    assert.equal(await p.locator('#preview').evaluate((c) => c.width), 1280);
    await p.click('#reset');
    await p.evaluate(() => {
      location.hash = '/workbench';
    });
  }
  writeFileSync(join(cwd, 'demo-ca.crt'), demoCA);
  run('verify -CAfile demo-ca.crt alice.crt bob.crt');
  for (const name of ['alice', 'bob']) {
    const cert = run(
      'x509 -in ' + name + '.crt -noout -subject -issuer -ext basicConstraints'
    ).toString();
    assert.match(cert, /issuer=CN\s*=\s*Demo-CA/);
    assert.match(cert, /CA:FALSE/);
  }
  const verify =
    'cms -verify -binary -inform DER -certfile alice.crt -CAfile demo-ca.crt -in signed.cms';
  assert.equal(run(verify).toString(), 'Meet at midnight.');
  for (const item of images.slice(2))
    assert.match(
      item.output,
      /CMS Verification successful\nMeet at midnight\./
    );
  const signed = readFileSync(join(cwd, 'signed.cms'));
  const start = signed.indexOf('Meet at midnight.');
  assert(start >= 0);
  assert(
    !readFileSync(join(cwd, 'encrypted.cms')).includes('Meet at midnight.')
  );
  signed[start] ^= 1;
  writeFileSync(join(cwd, 'signed.cms'), signed);
  assert.throws(() => run(verify));
});

test('binary messages persist byte for byte and send artifacts to image stego', async (t) => {
  const p = await vault(t);
  const raw = Buffer.from([0, 255, 10, 13, 32, 128]);
  await upload(p, '#file', raw);
  await p.waitForSelector('#body[readonly]');
  await p.click('#save');
  await p.waitForSelector('#messages .entry');
  await p.reload();
  await p.click('#messages .entry');
  await p.waitForSelector('#body[readonly]');
  assert.deepEqual(await download(p, '#saveBody'), raw);
  await p.click('#dsa');
  await p.waitForSelector('#exportKey');
  assert.equal(await p.locator('#keyInfo button:has-text("image")').count(), 0);
  await p.click('#produce');
  await p.click('#hideArtifact');
  assert.match(await p.textContent('#media'), /signature/);
  assert.equal(
    await p
      .locator('body')
      .innerText()
      .then((s) => /data URI/i.test(s)),
    false
  );
});

test('dashboard drop, local resource links and network isolation', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  const requests = [],
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (route) => {
    const req = route.request();
    if (req.url().startsWith('blob:')) return route.continue();
    requests.push([req.method(), req.url()]);
    if (req.url() === 'https://vault.test/vault/' && req.isNavigationRequest())
      return route.fulfill({
        path: new URL('../public/vault.html', import.meta.url).pathname,
        contentType: 'text/html'
      });
    return route.abort();
  });
  const base = 'https://vault.test/vault/';
  await p.goto(base);
  await p.waitForSelector('#getStarted');
  const { images } = JSON.parse(readFileSync('demos.json'));
  const cert = Buffer.from(images[0].body, 'base64');
  const der = execFileSync(
    'openssl',
    ['cms', '-cmsout', '-inform', 'DER', '-noout', '-certsout', '/dev/stdout'],
    { input: cert }
  );
  const thumb = createHash('sha256')
    .update(Buffer.from(der.toString().split('-----')[2], 'base64'))
    .digest('hex');
  const message = 'Secret message\r\nsecond line';
  const entries = [
    ['alice.p7b', images[0].body],
    ['note.txt', Buffer.from(message).toString('base64')],
    ['cover.bin', images[0].src.split(',')[1]],
    ['signed.cms', images[2].body],
    ['shared.key', Buffer.from('ab'.repeat(32)).toString('base64')]
  ];
  await p.locator('#library').evaluate((zone, entries) => {
    const dataTransfer = new DataTransfer();
    for (const [name, value] of entries)
      dataTransfer.items.add(
        new File([Uint8Array.from(atob(value), (c) => c.charCodeAt(0))], name)
      );
    for (const type of ['dragover', 'drop'])
      zone.dispatchEvent(
        new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true })
      );
  }, entries);
  await p.waitForSelector('#records .record:nth-child(4)');
  assert.equal(p.url(), base + '#/overview');
  assert.equal(await p.locator('a[href="#/all"]').count(), 0);
  assert.equal(await p.locator('#keys .entry').count(), 0);
  assert.equal(await p.locator('a[href="#/certificates"]').count(), 1);
  await p.click('.record:has-text("alice.p7b")');
  await p.waitForSelector('#resource dl');
  assert.equal(p.url(), base + '#/files/' + thumb);
  assert.deepEqual(
    await p
      .locator('#routes [aria-current="page"]')
      .evaluateAll((links) => links.map((a) => a.dataset.type)),
    ['certificates']
  );
  await p.click('#routes a[href="#/certificates"]');
  await p.waitForSelector('.certRow:has-text("Alice")');
  assert.deepEqual(await p.getByRole('columnheader').allTextContents(), [
    'Subject',
    'Thumbprint',
    'Algorithm',
    'Saved'
  ]);
  assert.equal(await p.locator('.certRow td').count(), 4);
  assert.doesNotMatch(await p.innerText('.certRow'), /Demo-CA/);
  await p.fill('#filter', 'Demo-CA');
  assert(
    (await p.innerText('.certRow')).includes(
      thumb.slice(0, 8) + '…' + thumb.slice(-8)
    )
  );
  await p.fill('#filter', thumb);
  await p.click('.certRow:has-text("Alice")');
  await p.waitForURL(base + '#/certificates/' + thumb);
  await p.reload();
  await p.waitForSelector('#resource button');
  assert.match(await p.innerText('#resource'), /CN=Alice/);
  assert.match(await p.innerText('#resource'), /No match in this vault/);
  assert.deepEqual(await download(p, '#resource .fileDownload'), cert);
  await p.getByText('Extract public key', { exact: true }).click();
  await p.waitForSelector('#exportKey');
  assert.match(p.url(), /\/#\/secrets\/[0-9a-f]{64}$/);
  assert.equal(await p.locator('a[href="#/messages"]').count(), 0);
  await p.click('a[href="#/files"]');
  await p.waitForSelector('.record:nth-child(4)');
  assert.equal(await p.locator('.record').count(), 4);
  await p.click('.record:has-text("note.txt")');
  await p.waitForSelector('#body');
  assert.equal(await p.inputValue('#body'), message.replace('\r', ''));
  assert.equal((await download(p, '#saveBody')).toString(), message);
  assert(!p.url().includes('note'));
  await p.fill('#body', 'Edited privately');
  await p.click('#save');
  await p.waitForSelector('#save:enabled');
  await p.reload();
  await p.waitForSelector('#body');
  assert.equal(await p.inputValue('#body'), 'Edited privately');
  assert.equal(await p.locator('a[href="#/images"]').count(), 0);
  await p.click('a[href="#/files"]');
  await p.click('.record:has-text("cover.bin")');
  await p
    .getByRole('button', { name: 'Reveal hidden content', exact: true })
    .click();
  await p.waitForURL(base + '#/stego/reveal');
  await p.waitForSelector('#workspace.revealView');
  await p.waitForSelector('#preview');
  await p.goBack();
  await p.waitForSelector('#resource img');
  await p.setViewportSize({ width: 320, height: 700 });
  await p.click('#menu');
  await p.click('a[href="#/files"]');
  await p.click('.record:has-text("signed.cms")');
  await p.waitForSelector('#resource button:has-text("Download CMS")');
  assert.deepEqual(
    await download(p, '#resource button:has-text("Download CMS")'),
    Buffer.from(images[2].body, 'base64')
  );
  assert.match(await p.innerText('#resource'), /signature/);
  const signedFile = p.url();
  await p.getByRole('link', { name: 'View signature', exact: true }).click();
  await p.waitForURL(/#\/signatures\/[a-f0-9-]{36}$/);
  await p
    .locator('#resource a[href="' + new URL(signedFile).hash + '"]')
    .click();
  await p.waitForURL(signedFile);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    320
  );
  assert.deepEqual(requests, Array(3).fill(['GET', base]));
  assert.deepEqual(errors, []);
});

test('existing v1 messages and local encryption key survive the dashboard upgrade', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  await p.goto(new URL('../public/studio.html', import.meta.url).href);
  await p.evaluate(async () => {
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encode = (s) => new TextEncoder().encode(s);
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: encode('old-id') },
      key,
      encode('original')
    );
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('didme.vault', 1);
      req.onupgradeneeded = () => {
        const store = (name) =>
          req.result.createObjectStore(name, { keyPath: 'id' });
        store('keys');
        store('local').add({ id: 'root', key });
        store('messages').add({
          id: 'old-id',
          name: 'Saved before upgrade',
          created: Date.now(),
          size: 8,
          binary: false,
          iv,
          cipher
        });
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
    });
  });
  await p.goto(url + '#/messages/old-id');
  await p.waitForSelector('#body');
  assert.equal(await p.inputValue('#body'), 'original');
  assert.equal(p.url(), url + '#/files/old-id');
  await p.evaluate(() => {
    location.hash = '/workbench';
  });
  await p.click('#manageKeys');
  await p.click('#createItem');
  await p.click('#phrase');
  await p.waitForSelector('#revealSecret');
  const keyURL = p.url();
  assert.match(keyURL, /#\/secrets\/[0-9a-f-]+$/);
  await p.reload();
  await p.waitForSelector('#revealSecret');
  p.once('dialog', (d) => d.accept());
  await p.click('#deleteKey');
  await p.waitForURL(url + '#/secrets');
  await p.goto(keyURL);
  await p.waitForSelector('#resource a');
  assert.match(await p.innerText('#resource'), /missing/);
});

test('Secrets generates concealed reusable passphrases for both stego flows', async (t) => {
  const p = await vault(t);
  assert.deepEqual(
    await p
      .locator('#routes [data-type]')
      .evaluateAll((links) => links.slice(1, 6).map((a) => a.dataset.type)),
    ['secrets', 'certificates', 'signatures', 'ciphertexts', 'files']
  );
  await p.click('#routes a[href="#/secrets"]');
  await p.click('#createItem');
  await p.click('#phrase');
  await p.waitForSelector('#revealSecret');
  const path = p.url();
  assert.match(path, /#\/secrets\/[a-f0-9-]{36}$/);
  assert.equal(await p.textContent('#secretValue'), '');
  await p.click('#revealSecret');
  await p.waitForSelector('#secretValue');
  const phrase = await p.innerText('#secretValue');
  assert.match(phrase, /^[a-z]+( [a-z]+){11}$/);
  await p.reload();
  await p.waitForSelector('#revealSecret');
  assert.equal(await p.textContent('#secretValue'), '');
  assert.equal(await p.locator('#keyInfo button:has-text("image")').count(), 0);
  await p.click('#routes a[href="#/stego/hide"]');
  await p.selectOption('#savedPhrase', { index: 1 });
  await p.waitForFunction(
    () => document.querySelector('#key').value.length > 0
  );
  assert.equal(await p.inputValue('#key'), phrase);
  assert.equal(await p.getAttribute('#key', 'type'), 'password');
  await p.goBack();
  await p.click('#useProseSecret');
  await p.waitForSelector('#auraSecret');
  assert.equal(await p.inputValue('#auraSecret'), phrase);
  assert.equal(await p.getAttribute('#auraSecret', 'type'), 'password');
  await p.goto(url + '#/secrets/new');
  await p.waitForSelector('#phrase');
  assert.equal(await p.locator('#shared').count(), 0);
  assert(!(await p.innerText('body')).includes(phrase));
});

test('secret ages update on the detail page and mobile list', async (t) => {
  const p = await vault(t);
  await p.goto(url + '#/secrets/new');
  await p.click('#phrase');
  const age = p.locator('#resource time');
  assert.equal(await age.textContent(), 'Just now');
  assert(await age.getAttribute('title'));
  const created = Date.parse(await age.getAttribute('datetime'));
  await p.clock.setFixedTime(new Date(created + 3600000));
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await age.textContent(), '1 hour ago');
  await p.setViewportSize({ width: 320, height: 720 });
  await p.click('#parentLink');
  const row = p.locator('.record time');
  await row.waitFor();
  assert.equal(await row.textContent(), '1 hour ago');
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 320);
});

test('Secrets keeps generation and import in separate views', async (t) => {
  const p = await vault(t);
  await p.click('#routes a[href="#/secrets"]');
  await p.click('#createItem');
  await p.waitForSelector('#phrase');
  assert(!(await p.isVisible('#imports')));
  assert(!(await p.isVisible('#browse')));
  await p.click('#parentLink');
  await p.click('#importSecret');
  await p.waitForSelector('#keyInput');
  assert(!(await p.isVisible('#phrase')));
  assert(!(await p.isVisible('#shared')));
  await p.fill('#keyInput', 'a1'.repeat(32));
  await p.click('#importKey');
  await p.waitForSelector('#status.error');
  assert.match(await p.textContent('#status'), /certificate.*public key/);
  await p.evaluate(() => {
    location.hash = '/workbench';
  });
  await p.waitForSelector('#imports summary');
  assert(!(await p.isVisible('#keyInput')));
});

test('OpenSSL verifies both vault certificates after image recovery', async (t) => {
  const p = await vault(t);
  const cwd = mkdtempSync(join(tmpdir(), 'issued-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (args, input) =>
    execFileSync('openssl', args.split(' '), {
      cwd,
      input,
      stdio: ['pipe', 'pipe', 'pipe']
    });
  let firstIssuer;
  for (const kind of ['dsa', 'kem']) {
    await p.goto(url + '#/secrets/new');
    await p.click('#' + kind);
    await p.waitForSelector('#makeCert');
    const publicKey = await download(
      p,
      '#resource dd:first-of-type #exportKey'
    );
    assert.match(
      publicKey.toString(),
      /^-----BEGIN PUBLIC KEY-----\n[\s\S]+-----END PUBLIC KEY-----\n$/
    );
    assert.equal(await p.locator('.keyFormat button').count(), 1);
    assert.equal(
      await p.locator('.keyFormat button').innerText(),
      'Download PEM'
    );
    const subjectName = await p.innerText('#pageName');
    const secretURL = p.url();
    const [first, second, third, submit] = await p
      .locator('.certFields > div, .certSubmit')
      .evaluateAll((items) => items.map((el) => el.getBoundingClientRect()));
    assert(
      first.bottom <= second.top &&
        second.bottom <= third.top &&
        third.bottom <= submit.top
    );
    assert(await p.isDisabled('#makeCert'));
    assert(!/open in workbench/i.test(await p.innerText('#resource')));
    if (kind === 'dsa') {
      assert.equal(await p.inputValue('#certIssuer'), 'new');
      assert.match(await p.inputValue('#issuerName'), /^[A-Z]\w+ [A-Z]\w+/);
      await p.fill('#issuerName', 'Blue Lantern');
      await p.click('#newCertPhrase');
      await p.waitForFunction(
        () => !!document.querySelector('#certPhrase').value
      );
      assert(await p.isDisabled('#makeCert'));
      await p.click('#certCity');
    } else {
      assert.equal(
        await p.inputValue('#certIssuer'),
        'issuer/' + createHash('sha256').update(firstIssuer).digest('hex')
      );
      await p.setInputFiles('#certInput', 'indian-head-test-pattern.png');
      await p.waitForSelector('#certPreview');
      assert(await p.isDisabled('#makeCert'));
      await p.selectOption('#certPhrase', { index: 1 });
    }
    await p.waitForSelector('#certPreview');
    await p.click('#makeCert');
    await p.waitForSelector('#downloadJpeg', { timeout: 15000 });
    assert.match(p.url(), /#\/files\/[0-9a-f-]{36}$/);
    assert.doesNotMatch(await p.innerText('#resource'), /Message survival/i);
    assert.equal(await p.locator('#resource .testline').count(), 0);
    const fileURL = p.url();
    assert.deepEqual(
      await p
        .locator('#routes [aria-current="page"]')
        .evaluateAll((links) => links.map((a) => a.dataset.type)),
      ['files']
    );
    assert.equal(await p.locator('#downloadRecovered').count(), 0);
    assert.equal(await p.innerText('#deleteFile'), 'Delete');
    const jpeg = await download(p, '#downloadJpeg');
    assert.equal(jpeg.readUInt16BE(), 0xffd8);
    assert.equal(await p.locator('#downloadPng').count(), 0);
    assert.doesNotMatch(await p.innerText('#stage'), /\bpng\b/i);
    assert(await p.isVisible('#deleteFile'));
    assert(!(await p.isVisible('#browse')));
    await p.click('.nestedFile[href$="/certificate"]');
    await p.waitForSelector('#downloadRecovered');
    assert.equal(p.url(), fileURL + '/certificate');
    assert((await p.innerText('#resource')).includes('CN=' + subjectName));
    assert.deepEqual(
      await p
        .locator('#routes [aria-current="page"]')
        .evaluateAll((links) => links.map((a) => a.dataset.type)),
      ['certificates']
    );
    assert.match(
      await p.innerText('.certificateReadout'),
      /Verified with local issuer/
    );
    await p.getByRole('link', { name: 'Available in this browser' }).click();
    await p.waitForURL(secretURL);
    await p.waitForSelector('#exportKey');
    assert.deepEqual(await download(p, '#exportKey'), publicKey);
    await p.goBack();
    const file = await download(p, '#downloadRecovered');
    const raw = Buffer.from('vault file test\0\r\n');
    const selectFile = async (op, buffer) => {
      await p.getByRole('button', { name: op, exact: true }).click();
      await p.locator('.fileOperation input').first().setInputFiles({
        name: 'input.bin',
        mimeType: 'application/octet-stream',
        buffer
      });
    };
    const runAction = '.fileOperation button';
    const followArtifact = async (section, fileURL) => {
      const id = new URL(fileURL).hash.split('/').at(-1);
      const artifactURL = url + '#/' + section + '/' + id;
      const nav = p.locator('#routes a[data-type="' + section + '"]');
      await nav.click();
      await p
        .locator('#records .record[href="#/' + section + '/' + id + '"]')
        .click();
      await p.waitForURL(artifactURL);
      await p.reload();
      await p
        .locator('#routes a[data-type="' + section + '"][aria-current="page"]')
        .waitFor();
      assert.equal(await nav.getAttribute('aria-current'), 'page');
      await p.locator('#resource a[href="#/files/' + id + '"]').click();
      await p.waitForURL(fileURL);
      await p.locator('#parentLink').click();
      await p.waitForURL(url + '#/files');
      const group = p.locator('.imageGroup').filter({
        has: p.locator('.record[href="#/files/' + id + '"]')
      });
      const related = group.locator('.relatedArtifact');
      if (!(await related.isVisible()))
        await group.getByRole('button').press('Enter');
      await related.click();
      await p.waitForURL(artifactURL);
    };
    writeFileSync(join(cwd, 'pub.pem'), publicKey);
    run('cms -cmsout -inform DER -certsout leaf.pem -noout', file);
    if (kind === 'kem') {
      await selectFile('Encrypt', raw);
      const cms = await download(p, runAction);
      run('cms -cmsout -inform DER -print', cms);
      const certURL = p.url();
      const saved = p.getByRole('link', { name: 'Open ciphertext file' });
      await saved.click();
      await p.waitForURL(/#\/files\/[a-f0-9-]{36}$/);
      await followArtifact('ciphertexts', p.url());
      assert.deepEqual(
        await download(p, '#resource button:has-text("Download CMS")'),
        cms
      );
      await p.goto(certURL);
      await p.waitForSelector('#downloadRecovered');
      await selectFile('Decrypt', cms);
      assert.deepEqual(await download(p, runAction), raw);
      const external = run(
        'cms -encrypt -binary -aes-256-gcm -outform DER leaf.pem',
        raw
      );
      const loadCms = (buffer) =>
        p.setInputFiles('.fileOperation input', {
          name: 'file.cms',
          mimeType: 'application/octet-stream',
          buffer
        });
      await loadCms(external);
      assert.deepEqual(await download(p, runAction), raw);
      await p.goto(url + '#/files');
      await upload(p, '#browse', external);
      await p.waitForURL(/#\/files\/[a-f0-9-]{36}$/);
      await followArtifact('ciphertexts', p.url());
      assert.deepEqual(
        await download(p, '#resource button:has-text("Download CMS")'),
        external
      );
      await p.goto(certURL);
      await p.waitForSelector('#downloadRecovered');
      await p.getByRole('button', { name: 'Decrypt', exact: true }).click();
      external[external.length - 1] ^= 1;
      await loadCms(external);
      await p.click(runAction);
      await p.waitForSelector('.fileOperation :text("Could not decrypt")');
    } else {
      const certURL = p.url();
      await p.getByRole('button', { name: 'Sign', exact: true }).click();
      await p.getByLabel('Upload file', { exact: true }).click();
      await p.setInputFiles('#signFile', {
        name: 'input.bin',
        mimeType: 'application/octet-stream',
        buffer: raw
      });
      await p.setInputFiles('#signImage', 'indian-head-test-pattern.png');
      await p.click('#signSubmit:enabled');
      await p.waitForSelector('#downloadSignature');
      assert.notEqual(p.url(), fileURL);
      await followArtifact('signatures', p.url());
      const sig = await download(p, '#downloadSignature');
      assert.deepEqual(
        await download(p, '#resource button:has-text("Download BIN")'),
        raw
      );
      await p.goto(certURL);
      await p.waitForSelector('#downloadRecovered');
      writeFileSync(join(cwd, 'sig'), sig);
      writeFileSync(join(cwd, 'raw'), raw);
      run('pkeyutl -verify -pubin -inkey pub.pem -rawin -sigfile sig -in raw');
      await selectFile('Verify', raw);
      await p
        .locator('.fileOperation input')
        .last()
        .setInputFiles(join(cwd, 'sig'));
      await p.click(runAction);
      await p.waitForSelector('.fileOperation :text("Signature verified.")');
      await p.getByRole('button', { name: 'Sign', exact: true }).click();
      await p.fill('#signText', 'Night shift 🌙');
      await p.click('#signCity');
      await p.click('#signSubmit:enabled');
      await p.waitForSelector('#downloadJpeg');
      assert.match(await p.innerText('#resource'), /Signature valid/);
      assert.equal(
        (
          await download(p, '#resource button:has-text("Download TXT")')
        ).toString(),
        'Night shift 🌙'
      );
      await p.goto(certURL);
      await p.waitForSelector('#downloadRecovered');
    }
    assert.equal(
      await p
        .getByRole('button', { name: 'Download issuer certificate' })
        .count(),
      0
    );
    // Read the test issuer directly from this isolated browser's vault.
    const ca = Buffer.from(
      await p.evaluate(async () => {
        const result = (request) =>
          new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
        const db = await result(indexedDB.open('didme.vault'));
        try {
          const records = db.transaction('resources').objectStore('resources');
          const record = await result(records.get(location.hash.split('/')[2]));
          return Array.from(new Uint8Array(record.issuer));
        } finally {
          db.close();
        }
      })
    );
    if (firstIssuer) assert.deepEqual(ca, firstIssuer);
    else firstIssuer = ca;
    await p.reload();
    await p.waitForSelector('#downloadRecovered');
    assert.deepEqual(await download(p, '#downloadRecovered'), file);
    await p.click('#parentLink');
    assert.deepEqual(await download(p, '#downloadJpeg'), jpeg);
    await p.click('#routes a[href="#/files"]');
    const parent = '.record[href="' + new URL(fileURL).hash + '"]';
    const tree = p.locator(parent + ' + .fileContents');
    const toggle = p
      .locator('.imageGroup')
      .filter({ has: p.locator(parent) })
      .getByRole('button');
    await toggle.waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    await toggle.click();
    await tree.waitFor();
    await toggle.press('Space');
    assert(await tree.isHidden());
    await toggle.press('Enter');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(p.url(), url + '#/files');
    await tree.getByText('Signature valid', { exact: true }).waitFor();
    assert.equal(await tree.locator('a').count(), 1);
    assert.equal(await tree.locator('a[href$="/issuer"]').count(), 0);
    assert.deepEqual(await tree.locator('b').allTextContents(), [
      subjectName,
      'Blue Lantern'
    ]);
    await tree.getByText(subjectName, { exact: true }).click();
    await p.waitForSelector('#downloadRecovered');
    await p.click('#resource a[href$="/issuer"]');
    await p.waitForSelector('.certificateReadout .issuedLinks');
    assert.equal(p.url(), fileURL + '/issuer');
    assert.deepEqual(
      await p
        .locator('#routes [aria-current="page"]')
        .evaluateAll((links) => links.map((a) => a.dataset.type)),
      ['certificates']
    );
    assert(
      (await p.innerText('#resource')).includes(
        createHash('sha256').update(ca).digest('hex')
      )
    );
    assert.match(await p.innerText('#resource'), /Blue Lantern/);
    await p.goBack();
    await p.goBack();
    assert.match(await p.innerText(parent + ' time'), /Just now|ago/);
    await p.click(parent);
    await p.waitForSelector('#downloadJpeg');
    await p.click('#routes a[href="#/stego/reveal"]');
    await p.waitForSelector('#workspace.revealView');
    await p.selectOption('#savedPhrase', { index: 1 });
    await p.waitForFunction(
      () => document.querySelector('#key').value.length > 12
    );
    await p.setInputFiles('#cover', {
      name: 'carrier.jpg',
      mimeType: 'image/jpeg',
      buffer: jpeg
    });
    await p.waitForSelector('#preview');
    await p.click('#go');
    assert.deepEqual(await download(p, '#download'), file);
    await p.click('#reset');
    writeFileSync(join(cwd, 'issuer.pem'), run('x509 -inform DER', ca));
    run('cms -cmsout -inform DER -certsout leaf.pem -noout', file);
    run('verify -x509_strict -check_ss_sig -CAfile issuer.pem leaf.pem');
    assert.deepEqual(run('x509 -in leaf.pem -noout -pubkey'), publicKey);
    const usage = run('x509 -in leaf.pem -noout -ext keyUsage').toString();
    assert.match(
      usage,
      kind === 'dsa' ? /Digital Signature/ : /Key Encipherment/
    );
    if (kind === 'kem') {
      await p.click('#routes a[href="#/certificates"]');
      await p.waitForSelector('#records .certRow:nth-child(3)');
      assert.equal(await p.locator('#records .certRow').count(), 3);
      await p.fill('#filter', 'Blue Lantern');
      assert.equal(await p.locator('.certRow').count(), 3);
      await p.click(
        '.certRow a[href="#/certificates/' +
          createHash('sha256').update(ca).digest('hex') +
          '"]'
      );
      await p.waitForURL(
        url + '#/certificates/' + createHash('sha256').update(ca).digest('hex')
      );
      await p.waitForSelector('.issuedLinks a');
      assert.equal(await p.locator('.issuedLinks a').count(), 2);
      await p.goto(secretURL);
      await p.waitForSelector('#certIssuer');
      assert.equal(
        await p.inputValue('#certIssuer'),
        'issuer/' + createHash('sha256').update(firstIssuer).digest('hex')
      );
      p.once('dialog', (dialog) => dialog.accept());
      await p.click('#forgetIssuer');
      await p.waitForSelector('#forgetIssuer', { state: 'hidden' });
      assert.equal(await p.inputValue('#certIssuer'), 'new');
      await p.goto(fileURL + '/issuer');
      await p.getByText('Not retained', { exact: true }).waitFor();
      await p.click('#routes a[href="#/secrets"]');
      await p.click('.record:has-text("Passphrase")');
      p.once('dialog', (dialog) => dialog.accept());
      await p.click('#deleteKey');
      await p.waitForURL(url + '#/secrets');
      await p.goto(url + '#/files');
      await p.reload();
      await toggle.click();
      await tree.getByText(/Could not recover/).waitFor();
      assert.equal(await tree.locator('a').count(), 0);
      await p.goto(fileURL);
      await p.waitForSelector(
        '.certificateReadout:has-text("recovery unavailable")'
      );
      assert.equal(await p.locator('#downloadRecovered').count(), 0);
      assert.equal(await p.locator('#downloadPng, #downloadJpeg').count(), 0);
      p.once('dialog', (dialog) => dialog.accept());
      await p.click('#deleteFile');
      await p.waitForURL(url + '#/files');
      assert.equal(
        await p
          .locator('.record[href="' + new URL(fileURL).hash + '"]')
          .count(),
        0
      );
    }
  }
});

test('OpenSSL decrypts the vault CMS envelope for an ML-KEM recipient', async (t) => {
  const { encryptFile } = await import('./envelope.js');
  const { certificateInfo } = await import('./cms.js');
  const { importPublic, KEM } = await import('./vault-crypto.js');
  const cwd = mkdtempSync(join(tmpdir(), 'cms-vault-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (args, input) =>
    execFileSync('openssl', args.split(' '), {
      cwd,
      input,
      stdio: ['pipe', 'pipe', 'pipe']
    });
  run('genpkey -algorithm ml-kem-768 -out recipient.key');
  run('pkey -in recipient.key -pubout -out recipient.pub');
  run('genpkey -algorithm ml-dsa-65 -out issuer.key');
  const cert = new Uint8Array(
    run(
      'x509 -new -force_pubkey recipient.pub -signkey issuer.key -subj /CN=Recipient -outform DER'
    )
  );
  const key = await importPublic(certificateInfo(cert).spki, KEM);
  const original = Buffer.alloc(65536, 0x81);
  const encrypted = await encryptFile(cert, key, original);
  assert.deepEqual(
    run('cms -decrypt -binary -inform DER -inkey recipient.key', encrypted),
    original
  );
});
