import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';
import { makeShareURL, readShareToken } from './auraspeak/share.js';
import { chromium } from 'playwright-core';
import { encryptToPoem, openPoem } from './auraspeak/oramath.ts';
import { parseSharedKey } from './auraspeak/shared-key.ts';

const vectors = JSON.parse(
  readFileSync(new URL('./auraspeak/conformance.json', import.meta.url), 'utf8')
);
test('OR13 Auraspeak conformance vectors', async () => {
  for (const item of vectors.accepted) {
    const binding =
      item.binding === 'reply'
        ? { replyTo: Buffer.from(item.requestIdHex, 'hex') }
        : item.binding;
    const opened = await openPoem(
      item.carrier,
      item.passphrase || parseSharedKey(item.keyHex),
      binding
    );
    assert.equal(
      Buffer.from(opened.message).toString('hex'),
      item.messageHex,
      item.name
    );
    assert.equal(opened.poem, item.carrier, item.name);
    if (item.binding === 'request')
      assert.equal(Buffer.from(opened.id).toString('hex'), item.requestIdHex);
  }
  for (const item of vectors.rejected) {
    await assert.rejects(
      openPoem(item.carrier, parseSharedKey(item.keyHex)),
      item.name
    );
  }
});
async function page(t) {
  const b = await chromium.launch({ channel: 'chrome' });
  t.after(() => b.close());
  const p = await b.newPage({ reducedMotion: 'reduce' });
  p.setDefaultTimeout(12000);
  return p;
}
test('homepage codewords, bound exchange, replay protection and vault passphrases', async (t) => {
  const p = await page(t);
  await p.goto(
    new URL('../public/studio.html#auraspeak', import.meta.url).href
  );
  assert.equal(await p.textContent('#plainRequest'), 'What time is it?');
  assert.match(await p.textContent('#plainReply'), /11:58 PM/);
  assert.match(await p.textContent('#demoKey'), /^[a-z]+( [a-z]+){5}$/);
  assert.equal(await p.locator('button.position').count(), 2);
  assert.equal(await p.locator('#examples b').count(), 7);
  assert.equal(
    await p.locator('#examples b').first().textContent(),
    'Recovered'
  );
  await p.click('#vaultLink');
  await p.click('a[href="#/text-stego/reveal"]');
  await p.waitForSelector('#decodePoem');
  assert(!(await p.isVisible('#encodePoem')));
  assert(!(await p.isVisible('#body')));
  const phrase = 'marine acorn sing pupil avoid riot';
  const question = 'Can you open this request?';
  const answer = 'Yes, using the matching passphrase.';
  const request = await encryptToPoem(Buffer.from(question), phrase, 'request');
  const { id } = await openPoem(request, phrase, 'request');
  const reply = await encryptToPoem(Buffer.from(answer), phrase, {
    replyTo: id
  });
  await p.fill('#auraSecret', phrase);
  await p.fill('#poem', request);
  await p.click('#decodePoem');
  await p.waitForSelector('#opened');
  assert.equal(await p.inputValue('#recovered'), question);
  await p.click('#respond');
  await p.waitForURL(/#\/text-stego\/hide$/);
  await p.waitForSelector('#encodePoem');
  assert.equal(await p.inputValue('#parentPoem'), request);
  assert(!(await p.isVisible('#decodePoem')));
  await p.click('a[href="#/text-stego/reveal"]');
  await p.waitForSelector('#decodePoem');
  await p.fill('#poem', reply);
  await p.click('#decodePoem');
  await p.waitForSelector('#opened');
  assert.equal(await p.inputValue('#recovered'), answer);
  await p.click('#decodePoem');
  await p.waitForSelector('#auraStatus.error');
  assert.match(await p.textContent('#auraStatus'), /already opened/);
  await p.click('a[href="#/text-stego/hide"]');
  await p.waitForSelector('#encodePoem');
  await p.click('#standalone');
  await p.fill('#auraSecret', '');
  await p.click('#auraGenerate');
  await p.waitForSelector('#auraGenerate:enabled');
  const generated = await p.inputValue('#auraSecret');
  assert.match(generated, /^[a-z]+( [a-z]+){11}$/);
  assert((await p.inputValue('#auraPhrase')).length > 0);
  await p.fill('#body', 'Meet me by the moon 🌙');
  await p.click('#encodePoem');
  await p.waitForSelector('#copyPoem:enabled');
  const carrier = await p.inputValue('#poem');
  assert(carrier.length);
  await p.click('a[href="#/text-stego/reveal"]');
  await p.waitForSelector('#decodePoem');
  assert.equal(await p.inputValue('#poem'), carrier);
  await p.click('#decodePoem');
  await p.waitForSelector('#opened');
  assert.equal(await p.inputValue('#recovered'), 'Meet me by the moon 🌙');
  await p.fill('#auraSecret', '00'.repeat(32));
  await p.click('#decodePoem');
  await p.waitForSelector('#auraStatus.error');
  assert.equal(await p.inputValue('#recovered'), '');
  assert.match(
    await p.textContent('#auraStatus'),
    /Raw keys are not supported/
  );
  await p.fill('#auraSecret', '');
  await p.selectOption('#auraPhrase', { index: 1 });
  await p.waitForFunction(
    (value) => document.querySelector('#auraSecret').value === value,
    generated
  );
  await p.click('#decodePoem');
  await p.waitForSelector('#opened');
  assert.equal(await p.inputValue('#recovered'), 'Meet me by the moon 🌙');
});
test('share transport preserves exact text and rejects invalid or oversized frames', async () => {
  const carrier = '  Lantern — café\r\n雪 🌙  ';
  const link = await makeShareURL(carrier, 'request');
  const { hash } = new URL(link);
  assert.match(link, /^https:\/\/didme\.me\/#[A-Za-z0-9_-]+$/);
  const frame = Buffer.from(hash.slice(1), 'base64url');
  assert.deepEqual([...frame.subarray(0, 4)], [97, 115, 49, 1]);
  assert.equal(inflateSync(frame.subarray(4)).toString('utf8'), carrier);
  assert.deepEqual(await readShareToken(hash.slice(1)), {
    carrier,
    role: 'request'
  });
  const make = (role, compressed) =>
    Buffer.concat([Buffer.from([97, 115, 49, role]), compressed]).toString(
      'base64url'
    );
  for (const bad of [
    hash.slice(1) + '=',
    'YXMx' + 'A'.repeat(90000),
    make(99, deflateSync('valid text')),
    make(0, Buffer.from([0, 1, 2])),
    make(0, deflateSync(Buffer.alloc(65537, 65))),
    make(0, deflateSync(Buffer.from([255]))),
    hash.slice(1, -4)
  ])
    await assert.rejects(readShareToken(bad), /invalid or too large/);
});

test('share link opens Reveal from the homepage without sending the fragment or passphrase', async (t) => {
  const sender = await page(t);
  const file = new URL('../public/vault.html', import.meta.url);
  await sender.goto(file.href + '#/text-stego/hide');
  await sender.click('#standalone');
  const secret = 'separate secret for a transport test';
  const payload = 'Meet me near the lantern 🌙';
  await sender.fill('#body', payload);
  await sender.fill('#auraSecret', secret);
  assert(await sender.locator('#sharePoem').isDisabled());
  await sender.click('#encodePoem');
  await sender.click('#sharePoem:enabled');
  await sender.locator('#sharePoemURL').waitFor();
  const link = await sender.inputValue('#sharePoemURL');
  const carrier = await sender.inputValue('#poem');
  assert.match(link, /^https:\/\/didme\.me\/#[A-Za-z0-9_-]+$/);
  assert(!link.includes(secret) && !link.includes(payload));
  assert.deepEqual(await readShareToken(new URL(link).hash.slice(1)), {
    carrier,
    role: 'standalone'
  });

  const recipient = await sender
    .context()
    .browser()
    .newPage({ viewport: { width: 390, height: 844 } });
  t.after(() => recipient.close());
  recipient.setDefaultTimeout(10000);
  const requested = [];
  await recipient.route('https://didme.me/**', async (route) => {
    const url = route.request().url();
    const path = new URL(url).pathname;
    assert.equal(new URL(url).hash, '');
    requested.push(path);
    assert.ok(['/', '/vault', '/studio-home.js'].includes(path), 'share routes must use deployed paths');
    const name = path === '/' ? 'home.html' : path === '/vault' ? 'vault.html' : 'studio-home.js';
    await route.fulfill({
      body: readFileSync(new URL('../public/' + name, import.meta.url)),
      contentType: name.endsWith('.js') ? 'text/javascript' : 'text/html'
    });
  });
  await recipient.goto(link);
  await recipient.waitForURL('https://didme.me/vault#/text-stego/reveal');
  await recipient.waitForFunction(
    (body) => document.querySelector('#poem').value === body,
    carrier
  );
  assert.equal(
    await recipient.getAttribute('#standalone', 'aria-pressed'),
    'true'
  );
  assert.equal(await recipient.inputValue('#auraSecret'), '');
  assert(!(await recipient.isVisible('#opened')));
  await recipient.fill('#auraSecret', secret);
  await recipient.click('#decodePoem');
  await recipient.locator('#opened').waitFor();
  assert.equal(await recipient.inputValue('#recovered'), payload);
  assert.deepEqual(requested, ['/', '/studio-home.js', '/vault']);

  const request = await encryptToPoem(
    Buffer.from('What time is it?'),
    secret,
    'request'
  );
  const { id } = await openPoem(request, secret, 'request');
  const reply = await encryptToPoem(Buffer.from('11:58 PM'), secret, {
    replyTo: id
  });
  await recipient.goto(await makeShareURL(reply, 'reply'));
  await recipient.waitForFunction(
    (body) => document.querySelector('#poem').value === body,
    reply
  );
  assert.equal(await recipient.getAttribute('#reply', 'aria-pressed'), 'true');
  assert.equal(await recipient.inputValue('#parentPoem'), '');
  await recipient.fill('#auraSecret', secret);
  await recipient.fill('#parentPoem', await makeShareURL(request, 'request'));
  await recipient.click('#decodePoem');
  await recipient.locator('#opened').waitFor();
  assert.equal(await recipient.inputValue('#recovered'), '11:58 PM');

  await recipient.goto('https://didme.me/#YXMxAA');
  await recipient.waitForURL('https://didme.me/vault#/text-stego/reveal');
  await recipient.locator('#auraStatus.error').waitFor();
  assert.match(
    await recipient.textContent('#auraStatus'),
    /invalid or too large/
  );
  assert(!(await recipient.isVisible('#opened')));
});

test(
  'local model downloads, generates, reloads offline and clears its cache',
  { skip: !process.env.TEST_AURA_MODEL },
  async (t) => {
    const p = await page(t);
    p.setDefaultTimeout(240000);
    const remote = [];
    p.context().on('request', (r) => {
      if (r.url().startsWith('https:')) remote.push(r.url());
    });
    await p.goto(
      new URL('../public/vault.html#/workbench', import.meta.url).href
    );
    const openModel = async () => {
      await p.waitForSelector('#desk:not([inert])');
      if (!(await p.locator('#localModel').evaluate((el) => el.open)))
        await p.click('#localModel summary');
    };
    await openModel();
    const idle = () =>
      p.waitForFunction(
        () =>
          !document.querySelector('#draftReply').disabled &&
          document.querySelector('#modelStatus').textContent
      );
    await idle();
    assert.equal(remote.length, 0);
    await p.click('#downloadModel');
    await idle();
    assert.equal(
      await p.textContent('#downloadModel'),
      'Model loaded',
      await p.textContent('#modelStatus')
    );
    const count = remote.length;
    for (const offline of [false, true]) {
      if (offline) {
        await p.context().setOffline(true);
        await p.reload();
        await openModel();
        await idle();
        assert.equal(
          await p.textContent('#downloadModel'),
          'Load cached model'
        );
      }
      await p.fill('#body', 'What time is it?');
      await p.click('#draftReply');
      await idle();
      assert(
        (await p.inputValue('#draft')).length,
        await p.textContent('#modelStatus')
      );
      assert.equal(remote.length, count);
    }
    await p.click('#clearModel');
    await idle();
    assert.equal(await p.textContent('#downloadModel'), 'Download model');
  }
);

test('precomputed conversations open with their bound replies', async () => {
  const { prose } = JSON.parse(readFileSync('demos.json'));
  assert.equal(prose.length, 6);
  for (const item of prose) {
    const request = await openPoem(item.request, item.secret, 'request');
    const reply = await openPoem(item.reply, item.secret, {
      replyTo: request.id
    });
    assert.equal(Buffer.from(request.message).toString(), item.question);
    assert.equal(Buffer.from(reply.message).toString(), item.answer);
  }
});
