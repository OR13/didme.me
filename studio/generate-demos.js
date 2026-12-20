// Run only when refreshing the fixtures. Never send private keys to the page.
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function examples(page) {
  const cwd = mkdtempSync(join(tmpdir(), 'meme-demos-'));
  const read = (name) => readFileSync(join(cwd, name));
  const run = (args) =>
    execFileSync('openssl', args.split(' '), {
      cwd,
      encoding: 'utf8'
    }).trimEnd();
  function artifact(alg, kind, file, commands, output) {
    return {
      alg,
      kind,
      file,
      commands: commands.map((args) => 'openssl ' + args),
      output,
      body: read(file).toString('base64')
    };
  }
  function identity(name, alg, usage) {
    const id = name.toLowerCase();
    run(`genpkey -algorithm ${alg} -out ${id}.key`);
    run(`pkey -in ${id}.key -pubout -out ${id}.pub`);
    writeFileSync(
      join(cwd, 'leaf.cnf'),
      'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,' + usage + '\n'
    );
    run(
      `x509 -new -force_pubkey ${id}.pub -subj /CN=${name} -CA demo-ca.crt -CAkey ca.key -extfile leaf.cnf -out ${id}.crt -days 365`
    );
    run(`crl2pkcs7 -nocrl -certfile ${id}.crt -outform DER -out ${id}.p7b`);
    const extract = `cms -cmsout -inform DER -in ${id}.p7b -certsout ${id}.crt -noout`;
    const check = `verify -CAfile demo-ca.crt ${id}.crt`;
    run(extract);
    return artifact(
      alg,
      'public-key',
      id + '.p7b',
      [extract, check],
      run(check)
    );
  }
  try {
    run(
      'req -x509 -new -newkey ML-DSA-65 -noenc -keyout ca.key -out demo-ca.crt -subj /CN=Demo-CA -days 3650 -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign'
    );
    const alice = identity('Alice', 'ML-DSA-65', 'digitalSignature');
    const bob = identity('Bob', 'ML-KEM-768', 'keyEncipherment');
    writeFileSync(join(cwd, 'message.txt'), 'Meet at midnight.');
    const sign =
      'cms -sign -binary -nodetach -nocerts -nosmimecap -in message.txt -signer alice.crt -inkey alice.key -outform DER -out signed.cms';
    const encrypt =
      'cms -encrypt -binary -aes-256-gcm -in signed.cms -outform DER -out encrypted.cms bob.crt';
    run(sign);
    run(encrypt);
    const verify =
      'cms -verify -binary -inform DER -certfile alice.crt -CAfile demo-ca.crt';
    const decrypt = 'cms -decrypt -inform DER -in encrypted.cms -inkey bob.key';
    const files = [
      alice,
      bob,
      artifact(
        alice.alg,
        'signature',
        'signed.cms',
        [verify + ' -in signed.cms'],
        ''
      ),
      artifact(
        bob.alg,
        'ciphertext',
        'encrypted.cms',
        [decrypt + ' | openssl ' + verify],
        ''
      )
    ];
    const demos = await page.evaluate(
      (items) => window.generateDemos(items),
      files
    );
    for (const image of demos.images) {
      const recovered = Buffer.from(image.body, 'base64');
      if (!recovered.equals(read(image.file)))
        throw Error('Recovery failed for ' + image.file);
      writeFileSync(join(cwd, image.file), recovered);
    }
    // Use both recovered certificates and a separately trusted root.
    for (const key of demos.images.slice(0, 2)) {
      run(key.commands[0].slice('openssl '.length));
      key.output = run(key.commands[1].slice('openssl '.length));
    }
    const signed = read('signed.cms');
    const opened = execFileSync('openssl', decrypt.split(' '), { cwd });
    if (!opened.equals(signed))
      throw Error('Decryption did not recover the signed CMS file');
    for (const [index, input] of [signed, opened].entries()) {
      const result = spawnSync('openssl', verify.split(' '), { cwd, input });
      if (result.status !== 0) throw Error(result.stderr.toString());
      if (!result.stdout.equals(read('message.txt')))
        throw Error('CMS plaintext mismatch');
      demos.images[index + 2].output =
        result.stderr.toString().trim() + '\n' + result.stdout.toString();
    }
    demos.demoCA = read('demo-ca.crt').toString();
    return demos;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const script = await build({
  entryPoints: ['demo-source.js'],
  bundle: true,
  write: false,
  format: 'iife'
});
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto(new URL('./index.html', import.meta.url).href);
  await page.addScriptTag({ content: script.outputFiles[0].text });
  const demos = await examples(page);
  writeFileSync('demos.json', JSON.stringify(demos, null, 2) + '\n');
} finally {
  await browser.close();
}
