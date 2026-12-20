import { hex } from '../vault-crypto.js';
import { encryptToPoem, openPoem } from './oramath.ts';
import { maxMessageBytes } from './limits.ts';
import { makeShareURL, readShareToken, shareRoute } from './share.js';
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const $ = (id) => document.getElementById(id);
const roles = ['request', 'reply', 'standalone'];

// The OR13 browser profile tracks acceptance separately for each direction.
function accept(role, id) {
  const key = 'didme.auraspeak.accepted';
  const fingerprint = Array.from(id, (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
  const entry = role + ':' + fingerprint;
  const seen = JSON.parse(sessionStorage.getItem(key) || '[]');
  if (seen.includes(entry))
    throw Error('This ' + role + ' was already opened in this tab.');
  if (seen.length >= 256) throw Error('This tab’s exchange history is full.');
  sessionStorage.setItem(key, JSON.stringify([...seen, entry]));
}

export function setupAuraspeak({ copy, useMessage, messageBytes }) {
  let role = 'request',
    revision = 0;
  const carriers = { request: '', reply: '', standalone: '' };
  const outgoing = {};
  const note = (msg, error = false) => {
    $('auraStatus').className = error ? 'error' : '';
    $('auraStatus').textContent = msg;
  };
  function reset() {
    revision++;
    $('opened').hidden = true;
    $('recovered').value = '';
    note('');
    $('copyPoem').disabled = $('decodePoem').disabled = !$('poem').value.trim();
    $('sharePoem').disabled =
      !outgoing[role] || outgoing[role] !== $('poem').value;
    $('sharePoemBox').hidden = true;
    $('sharePoemURL').value = '';
  }
  function chooseRole(next) {
    carriers[role] = $('poem').value;
    if (role === 'reply') carriers.request = $('parentPoem').value;
    role = next;
    for (const id of roles)
      $(id).setAttribute('aria-pressed', String(id === role));
    $('parentBox').hidden = role !== 'reply';
    $('parentPoem').value = carriers.request;
    $('carrierLabel').textContent = $(role).textContent + ' carrier';
    $('poem').value = carriers[role];
    reset();
  }
  async function operate(encode) {
    const poem = $('poem').value,
      body = messageBytes(),
      parent = $('parentPoem').value;
    if (
      encode &&
      poem.trim() &&
      !confirm('Replace this carrier with a new one?')
    )
      return;
    reset();
    const id = revision;
    $('encodePoem').disabled = $('decodePoem').disabled = true;
    try {
      const key = $('auraSecret').value;
      if (/^m1\.|^[0-9a-f]{64}$/i.test(key.trim()))
        throw Error('Raw keys are not supported. Enter a passphrase.');
      if (id !== revision) return;
      let binding;
      if (role === 'request') binding = 'request';
      if (role === 'reply') {
        if (!parent.trim())
          throw Error(
            'Paste the original request carrier or share link first.'
          );
        let original = parent;
        if (parent.trim().startsWith('https://didme.me/#')) {
          const request = await readShareToken(
            parent.trim().slice('https://didme.me/#'.length)
          );
          if (request.role !== 'request')
            throw Error('Use the original request share link.');
          original = request.carrier;
        }
        binding = { replyTo: (await openPoem(original, key, 'request')).id };
      }
      if (id !== revision) return;
      if (encode) {
        const bytes = body;
        if (!bytes.length) throw Error('Enter a message in the editor above.');
        if (bytes.length > maxMessageBytes)
          throw Error('Auraspeak allows up to 1,024 bytes.');
        const carrier = await encryptToPoem(bytes, key, binding);
        if (id !== revision) return;
        $('poem').value = outgoing[role] = carrier;
        $('copyPoem').disabled = $('sharePoem').disabled = false;
        note(
          'Encoded ' +
            bytes.length +
            ' bytes into ' +
            carrier.length.toLocaleString('en-US') +
            ' characters.'
        );
      } else {
        const opened = await openPoem(poem, key, binding);
        if (id !== revision) return;
        let value = opened.message;
        try {
          value = decoder.decode(opened.message);
        } catch {
          // Authenticated binary requests are valid Auraspeak carriers.
          value = opened.message;
        }
        if (binding)
          accept(role, role === 'request' ? opened.id : binding.replyTo);
        $('opened').hidden = false;
        $('recovered').value =
          typeof value === 'string' ? value : 'Hex · ' + hex(value);
        $('useRecovered').onclick = () => {
          if (useMessage(value)) showHide();
        };
        $('respond').hidden = role !== 'request';
        note('Carrier authenticated.');
      }
    } catch (e) {
      if (id === revision) note(e.message, true);
    } finally {
      $('encodePoem').disabled = false;
      $('decodePoem').disabled = !$('poem').value.trim();
    }
  }
  for (const id of roles)
    $(id).onclick = () => {
      if (id !== role) chooseRole(id);
    };
  for (const id of ['poem', 'parentPoem', 'auraSecret'])
    $(id).oninput = (event) => {
      if (id === 'auraSecret' && event.isTrusted) $('auraPhrase').value = '';
      reset();
    };
  reset();
  $('encodePoem').onclick = () => operate(true);
  $('decodePoem').onclick = () => operate(false);
  $('copyPoem').onclick = async () => {
    try {
      await copy($('poem').value);
    } catch {
      $('poem').select();
      note('Copy the selected text manually.');
    }
  };
  $('sharePoem').onclick = async () => {
    if (!outgoing[role] || outgoing[role] !== $('poem').value) return;
    const id = revision;
    try {
      const link = await makeShareURL($('poem').value, role);
      if (id !== revision) return;
      $('sharePoemURL').value = link;
      $('sharePoemBox').hidden = false;
      try {
        await copy(link);
        if (id === revision)
          note('Share link copied. Send the passphrase separately.');
      } catch {
        if (id !== revision) return;
        $('sharePoemURL').select();
        note('Copy the selected link and send the passphrase separately.');
      }
    } catch (error) {
      if (id === revision) note(error.message, true);
    }
  };
  async function receiveShare() {
    if (!location.hash.startsWith(shareRoute)) return;
    const token = location.hash.slice(shareRoute.length);
    history.replaceState(history.state, '', shareRoute.slice(0, -1));
    reset();
    const id = revision;
    try {
      const incoming = await readShareToken(token);
      if (id !== revision || location.hash !== shareRoute.slice(0, -1)) return;
      chooseRole(incoming.role);
      $('poem').value = incoming.carrier;
      reset();
      note(
        incoming.role === 'reply'
          ? 'Reply loaded. Enter its passphrase and paste the original request carrier or share link.'
          : 'Carrier loaded. Enter its passphrase to open it.'
      );
    } catch (error) {
      if (id === revision && location.hash === shareRoute.slice(0, -1))
        note(error.message, true);
    }
  }
  window.addEventListener('hashchange', receiveShare);
  receiveShare();
  function showHide() {
    if (/^#\/text-stego\/reveal$/.test(location.hash))
      location.hash = '/text-stego/hide';
  }
  $('respond').onclick = () => {
    if (!useMessage('')) return;
    chooseRole('reply');
    showHide();
    note('Write your reply in the message editor.');
  };
  $('useDraft').onclick = () => {
    if (!useMessage($('draft').value)) return;
    if (role === 'request' && $('poem').value.trim()) chooseRole('reply');
    $('auraspeak').open = true;
    note('Review the draft in the editor, then encode it.');
  };
  if (location.hash === '#auraspeak') {
    $('auraspeak').open = true;
    $('auraspeak').scrollIntoView({ block: 'start' });
  }
}
