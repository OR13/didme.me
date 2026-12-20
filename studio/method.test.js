import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { documentFromBundle } from './did-meme.js';
import { toNQuads, fromNQuads } from './did-rdf.js';
import { demos } from './method-fixtures.js';

const examples = JSON.parse(
  readFileSync(new URL('./demos.json', import.meta.url))
);
const bytes = (name) =>
  Buffer.from(
    examples.images.find((item) => item.file === name).body,
    'base64'
  );
const openssl = (args, input) =>
  execFileSync('openssl', args.split(' '), { input });

test('did:meme uses the certificate DER and precise relationship sets, with a lossless RDF round trip', async () => {
  for (const [index, name] of ['alice', 'bob'].entries()) {
    const bundle = bytes(name + '.p7b');
    const pem = openssl('pkcs7 -inform DER -print_certs -quiet', bundle);
    const der = openssl('x509 -outform DER', pem);
    const digest = createHash('sha256').update(der).digest();
    const id = 'did:meme:' + digest.toString('base64url');
    assert.equal(id.slice('did:meme:'.length).length, 43);
    assert.equal(id, demos[index].did);
    const doc = await documentFromBundle(bundle, id);
    assert.equal(doc['@context'], 'https://www.w3.org/ns/cid/v1');
    const vm = doc.verificationMethod[0];
    const pub = Buffer.from(vm.publicKeyJwk.pub, 'base64url');
    const spki = openssl('x509 -pubkey -noout', pem);
    const spkiDer = openssl('pkey -pubin -outform DER', spki);
    assert.equal(vm.type, 'JsonWebKey');
    assert.equal(vm.controller, id);
    assert.equal(vm.id, id + '#0');
    assert.equal(vm.publicKeyJwk.kty, 'AKP');
    assert.deepEqual(pub, spkiDer.subarray(-pub.length));
    if (name === 'alice') {
      assert.equal(pub.length, 1952);
      assert.equal(vm.publicKeyJwk.alg, 'ML-DSA-65');
      assert.deepEqual(doc.authentication, [vm.id]);
      assert.deepEqual(doc.assertionMethod, [vm.id]);
      assert(!('keyAgreement' in doc));
    } else {
      assert.equal(pub.length, 1184);
      assert.equal(vm.publicKeyJwk.alg, 'https://didme.me/method#ML-KEM-768');
      assert.deepEqual(doc.keyAgreement, [vm.id]);
      assert(!('authentication' in doc || 'assertionMethod' in doc));
    }
    const nq = await toNQuads(doc);
    assert(
      nq.includes(
        `<${id}> <https://w3id.org/security#verificationMethod> <${id}#0> .`
      )
    );
    assert(
      nq.includes(
        `<${id}#0> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <https://w3id.org/security#JsonWebKey> .`
      )
    );
    assert(
      nq.includes(`<${id}#0> <https://w3id.org/security#controller> <${id}> .`)
    );
    assert(nq.includes(`<${id}#0> <https://w3id.org/security#publicKeyJwk>`));
    for (const [property, term] of [
      ['assertionMethod', 'assertionMethod'],
      ['authentication', 'authenticationMethod'],
      ['keyAgreement', 'keyAgreementMethod']
    ])
      assert.equal(
        nq.includes(`<${id}> <https://w3id.org/security#${term}> <${id}#0> .`),
        property in doc
      );
    assert.match(
      nq,
      /\^\^<http:\/\/www\.w3\.org\/1999\/02\/22-rdf-syntax-ns#JSON>/
    );
    const framed = await fromNQuads(nq, id);
    assert.deepEqual(framed, doc);
    assert.equal(await toNQuads(framed), nq);
    await assert.rejects(documentFromBundle(bundle, id + '#0'), /invalidDid/);
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const nonCanonical =
      id.slice(0, -1) + alphabet[alphabet.indexOf(id.at(-1)) + 1];
    for (const invalid of [
      id + '=',
      id + '\n',
      'did:meme:' + digest.toString('hex'),
      nonCanonical
    ])
      await assert.rejects(documentFromBundle(bundle, invalid), /invalidDid/);
    await assert.rejects(
      documentFromBundle(bundle, demos[1 - index].did),
      /notFound/
    );
    await assert.rejects(
      documentFromBundle(Buffer.concat([bundle, Buffer.from([0, 0])])),
      /Expected one item/
    );
  }
  await assert.rejects(
    documentFromBundle(bytes('signed.cms')),
    /Invalid certificate carrier/
  );
  await assert.rejects(
    documentFromBundle(bytes('encrypted.cms')),
    /Invalid certificate carrier/
  );
});

test('method page resolves both published image fixtures locally, without context fetching', async (t) => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const contextBytes = readFileSync(
    new URL('./cid-context.json', import.meta.url)
  );
  assert.equal(
    createHash('sha256').update(contextBytes).digest('hex'),
    'ea216ecc1cb02cd39b693dba2250141e270ba0bf95890be107dd9a9e8e43de85'
  );
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => {
    const create = URL.createObjectURL.bind(URL);
    window.downloadTypes = [];
    URL.createObjectURL = (blob) => {
      window.downloadTypes.push(blob.type);
      return create(blob);
    };
  });
  const origin = 'http://localhost:43879';
  const requests = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    requests.push(url);
    const pathname = new URL(url).pathname;
    if (url === origin + '/method' || url === origin + '/method-v1.js') {
      const file = pathname === '/method' ? '/method.html' : pathname;
      return route.fulfill({
        body: readFileSync(new URL('../public' + file, import.meta.url)),
        contentType: pathname.endsWith('.js') ? 'text/javascript' : 'text/html'
      });
    }
    return route.abort();
  });
  await page.goto(origin + '/method');
  for (const [index, name] of ['alice', 'bob'].entries()) {
    await page.click('#' + name);
    await page.waitForFunction(
      (id) => document.querySelector('#document').textContent.includes(id),
      demos[index].did
    );
    assert.equal(
      await page.textContent('#status'),
      'Resolved. Certificate thumbprint matched.'
    );
    const doc = JSON.parse(await page.textContent('#document'));
    for (const [button, expected] of [
      ['#download-json', 'document.did'],
      ['#download-nq', 'did.nq']
    ]) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.click(button)
      ]);
      assert.equal(download.suggestedFilename(), expected);
      assert.equal(
        await page.evaluate(() => window.downloadTypes.at(-1)),
        expected.endsWith('.nq') ? 'application/n-quads' : 'application/did'
      );
      const value = readFileSync(await download.path(), 'utf8');
      assert.deepEqual(
        expected.endsWith('.nq')
          ? await fromNQuads(value, doc.id)
          : JSON.parse(value),
        doc
      );
    }
  }
  const fixture = demos[0];
  await page.setInputFiles('#image', {
    name: 'wrong-pair.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(fixture.src.split(',')[1], 'base64')
  });
  await page.fill('#phrase', fixture.secret);
  await page.fill('#expected', demos[1].did);
  await page.locator('#resolver button').click();
  await page.waitForFunction(
    () => document.querySelector('#status').textContent === 'notFound'
  );
  assert(!(await page.isVisible('#output')));
  await page.fill('#phrase', 'incorrect fixture passphrase');
  await page.locator('#resolver button').click();
  await page.waitForFunction(() =>
    document.querySelector('#status').textContent.startsWith('notFound:')
  );
  assert(!(await page.isVisible('#output')));
  assert.equal(
    await page.locator('body').evaluate((body) => body.scrollWidth),
    390
  );
  assert.deepEqual(requests, [origin + '/method', origin + '/method-v1.js']);
});

test('the standalone carrier spec links both directions and publishes exact public vectors', () => {
  const readPublic = (name) =>
    readFileSync(new URL('../public/' + name, import.meta.url));
  const stego = readPublic('stego.html').toString();
  const method = readPublic('method.html').toString();
  assert(stego.includes('href="/method"'));
  assert(stego.includes('id="carrier-v1"'));
  assert(method.includes('href="/stego#carrier-v1"'));
  const manifest = JSON.parse(readPublic('stego-v1/vectors.json'));
  assert.equal(manifest.version, 1);
  assert.equal(manifest.vectors.length, 2);
  for (const vector of manifest.vectors) {
    const fixture = examples.images.find(
      (item) => item.file === vector.payload
    );
    const image = readPublic('stego-v1/' + vector.carrier);
    const payload = readPublic('stego-v1/' + vector.payload);
    assert(stego.includes('href="/stego-v1/' + vector.carrier + '"'));
    assert(stego.includes('href="/stego-v1/' + vector.payload + '"'));
    assert.equal(vector.passphrase, fixture.secret);
    assert.equal(vector.label, 4);
    assert.equal(payload.length, vector.bytes);
    assert.equal(
      createHash('sha256').update(image).digest('hex'),
      vector.carrierSha256
    );
    assert.equal(
      createHash('sha256').update(payload).digest('hex'),
      vector.payloadSha256
    );
    assert.deepEqual(image, Buffer.from(fixture.src.split(',')[1], 'base64'));
    assert.deepEqual(payload, bytes(vector.payload));
  }
});
