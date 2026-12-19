import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  hkdfSync
} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import {
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdtempSync,
  rmSync
} from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const openssl = (args, input) =>
  execFileSync('openssl', args.split(' '), { input });
const pub = (alg) =>
  openssl('pkey -pubout -outform DER', openssl('genpkey -algorithm ' + alg));
import { tmpdir } from 'node:os';
const dir = mkdtempSync(tmpdir() + '/did-meme-');
let signature, ciphertext, recipientKey, senderKey;
const derive = (ss) =>
  hkdfSync('sha256', ss, Buffer.alloc(0), 'studio test only', 32);
function pack(msg) {
  const nonce = randomBytes(12);
  const aes = createCipheriv('aes-256-gcm', senderKey, nonce);
  return Buffer.concat([
    ciphertext,
    nonce,
    aes.update(msg),
    aes.final(),
    aes.getAuthTag()
  ]);
}
function unpack(data) {
  const aes = createDecipheriv(
    'aes-256-gcm',
    recipientKey,
    data.subarray(1088, 1100)
  );
  aes.setAuthTag(data.subarray(-16));
  return Buffer.concat([aes.update(data.subarray(1100, -16)), aes.final()]);
}
try {
  writeFileSync(dir + '/message', 'example');
  writeFileSync(dir + '/key', openssl('genpkey -algorithm ML-DSA-65'), {
    mode: 0o600
  });
  const kem = openssl('genpkey -algorithm ML-KEM-768');
  writeFileSync(dir + '/kem', kem, { mode: 0o600 });
  writeFileSync(dir + '/pub', openssl('pkey -pubout -outform DER', kem));
  signature = execFileSync('openssl', [
    'pkeyutl',
    '-sign',
    '-rawin',
    '-inkey',
    dir + '/key',
    '-in',
    dir + '/message'
  ]);
  ciphertext = execFileSync('openssl', [
    'pkeyutl',
    '-encap',
    '-pubin',
    '-keyform',
    'DER',
    '-inkey',
    dir + '/pub',
    '-secret',
    dir + '/shared'
  ]);
  senderKey = derive(readFileSync(dir + '/shared'));
  recipientKey = derive(
    execFileSync('openssl', ['pkeyutl', '-decap', '-inkey', dir + '/kem'], {
      input: ciphertext
    })
  );
} finally {
  rmSync(dir, { recursive: true });
}
const text = 'hello 🐚 <script>☀</script>';
const messages = [
  Buffer.from('Meet me by the lake.'),
  randomBytes(512),
  randomBytes(2291)
];
const cases = [
  Buffer.from(text),
  pub('ML-DSA-65'),
  pub('ML-KEM-768'),
  signature,
  ciphertext,
  Buffer.alloc(3407, 0),
  ...messages.map(pack)
];
const titles = [
  'Message',
  'Public key',
  'Public key',
  'Signature',
  'Ciphertext',
  'Binary',
  'Ciphertext',
  'Ciphertext',
  'Ciphertext'
];
test('offline PNG and JPEG round trips', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', console.error);
    page.on('console', (c) => {
      if (c.type() === 'error') console.error(c.text());
    });
    const covers = readdirSync('../public')
      .filter((n) => n.endsWith('.png'))
      .sort();
    const url = pathToFileURL(resolve('../public/studio.html')).href;
    async function download(selector = '#download') {
      const done = page.waitForEvent('download');
      await page.click(selector);
      const f = await done;
      return readFileSync(await f.path());
    }
    async function run() {
      await page.click('#go');
      await page.waitForFunction(() => !document.querySelector('#go').disabled);
    }
    async function load(file) {
      await page.setInputFiles('#cover', file);
      await page.waitForSelector('#preview', { state: 'visible' });
    }
    for (const [i, data] of cases.entries()) {
      await page.goto(url);
      const cover = '../public/' + covers[i % 3];
      if (i < 6) await load(cover);
      else {
        await page.selectOption('#theme', { index: i - 6 });
        await page.click('#make');
        await page.waitForSelector('#preview');
        assert.equal(
          await page.locator('#preview').evaluate((c) => c.width),
          896
        );
      }
      await page.selectOption('#kind', { label: titles[i] });
      if (!i) await page.fill('#message', text);
      else
        await page.setInputFiles('#file', {
          name: 'test.bin',
          mimeType: 'application/octet-stream',
          buffer: data
        });
      if (i === 2) await page.fill('#key', 'a random passphrase for testing');
      else await page.click('#generate');
      const key = await page.inputValue('#key');
      await run();
      assert(
        await page.isVisible('#result'),
        await page.textContent('#status')
      );
      assert.equal(await page.locator('#liveRows .testline').count(), 7);
      assert.equal(
        await page.locator('#liveRows .testline b').first().textContent(),
        'Recovered'
      );
      assert.match(await page.textContent('#verdict'), /7 copies/);
      const png = await download();
      const jpeg = await download('#jpeg');
      const jpg = await page
        .locator('#preview')
        .evaluate((c) => c.toDataURL('image/jpeg', 0.8).split(',')[1]);
      for (const [name, buffer] of [
        ['meme.png', png],
        ['meme.jpg', jpeg],
        ['recompressed.jpg', Buffer.from(jpg, 'base64')]
      ]) {
        await page.goto(url);
        await page.click('#reveal');
        await load({
          name,
          buffer,
          mimeType: name.endsWith('.png') ? 'image/png' : 'image/jpeg'
        });
        await page.fill(
          '#key',
          key.startsWith('m1.')
            ? 'm1.' + (key[3] === 'A' ? 'B' : 'A') + key.slice(4)
            : 'incorrect test passphrase'
        );
        await run();
        assert.equal(await page.isVisible('#result'), false);
        await page.fill('#key', key);
        await run();
        assert(
          await page.isVisible('#result'),
          await page.textContent('#status')
        );
        assert((await page.textContent('#label')).startsWith(titles[i]));
        const actual = await download();
        assert(actual.equals(data));
        if (i >= 6) assert(unpack(actual).equals(messages[i - 6]));
        if (!i) assert.equal(await page.textContent('#content'), text);
        await page.click('#reset');
        assert.equal(await page.inputValue('#key'), '');
      }
      console.log(titles[i], data.length, png.length, jpeg.length);
    }
    await page.goto(url);
    await load('../public/' + covers[0]);
    await page.click('#generate');
    await page.fill('#message', 'x'.repeat(3408));
    await run();
    assert.match(await page.textContent('#status'), /3,407/);
    assert(!(await page.isVisible('#result')));
    await page.click('#reveal');
    await run();
    assert.match(await page.textContent('#status'), /No recoverable/);
    assert(!(await page.isVisible('#result')));
  } finally {
    await browser.close();
  }
});

test('browser examples create fresh keys, decrypt and verify, and leave the editor untouched', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(resolve('../public/studio.html')).href);
    await page.fill('#message', 'unsaved draft');
    await page.click('#examples');
    async function wait() {
      await page.waitForFunction(() =>
        document
          .querySelector('#demoStatus')
          .textContent.startsWith('Tests complete')
      );
      const results = await page.locator('#report b').allTextContents();
      assert.deepEqual(results.slice(0, 3), [
        'Recovered',
        'Recovered',
        'Recovered'
      ]);
      assert.equal(results[7], 'Rejected');
      assert.equal(await page.isVisible('#demoPng'), true);
      assert.equal(await page.isVisible('#demoJpg'), true);
      console.log(
        await page.inputValue('#scenario'),
        results.slice(3, 7).join(', ')
      );
    }
    await wait();
    const key = await page.inputValue('#demoKey');
    assert(
      (await page.textContent('#summary')).includes(
        await page.inputValue('#demoMessage')
      )
    );
    await page.click('#retest');
    await wait();
    assert.equal(key, await page.inputValue('#demoKey'));
    await page.click('#again');
    await wait();
    assert.notEqual(key, await page.inputValue('#demoKey'));
    await page.fill('#demoMessage', 'x'.repeat(2291));
    await page.click('#custom');
    await wait();
    assert.match(await page.textContent('#demoSize'), /3,407 \/ 3,407/);
    await page.fill('#demoMessage', 'x'.repeat(2292));
    await page.click('#custom');
    await page.waitForFunction(() =>
      document.querySelector('#demoStatus').textContent.includes('2,291')
    );
    assert(!(await page.isVisible('#demoPng')));
    for (const [kind, label] of [
      ['sign', 'Signature verified'],
      ['kemKey', 'Public key matched'],
      ['dsaKey', 'Public key matched'],
      ['full', 'All 3,407']
    ]) {
      await page.selectOption('#scenario', kind);
      await wait();
      assert((await page.textContent('#summary')).startsWith(label));
    }
    await page.setViewportSize({ width: 375, height: 780 });
    assert(
      await page.locator('#lab').evaluate((e) => e.scrollWidth <= e.clientWidth)
    );
    const token = await page.inputValue('#demoKey');
    const done = page.waitForEvent('download');
    await page.click('#demoPng');
    const file = await (await done).path();
    await page.click('#dismiss');
    assert.equal(await page.inputValue('#message'), 'unsaved draft');
    await page.click('#reveal');
    await page.setInputFiles('#cover', {
      name: 'sample.png',
      mimeType: 'image/png',
      buffer: readFileSync(file)
    });
    await page.waitForSelector('#preview');
    await page.fill('#key', token);
    await page.click('#go');
    await page.waitForSelector('#result');
    assert.match(await page.textContent('#label'), /Binary · 3407/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('landing sculpture, motion control and studio link', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const [path, button, image] of [
      ['lucky-cat.html', '#pause', '#cat'],
      ['studio.html', '#motion', '#lucky']
    ]) {
      await page.goto(pathToFileURL(resolve('../public/' + path)).href);
      assert.equal(await page.textContent(button), 'Play motion');
      await page.click(button);
      assert.equal(await page.textContent(button), 'Pause motion');
      const changes = await page.locator(image).evaluate(async (c) => {
        const hash = () =>
          c
            .getContext('2d')
            .getImageData(580, 180, 220, 330)
            .data.reduce((v, b) => v + b, 0);
        const v = hash();
        await new Promise((done) => setTimeout(done, 290));
        return v !== hash();
      });
      assert(changes);
      await page.click(button);
    }
    await page.click('.launch');
    assert(page.url().endsWith('#studio'));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
