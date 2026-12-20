import '../welcome.js';
import { images, prose } from '../demos.json';
import { reportRow } from '../trials.js';
import { sharePrefix, shareRoute } from './share.js';

const $ = (id) => document.getElementById(id);
if (location.protocol === 'file:') {
  $('vaultLink').href = 'vault.html';
  $('openWorkspace').href = 'vault.html#/stego/hide';
}

function forwardShare() {
  const token = location.hash.slice(1);
  if (!token.startsWith(sharePrefix)) return;
  const vault = location.protocol === 'file:' ? 'vault.html' : '/vault/';
  location.replace(vault + shareRoute + token);
}
forwardShare();
window.addEventListener('hashchange', forwardShare);

const descriptions = {
  'ML-DSA-65':
    'Bob checks Alice’s signing certificate against the demo certificate authority. Her public key verifies her signatures.',
  'ML-KEM-768':
    'Alice checks Bob’s certificate against the same authority before using his public key to encrypt a message.',
  signature:
    'Alice signs “Meet at midnight.” The message and signature travel together in one CMS file.',
  ciphertext:
    'Alice encrypts the signed file for Bob. He decrypts it with his private key, then verifies Alice’s signature.'
};
function showImage({
  alg,
  kind,
  file,
  size,
  commands,
  output,
  secret,
  results,
  src
}) {
  $('fileName').textContent = file;
  $('commands').replaceChildren(
    ...commands.map((command) => {
      const line = document.createElement('code');
      line.textContent = command
        .replace(' | openssl ', ' |\n  openssl ')
        .replace(
          / (?=-certsout |-certfile |-inkey )/g,
          ' ' + String.fromCharCode(92) + '\n  '
        );
      return line;
    })
  );
  $('output').textContent = output;
  $('demoCity').src = src;
  $('imageKey').textContent = secret;
  $('artifactLabel').textContent =
    alg +
    (kind === 'ciphertext' ? ' + AES-256-GCM' : '') +
    ' · ' +
    size.toLocaleString('en-US') +
    ' bytes';
  $('artifactName').textContent = {
    'public-key':
      alg === 'ML-DSA-65'
        ? 'Alice’s signing certificate'
        : 'Bob’s encryption certificate',
    signature: 'Alice signs',
    ciphertext: 'Bob decrypts'
  }[kind];
  $('artifactInfo').textContent = descriptions[kind] || descriptions[alg];
  $('examples').replaceChildren();
  for (const [name, ok] of results) reportRow($('examples'), name, ok);
}

function excerpt(role, carrier) {
  $('demo' + role).textContent =
    carrier.slice(0, 185).replace(/\s+\S*$/, '') + '…';
  $('size' + role).textContent =
    carrier.length.toLocaleString('en-US') + ' characters total';
}
function showExchange({ secret, question, answer, request, reply }) {
  $('demoKey').textContent = secret;
  $('plainRequest').textContent = question;
  $('plainReply').textContent = answer;
  excerpt('Request', request);
  excerpt('Reply', reply);
  $('demoStatus').textContent = 'Request and reply authenticated.';
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function rotate(section, counter, items, display) {
  let timer,
    visible = false,
    current = 0;
  const button = $(counter);
  let pending = items.slice(1);
  function show(item) {
    display(item);
    button.textContent =
      (section === 'survival' ? 'Step 0' : 'Example 0') +
      (current + 1) +
      ' / 0' +
      items.length;
    button.setAttribute(
      'aria-label',
      button.textContent + ' · ' + button.title
    );
  }
  function next() {
    current = (current + 1) % items.length;
    if (section === 'survival') {
      show(items[current]);
      schedule();
      return;
    }
    if (!pending.length) pending = items.slice();
    const choices = pending.filter((item) => item !== last);
    const item = choices[Math.floor(Math.random() * choices.length)];
    pending.splice(pending.indexOf(item), 1);
    last = item;
    show(item);
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (visible && !document.hidden && !reduced.matches)
      timer = setTimeout(next, 35000);
  }
  let last = items[0];
  show(last);
  button.addEventListener('click', next);
  document.addEventListener('visibilitychange', schedule);
  reduced.addEventListener('change', schedule);
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.intersectionRatio >= 0.15;
      schedule();
    },
    { threshold: 0.15 }
  ).observe($(section));
}
rotate('survival', 'imageIndex', images, showImage);
rotate('auraspeak', 'proseIndex', prose, showExchange);
