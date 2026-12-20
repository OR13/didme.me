import { imageLabel, pem, publicBytes } from './vault-crypto.js';
import { build } from 'esbuild';
import {
  createHash,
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
const isCoverFixture = (name) =>
  name.endsWith('.png') && name !== 'social-card.png';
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
const supported = (i) => i >= 1 && i <= 4;
const titles = cases.map((data, i) =>
  supported(i) ? imageLabel(data) : i === 0 ? 'Message' : 'Binary'
);
test('offline PNG and JPEG round trips', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', console.error);
    page.on('console', (c) => {
      if (c.type() === 'error') console.error(c.text());
    });
    const covers = readdirSync('fixtures/covers').filter(isCoverFixture).sort();
    const url =
      pathToFileURL(resolve('../public/vault.html')).href + '#workspace';
    async function download(selector = '#download') {
      const done = page.waitForEvent('download');
      await page.click(selector);
      const f = await done;
      const bytes = readFileSync(await f.path());
      const id = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
      const name = f.suggestedFilename();
      assert.equal(name.split('.')[0], id);
      assert.match(name, /^[0-9a-f]{8}\.(png|jpg|txt|bin|der)$/);
      const mb = (bytes.length / 1e6).toFixed(bytes.length < 10000 ? 6 : 2);
      assert.equal(await page.textContent(selector), name + ' · ' + mb + ' MB');
      return bytes;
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
      const cover = 'fixtures/covers/' + covers[i % 3];
      if (i < 6) await load(cover);
      else {
        await page.click('#make');
        await page.waitForSelector('#preview');
        assert.equal(
          await page.locator('#preview').evaluate((c) => c.width),
          896
        );
      }

      await page.setInputFiles('#payloadFile', {
        name: 'test.bin',
        mimeType: 'application/octet-stream',
        buffer: i === 1 ? Buffer.from(pem(data)) : data
      });
      if (!supported(i)) {
        await page.waitForSelector('#imageStatus.error');
        assert.equal(await page.textContent('#message'), '');
        await page.click('#freshPhrase:enabled');
        await page.waitForSelector('#freshPhrase:enabled');
        await run();
        assert(!(await page.isVisible('#result')));
        assert.match(
          await page.textContent('#imageStatus'),
          /Choose a certificate, public key/
        );
      } else {
        await page.waitForFunction(() =>
          document.querySelector('#message').textContent.includes('test.bin')
        );
        assert.equal(await page.textContent('#media'), imageLabel(data));
      }
      if (i === 2) await page.fill('#key', 'a random passphrase for testing');
      else if (supported(i)) {
        await page.click('#freshPhrase:enabled');
        await page.waitForSelector('#freshPhrase:enabled');
      }
      const key = await page.inputValue('#key');
      let png, jpeg;
      if (supported(i)) {
        await run();
        assert(
          await page.isVisible('#result'),
          await page.textContent('#imageStatus')
        );
        assert.equal(await page.locator('#liveRows .testline').count(), 7);
        assert.equal(
          await page.locator('#liveRows .testline b').first().textContent(),
          'Recovered'
        );
        assert.match(
          await page.textContent('#verdict'),
          /Send the original PNG|The message survived every tested edit/
        );
        png = await download();
        jpeg = await download('#jpeg');
      } else {
        // Produce legacy carriers directly through the codec, outside the restricted editor.
        const bundle = await build({
          entryPoints: ['image-payload.js'],
          bundle: true,
          write: false,
          globalName: 'legacy'
        });
        await page.addScriptTag({ content: bundle.outputFiles[0].text });
        const originals = await page.evaluate(
          async ([key, type, body]) => {
            const canvas = document.querySelector('#preview');
            await window.legacy.embed(
              canvas,
              key,
              type,
              Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
            );
            return [canvas.toDataURL(), canvas.toDataURL('image/jpeg', 0.94)];
          },
          [key, i === 0 ? 0 : 4, data.toString('base64')]
        );
        [png, jpeg] = originals.map((uri) =>
          Buffer.from(uri.split(',')[1], 'base64')
        );
      }
      const jpg = await page
        .locator('#preview')
        .evaluate((c) => c.toDataURL('image/jpeg', 0.8).split(',')[1]);
      for (const [name, buffer] of [
        ['meme.png', png],
        ['meme.jpg', jpeg],
        ['recompressed.jpg', Buffer.from(jpg, 'base64')]
      ]) {
        await page.goto(url);
        await page.click('#routes a[href="#/stego/reveal"]');
        await page.waitForSelector('#workspace.revealView');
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
          await page.textContent('#imageStatus')
        );
        assert((await page.textContent('#label')).startsWith(titles[i]));
        const actual = await download();
        assert(actual.equals(data));
        if (i >= 6) assert(unpack(actual).equals(messages[i - 6]));
        if (!i) assert.equal(await page.textContent('#content'), text);
        else assert(await page.isHidden('#content'));
        await page.click('#reset');
        assert.equal(await page.textContent('#message'), '');
        assert.equal(await page.inputValue('#key'), '');
      }
      console.log(titles[i], data.length, png.length, jpeg.length);
    }
    await page.goto(url);
    await load('fixtures/covers/' + covers[0]);
    await page.click('#freshPhrase:enabled');
    await page.waitForSelector('#freshPhrase:enabled');
    await page.setInputFiles('#payloadFile', {
      name: 'big.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.alloc(6846)
    });
    assert.match(await page.textContent('#imageStatus'), /6,845/);
    assert(!(await page.isVisible('#result')));
    await page.click('#routes a[href="#/stego/reveal"]');
    await page.waitForSelector('#workspace.revealView');
    await run();
    assert.match(await page.textContent('#imageStatus'), /No recoverable/);
    assert(!(await page.isVisible('#result')));
  } finally {
    await browser.close();
  }
});

test('city and upload share one workspace without generating content or keys', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      reducedMotion: 'reduce',
      viewport: { width: 375, height: 780 }
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      pathToFileURL(resolve('../public/vault.html')).href + '#workspace'
    );
    await page.waitForSelector('#preview');
    assert.equal(await page.locator('main .layout').count(), 1);
    assert.equal(await page.locator('select#kind, #theme, #lab').count(), 0);
    assert.equal(await page.textContent('#message'), '');
    assert.equal(await page.inputValue('#key'), '');
    assert(!(await page.isVisible('#download')));
    const cover = () => page.locator('#preview').evaluate((c) => c.toDataURL());
    const first = await cover();
    await page.click('#make');
    await page.waitForSelector('#preview');
    assert(page.url().endsWith('#workspace'));
    assert((await cover()) !== first);
    await page.setInputFiles('#payloadFile', {
      name: 'ciphertext.bin',
      mimeType: 'application/octet-stream',
      buffer: ciphertext
    });
    await page.waitForFunction(() =>
      document.querySelector('#message').textContent.includes('ciphertext.bin')
    );
    await page.click('#freshPhrase:enabled');
    await page.waitForSelector('#freshPhrase:enabled');
    const key = await page.inputValue('#key');
    const picker = page.waitForEvent('filechooser');
    await page.click('#upload');
    await (
      await picker
    ).setFiles(
      'fixtures/covers/' + readdirSync('fixtures/covers').find(isCoverFixture)
    );
    await page.waitForSelector('#preview');
    assert.match(await page.textContent('#coverInfo'), /Center crop/);
    await page.click('#go');
    await page.waitForSelector('#wrongKey b');
    assert.equal(await page.textContent('#wrongKey b'), 'Rejected');
    await page.click('#retest');
    await page.waitForSelector('#wrongKey b');
    assert.equal(await page.locator('#liveRows b').count(), 7);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await page.click('#make');
    await page.waitForSelector('#preview');
    assert.equal(await page.inputValue('#key'), key);
    assert.match(await page.textContent('#message'), /ciphertext.bin/);
    assert(!(await page.isVisible('#download')));
    assert.equal(await page.locator('#again').count(), 0);
    await page.click('#reset');
    assert.equal(await page.inputValue('#key'), '');
    assert.equal(await page.textContent('#message'), '');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('landing effects, motion control and workspace navigation', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const [path, button, image] of [
      ['lucky-cat.html', '#pause', '#cat'],
      ['studio.html', null, '#lucky']
    ]) {
      await page.goto(pathToFileURL(resolve('../public/' + path)).href);
      if (button) {
        assert.equal(
          await page.getAttribute(button, 'aria-label'),
          'Play motion'
        );
        await page.click(button);
        assert.equal(
          await page.getAttribute(button, 'aria-label'),
          'Pause motion'
        );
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
      const cat = page.locator(image);
      await cat.focus();
      await cat.press('Home');
      const snapshot = () => cat.evaluate((c) => c.toDataURL());
      const front = await snapshot();
      const box = await cat.boundingBox();
      const x = box.x + box.width * 0.25,
        y = box.y + box.height * 0.5;
      await page.mouse.move(x, y);
      await page.mouse.move(x + 5, y + 5);
      assert((await snapshot()) === front, 'Hover must not move the cat');
      await page.mouse.down();
      await page.mouse.move(x + 5 + box.width / 2, y + 5, { steps: 5 });
      await page.mouse.up();
      assert(
        (await snapshot()) !== front,
        'Dragging while paused rotates the cat'
      );
      await cat.press('Home');
      assert((await snapshot()) === front, 'Home restores the front view');
      const poses = new Set([front]);
      for (const key of ['ArrowRight', 'ArrowUp', 'Shift+ArrowRight']) {
        await cat.press(key);
        poses.add(await snapshot());
        await cat.press('Home');
        assert.equal((await snapshot()) === front, true, 'Home resets ' + key);
      }
      assert.equal(poses.size, 4, 'Yaw, pitch and roll produce distinct poses');
    }
    await page.goto(pathToFileURL(resolve('../public/studio.html')).href);
    assert.equal(await page.textContent('.pitch .launch'), 'Make no mistakes');
    assert.equal(await page.textContent('#vaultLink'), 'YOLO');
    assert.equal(
      await page
        .locator('input, textarea, select, details, button:not(.position)')
        .count(),
      0
    );
    await page.click('#openWorkspace');
    await page.waitForURL('**/vault.html#/stego/hide');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('#menu');
    const group = await page
      .locator('#routes')
      .evaluate((nav) =>
        [...nav.children].map((node) => node.dataset.type || node.textContent)
      );
    assert.deepEqual(group.slice(group.indexOf('Image Stego')), [
      'Image Stego',
      'stego/hide',
      'stego/reveal',
      'Text Stego',
      'text-stego/hide',
      'text-stego/reveal'
    ]);
    await page.click('#routes a[href="#/stego/reveal"]');
    await page.waitForSelector(
      '#routes a[href="#/stego/reveal"][aria-current="page"]',
      { state: 'attached' }
    );
    await page.waitForSelector('#empty .interference');
    assert.equal(await page.textContent('#title'), 'Reveal a secret');
    assert(!(await page.isVisible('#payload')));
    assert(!(await page.isVisible('#make')));
    assert(!(await page.isVisible('#survival')));
    assert.equal(await page.locator('#workspace .tabs').count(), 0);
    await page.click('#reset');
    assert(page.url().endsWith('#/stego/reveal'));
    assert.equal(await page.textContent('#title'), 'Reveal a secret');
    await page.reload();
    await page.waitForSelector('#workspace:not([hidden])');
    assert.equal(await page.textContent('#title'), 'Reveal a secret');
    await page.click('#menu');
    await page.click('#routes a[href="#/stego/hide"]');
    await page.waitForSelector('#payload');
    assert(await page.isVisible('#make'));
    assert.equal(await page.textContent('#title'), 'Hide a secret');
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      390
    );
    await page.click('#menu');
    await page.click('#studioLink');
    await page.waitForURL('**/studio.html');
    await page.click('#vaultLink');
    await page.waitForURL('**/vault.html');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('hosted share entry fits clients that read the whole HTML before parsing previews', () => {
  const config = JSON.parse(readFileSync('../vercel.json'));
  assert.equal(config.rewrites.find((r) => r.source === '/').destination, '/home.html');
  for (const file of ['home.html', 'vault.html'])
    assert(readFileSync('../public/' + file).length < 2 * 1024 * 1024, file);
  const home = readFileSync('../public/home.html', 'utf8');
  const code = readFileSync('../public/studio-home.js');
  const rev = createHash('sha256').update(code).digest('hex').slice(0, 16);
  assert(home.includes('/studio-home.js?v=' + rev));
  assert(!readFileSync('../public/studio.html', 'utf8').includes('/studio-home.js?v='));
});

test('public studio and vault expose a static, generic social preview', () => {
  const card = readFileSync('../public/social-card.png');
  assert.equal(card.subarray(1, 4).toString(), 'PNG');
  assert.equal(card.readUInt32BE(16), 1200);
  assert.equal(card.readUInt32BE(20), 630);
  assert(card.length < 1_000_000);
  for (const [file, canonical] of [
    ['studio.html', 'https://didme.me/'],
    ['home.html', 'https://didme.me/'],
    ['vault.html', 'https://didme.me/vault']
  ]) {
    const markup = readFileSync('../public/' + file, 'utf8');
    const head = markup.slice(0, markup.indexOf('<style>'));
    const meta = (type) =>
      new Map(
        [
          ...head.matchAll(
            /<meta\s+(?:name|property)="([^"]+)"\s+content="([^"]+)"\s*\/?\s*>/g
          )
        ]
          .map((match) => [match[1], match[2]])
          .filter(([name]) => name.startsWith(type))
      );
    assert(head.includes('<link rel="canonical" href="' + canonical + '"'));
    const og = meta('og:');
    const x = meta('twitter:');
    assert.equal(og.get('og:url'), canonical);
    assert.equal(og.get('og:type'), 'website');
    assert.equal(og.get('og:image'), 'https://didme.me/social-card.png?v=2');
    assert.equal(og.get('og:image:type'), 'image/png');
    assert.equal(og.get('og:image:width'), '1200');
    assert.equal(og.get('og:image:height'), '630');
    assert.equal(x.get('twitter:card'), 'summary_large_image');
    for (const tag of ['title', 'description', 'image', 'image:alt']) {
      assert(og.get('og:' + tag));
      assert.equal(x.get('twitter:' + tag), og.get('og:' + tag));
    }
    assert.equal(og.get('og:description'), 'Hide and reveal messages in text and images.');
    assert.doesNotMatch([...og.values(), ...x.values()].join(' '), /auraspeak/i);
  }
});

test('studio and vault place both living standards beside View source', () => {
  for (const file of ['studio.html', 'vault.html']) {
    const page = readFileSync('../public/' + file, 'utf8');
    const footer = page.match(/<footer>[\s\S]*?<\/footer>/)?.[0];
    assert(footer);
    assert(footer.includes('href="/method">DID method'));
    assert(footer.includes('href="/stego">Image Stego spec'));
    assert(footer.includes('View source'));
    const header = page.match(/<header>[\s\S]*?<\/header>/)?.[0];
    assert(
      header &&
        !header.includes('href="/method"') &&
        !header.includes('href="/stego"')
    );
  }
});

test('PEM and DER represent the same public keys', () => {
  for (const key of cases.slice(1, 3))
    assert.deepEqual(Buffer.from(publicBytes(Buffer.from(pem(key)))), key);
  assert.equal(imageLabel(Buffer.alloc(1974)), null);
});

test('published images recover the exact OpenSSL files', async (t) => {
  const { images } = JSON.parse(readFileSync('demos.json'));
  assert.deepEqual(
    images.map((item) => [item.alg, item.kind]),
    [
      ['ML-DSA-65', 'public-key'],
      ['ML-KEM-768', 'public-key'],
      ['ML-DSA-65', 'signature'],
      ['ML-KEM-768', 'ciphertext']
    ]
  );
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  await page.goto(
    pathToFileURL(resolve('../public/vault.html')).href + '#/stego/reveal'
  );
  await page.waitForSelector('#workspace.revealView');
  for (const { src, body, secret, size, file } of images) {
    const mimeType = src.slice(5, src.indexOf(';'));
    await page.setInputFiles('#cover', {
      name: 'city.jpg',
      mimeType,
      buffer: Buffer.from(src.split(',')[1], 'base64')
    });
    await page.waitForSelector('#preview');
    await page.fill('#key', secret);
    await page.click('#go');
    await page.waitForSelector('#download');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#download')
    ]);
    const bytes = readFileSync(await download.path());
    assert.equal(bytes.length, size);
    assert.equal(bytes.toString('base64'), body);
    assert.match(imageLabel(bytes), /^CMS/);
    assert.equal(
      download.suggestedFilename().split('.').pop(),
      file.split('.').pop()
    );
    await page.click('#reset');
  }
});

test('visible examples rotate after 35 seconds without repeating a deck', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1100, height: 680 }
  });
  await page.clock.install();
  await page.goto(pathToFileURL(resolve('../public/studio.html')).href);
  for (const [section, field, length] of [
    ['survival', 'imageKey', 4],
    ['auraspeak', 'demoKey', 6]
  ]) {
    await page
      .locator('#' + section)
      .evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(250);
    const read = () => page.textContent('#' + field);
    const first = await read();
    const files = ['alice.p7b', 'bob.p7b', 'signed.cms', 'encrypted.cms'];
    if (section === 'survival')
      assert.equal(await page.textContent('#fileName'), files[0]);
    await page.clock.fastForward(30000);
    assert.equal(await read(), first);
    const seen = new Set([first]);
    for (let i = 1; i < length; i++) {
      await page.clock.fastForward(i === 1 ? 5500 : 35500);
      seen.add(await read());
      if (section === 'survival')
        assert.equal(await page.textContent('#fileName'), files[i]);
    }
    assert.equal(seen.size, length);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(150);
  const frozen = await page.textContent('#demoKey');
  await page.clock.fastForward(40000);
  assert.equal(await page.textContent('#demoKey'), frozen);
  await page.click('#proseIndex');
  assert.notEqual(await page.textContent('#demoKey'), frozen);
  const reply = await page.textContent('#demoKey');
  const key = await page.textContent('#imageKey');
  await page.press('#imageIndex', 'Enter');
  assert.notEqual(await page.textContent('#imageKey'), key);
  assert.equal(await page.textContent('#demoKey'), reply);
});
