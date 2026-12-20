import {
  list,
  files,
  openFile,
  deleteFile,
  storeFile,
  read,
  saveResource,
  resourceBytes,
  protect,
  cacheCertificate
} from './vault-store.js';
import {
  DSA,
  KEM,
  importPublic,
  hex,
  digest,
  decode,
  imageLabel,
  publicBytes
} from './vault-crypto.js';
import { certificateInfo, cmsInfo, issuedFields } from './cms.js';
import { signingView, verifySignedImage } from './sign-image.js';
import { recoverImage } from './image-payload.js';
import { canIssue, issuerCreated } from './issue.js';
import { encryptFile, decryptFile } from './envelope.js';
import { encode } from './trials.js';
import { city } from './city.js';
import { downloadInfo, hideFile, revealFile, setStegoMode } from './ui.js';

const $ = (id) => document.getElementById(id);
const labels = {
  overview: 'Overview',
  secrets: 'Secrets',
  certificates: 'Certificates',
  signatures: 'Signatures',
  ciphertexts: 'Ciphertexts',
  files: 'Files',
  'stego/hide': 'Hide',
  'stego/reveal': 'Reveal',
  'text-stego/hide': 'Hide',
  'text-stego/reveal': 'Reveal'
};
const icons = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  secrets: 'M14 14a6 6 0 1 0-4-4L3 17v4h4v-3h3v-3zM16 7h1',
  certificates:
    'M3 3h18v14h-4M7 17H3zM7 7h10M15 14a3 3 0 1 1-6 0 3 3 0 1 1 6 0M10 16l-1 6 3-2 3 2-1-6',
  signatures: 'M4 19h16M5 15l9-9 4 4-9 9H5zM14 6l2-2 4 4-2 2',
  ciphertexts: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  files: 'M5 2h9l5 5v15H5zM14 2v6h5M8 13h8M8 17h6',
  'text-stego/hide': 'M4 5h16M4 10h16M4 15h12M4 20h8',
  'text-stego/reveal':
    'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  'stego/hide': 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9h1',
  'stego/reveal':
    'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'
};
function el(tag, value, cls) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (cls) node.className = cls;
  return node;
}
function privateKeyStatus(secret) {
  return secret?.privateKey
    ? link('secrets/' + secret.id, 'Available in this browser')
    : 'No match in this vault';
}
function icon(type) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', icons[type]);
  svg.append(path);
  return svg;
}
function link(route, title, cls) {
  const a = el('a', title, cls);
  a.href = '#/' + route;
  return a;
}
const artifactSections = {
  signatures: { noun: 'Signature', format: 'ML-DSA-65 · Detached signature' },
  ciphertexts: { noun: 'Ciphertext', format: 'CMS · AuthEnvelopedData' }
};
const artifactSection = (item) =>
  item?.type !== 'files'
    ? null
    : item.signerCert || item.signatureFile
    ? 'signatures'
    : item.ciphertext
    ? 'ciphertexts'
    : null;
const artifactFormat = (item) =>
  item?.signerCert ? artifactSections.signatures.format : item?.format;
const has = (b, ...prefix) => prefix.every((v, i) => b[i] === v);
const hash = async (b) => hex(await digest(b));
const bytesLabel = (n) =>
  n > 999999
    ? (n / 1e6).toFixed(2) + ' MB'
    : n > 999
    ? (n / 1000).toFixed(1) + ' KB'
    : n + ' B';
const relative = new Intl.RelativeTimeFormat('en');
function updateAge(time) {
  const minutes = (Date.now() - Number(time.dataset.created)) / 60000;
  const units = [
    [525960, 'year'],
    [43830, 'month'],
    [10080, 'week'],
    [1440, 'day'],
    [60, 'hour'],
    [1, 'minute']
  ];
  const unit = units.find(([length]) => minutes >= length);
  time.textContent = unit
    ? relative.format(-Math.floor(minutes / unit[0]), unit[1])
    : 'Just now';
}
function relativeAge(created) {
  const time = el('time');
  time.dateTime = new Date(created).toISOString();
  time.title = new Date(created).toLocaleString();
  time.dataset.created = created;
  updateAge(time);
  return time;
}
function parse(bytes) {
  const text = new TextDecoder().decode(bytes).trim();
  const pem =
    /^-----BEGIN (CERTIFICATE|PKCS7|CMS)-----\s+([a-z0-9+/=\s]+)-----END \1-----$/i.exec(
      text
    );
  const der = pem ? decode(pem[2]) : publicBytes(bytes);
  const cms = cmsInfo(der);
  const certificate = cms?.certificate || der;
  return { der, certificate, cert: certificateInfo(certificate), cms };
}
export async function certificateRecord(bytes, name, issuer) {
  const { certificate, cert } = parse(bytes);
  if (!cert) throw Error('Unsupported certificate.');
  return {
    id: await hash(certificate),
    type: 'certificates',
    issuer,
    name,
    created: Date.now(),
    size: bytes.length,
    certificateAlg: cert.alg,
    format: 'X.509 certificate · ' + cert.alg
  };
}
export async function archiveCert(bytes, name, issuer) {
  const meta = await certificateRecord(bytes, name, issuer);
  await saveResource(meta, bytes);
  return meta.id;
}
async function protectBundle(id, bytes) {
  const key = id + '/certificate';
  return { id: key, binary: true, ...(await protect(key, bytes)) };
}
async function checkSignature(certificate, issuer) {
  if (!issuer) return 'Not checked';
  try {
    const extra = issuedFields(certificate);
    const key = await importPublic(certificateInfo(issuer).spki, DSA);
    return (await crypto.subtle.verify(
      DSA,
      key,
      extra.signatureBytes,
      extra.tbs
    ))
      ? 'Verified with local issuer'
      : 'Verification failed';
  } catch {
    return 'Unavailable in this browser';
  }
}
export async function archiveCertificateImage(
  bundle,
  name,
  issuer,
  { png, canvas },
  phraseId,
  newIssuer
) {
  const cert = await certificateRecord(bundle, name, issuer);
  const bytes = new Uint8Array(await png.arrayBuffer());
  const id = crypto.randomUUID();
  const image = {
    id,
    type: 'images',
    mime: 'image/png',
    size: bytes.length,
    created: Date.now(),
    name: (await hash(bytes)).slice(0, 8) + '.png',
    format: 'PNG · ' + canvas.width + ' × ' + canvas.height,
    certificateId: cert.id,
    savedBundle: await protectBundle(id, bundle),
    certificateAlg: cert.certificateAlg,
    phraseId,
    issuer,
    certificateName: name
  };
  await saveResource(image, bytes, newIssuer);
  return id;
}
export async function dashboard({
  generatePhrase,
  initializeVault,
  status,
  importKey,
  download,
  selectKey,
  prepareCertificate,
  selectMessage,
  refreshFiles,
  selectedId
}) {
  // Next 12 removes a trailing slash on entry. Keep this change local to the vault.
  if (location.pathname === '/vault')
    history.replaceState(
      history.state,
      '',
      '/vault/' + location.search + location.hash
    );
  for (const type of Object.keys(labels)) {
    const group = {
      secrets: 'Resources',
      'stego/hide': 'Image Stego',
      'text-stego/hide': 'Text Stego'
    }[type];
    if (group) $('routes').append(el('small', group));
    const a = link(type, labels[type]);
    a.prepend(icon(type));
    a.dataset.type = type;
    a.append(el('span'));
    $('routes').append(a);
  }
  const imageAction = link('stego/hide', '', 'overviewPrimary');
  imageAction.append(el('strong', 'Hide in images'));
  $('shortcuts').append(imageAction);
  for (const [path, glyph, label] of [
    ['text-stego/hide', 'text-stego/hide', 'Hide in text'],
    ['secrets/new', 'secrets', 'Generate secrets']
  ]) {
    const a = link(path, label);
    a.prepend(icon(glyph));
    $('shortcuts').append(a);
  }
  const starter = $('getStarted');
  starter.onclick = async () => {
    starter.disabled = true;
    starter.textContent = 'Setting up…';
    status('Creating your passphrase and certificates in this browser…');
    const startedOn = version;
    try {
      const created = await initializeVault();
      if (version === startedOn) {
        await render();
        if (route === 'overview') {
          status(created ? 'Passphrase and certificates ready.' : 'Vault ready.');
          imageAction.focus();
        }
      } else {
        await refresh();
      }
    } catch (error) {
      if (version === startedOn)
        status('Could not set up the vault. ' + error.message, true);
    } finally {
      starter.disabled = false;
      starter.textContent = 'Get started';
    }
  };
  const closeMenu = () => {
    $('menu').setAttribute('aria-expanded', 'false');
    $('rail').classList.remove('opened');
  };
  $('menu').onclick = () => {
    $('menu').setAttribute(
      'aria-expanded',
      String($('rail').classList.toggle('opened'))
    );
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#menu')) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
  });
  let items = [],
    route,
    version = 0,
    preview;
  let certificates = new Map();
  async function indexCertificates(records) {
    const index = new Map();
    const add = (id, source, kind, name, format) => {
      if (!index.has(id))
        index.set(id, {
          id,
          type: 'certificates',
          source,
          kind,
          name,
          format,
          created: source.created
        });
    };
    for (const item of records) {
      if (!item.image || !item.certificateId) continue;
      add(
        item.certificateId,
        item,
        'certificate',
        item.certificateName || item.certificateId.slice(0, 12) + '.p7b',
        'Hidden cert · ' + (item.certificateAlg || 'P7B')
      );
      if (item.issuer) {
        const info = certificateInfo(item.issuer);
        add(
          await hash(item.issuer),
          item,
          'issuer',
          info?.subject.replace(/^CN=/, '') || 'Local issuer',
          'Local issuer · ML-DSA-65'
        );
      }
    }
    for (const item of records) {
      if (item.certificateFile)
        add(item.id, item, 'import', item.name, item.format);
    }
    for (const issuer of await list('local')) {
      if (!issuer.id.startsWith('issuer/')) continue;
      add(
        issuer.id.slice(7),
        { issuer: issuer.ca, created: issuerCreated(issuer) },
        'issuer',
        issuer.name,
        'Local issuer · ML-DSA-65'
      );
    }
    return index;
  }
  async function refresh() {
    const [keys, resources] = await Promise.all(
      ['keys', 'resources'].map(list)
    );
    items = [
      ...resources
        .filter((r) => r.type !== 'files')
        .map((r) =>
          r.type === 'certificates'
            ? { ...r, type: 'files', certificateFile: true }
            : r.type === 'images'
            ? {
                ...r,
                type: 'files',
                image: true,
                ...(r.certificateId && {
                  name: r.name.replace(/\.png$/i, ''),
                  format: r.format.replace(/^PNG/, 'Image')
                })
              }
            : r
        ),
      ...(await files(resources)),
      ...keys.map((k) => ({
        ...k,
        type: 'secrets',
        format:
          k.alg === 'Passphrase'
            ? 'Passphrase · 12 words'
            : k.alg === 'Studio'
            ? 'Shared key · 256-bit'
            : k.alg +
              ' · ' +
              (k.privateKey
                ? 'Key pair'
                : k.publicKey
                ? 'Public key'
                : 'Shared key')
      }))
    ].sort((a, b) => b.created - a.created);
    certificates = await indexCertificates(items);
    for (const a of $('routes').children) {
      const type = a.dataset.type;
      if (!type) continue;
      const count =
        type === 'certificates'
          ? certificates.size
          : items.filter((x) => x.type === type || artifactSection(x) === type)
              .length;
      a.lastChild.textContent = [
        'overview',
        'text-stego/hide',
        'text-stego/reveal',
        'stego/hide',
        'stego/reveal'
      ].includes(type)
        ? ''
        : count;
    }
  }
  async function savedCertificate(item, fromImage = false) {
    let data;
    if (item.savedBundle && !fromImage) {
      data = await read(item.savedBundle);
    } else {
      const phrase = items.find(
        (x) => x.id === item.phraseId && x.alg === 'Passphrase'
      );
      if (!phrase) throw Error('Passphrase missing');
      const image = new Blob([await resourceBytes(item.id)], {
        type: item.mime
      });
      const recovered = await recoverImage(image, await read(phrase));
      if (recovered.type !== 4) throw Error('Unexpected payload');
      data = recovered.data;
    }
    const certificate = cmsInfo(data)?.certificate;
    if (!certificate || (await hash(certificate)) !== item.certificateId)
      throw Error('Certificate mismatch');
    if (!item.savedBundle) {
      const saved = await protectBundle(item.id, data);
      await cacheCertificate(item.id, item.certificateId, saved);
      item.savedBundle = saved;
    }
    return { certificate, data };
  }
  async function showEmbedded(item, tree, certificate) {
    const info = certificateInfo(certificate);
    const state = await checkSignature(certificate, item.issuer);
    const valid = state === 'Verified with local issuer';
    const row = link('files/' + item.id + '/certificate', '', 'nestedFile');
    for (const [label, value] of [
      ['Subject', info.subject],
      ['Issuer', info.issuer]
    ]) {
      const field = el('div');
      field.append(el('small', label), el('b', value.replace(/^CN=/, '')));
      row.append(field);
    }
    row.append(
      el('span', 'P7B · ' + info.alg),
      el('span', valid ? 'Signature valid' : state, valid ? '' : 'warning'),
      el('i', '›')
    );
    tree.replaceChildren(row);
  }
  async function expandImage(item, tree) {
    tree.textContent = 'Checking image…';
    try {
      const { certificate } = await savedCertificate(item, true);
      await showEmbedded(item, tree, certificate);
    } catch {
      tree.textContent = 'Could not recover a certificate from this image.';
    }
  }
  const certColumns = ['Subject', 'Thumbprint', 'Algorithm', 'Saved'];
  async function describeCertificate(entry) {
    const { kind, source } = entry;
    try {
      const info =
        kind === 'import'
          ? parse(await resourceBytes(entry.id)).cert
          : certificateInfo(
              kind === 'issuer'
                ? source.issuer
                : (await savedCertificate(source)).certificate
            );
      entry.issuerLabel = info.issuer.replace(/^CN=/, '');
      entry.subjectLabel = info.subject.replace(/^CN=/, '');
      entry.certificateAlg = info.alg;
    } catch {
      entry.issuerLabel =
        (source.issuer && certificateInfo(source.issuer))?.subject.replace(
          /^CN=/,
          ''
        ) || '—';
      entry.subjectLabel = 'Unavailable';
      entry.certificateAlg = source.certificateAlg || '—';
    }
  }
  function certificateRow(entry) {
    const row = el('tr', '', 'certRow');
    const subject = link('certificates/' + entry.id, entry.subjectLabel || '…');
    row.onclick = (event) => {
      if (!event.target.closest('a') && !window.getSelection()?.toString())
        subject.click();
    };
    const short = entry.id.slice(0, 8) + '…' + entry.id.slice(-8);
    const values = [
      subject,
      short,
      entry.certificateAlg || '…',
      relativeAge(entry.created)
    ];
    values.forEach((value, i) => {
      const cell = row.insertCell();
      cell.append(value);
      if (i === 1) cell.title = entry.id;
    });
    return row;
  }
  const expandedImages = new Set();
  function rows() {
    const query = $('filter').value.toLowerCase();
    const collection =
      route === 'certificates'
        ? [...certificates.values()].sort((a, b) => b.created - a.created)
        : items;
    const results = collection.filter(
      (x) =>
        (route === 'overview' ||
          x.type === route ||
          artifactSection(x) === route) &&
        [
          x.name,
          x.format,
          x.id,
          x.type,
          x.issuerLabel,
          x.subjectLabel,
          x.certificateAlg,
          x.certificateId && 'Hidden cert P7B',
          artifactSections[artifactSection(x)]?.format
        ]
          .join(' ')
          .toLowerCase()
          .includes(query)
    );
    const list = $('records');
    list.replaceChildren();
    if (route === 'certificates') {
      const scroll = el('div', '', 'certScroll');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', 'Certificate list');
      const table = el('table', '', 'certTable');
      table.setAttribute('aria-label', 'Certificates');
      const header = table.createTHead().insertRow();
      for (const label of certColumns) {
        const th = el('th', label);
        th.scope = 'col';
        header.append(th);
      }
      const body = table.createTBody();
      body.append(...results.map(certificateRow));
      if (!results.length) {
        const empty = body.insertRow().insertCell();
        empty.colSpan = certColumns.length;
        empty.className = 'blank';
        empty.textContent = query
          ? 'No matching certificates.'
          : 'No saved certificates yet.';
      }
      scroll.append(table);
      list.append(scroll);
      return;
    }
    if (!results.length) {
      list.append(
        el(
          'p',
          query
            ? 'No matching resources.'
            : route === 'overview'
            ? 'Import a file or create a text file to see it here.'
            : 'No saved ' + labels[route].toLowerCase() + ' yet.',
          'blank'
        )
      );
      return;
    }
    for (const x of results.slice(0, route === 'overview' ? 6 : undefined)) {
      const section = artifactSections[route] ? route : x.type;
      const a = link(section + '/' + x.id, '', 'record');
      a.append(
        icon(section),
        el('b', x.name),
        el('span', artifactSections[section] ? artifactFormat(x) : x.format),
        relativeAge(x.created),
        el('i', '›')
      );
      const related = artifactSection(x);
      const relation = related ? labels[related] : 'Certificates';
      if (route === 'files' && (related || (x.image && x.certificateId))) {
        const group = el('div', '', 'imageGroup');
        const toggle = el('button', '', 'toggleCertificates');
        toggle.type = 'button';
        const tree = el('div', '', 'fileContents');
        tree.id = 'related-' + x.id;
        toggle.setAttribute('aria-controls', tree.id);
        const setExpanded = (open) => {
          tree.hidden = !open;
          toggle.setAttribute('aria-expanded', String(open));
          toggle.title =
            (open ? 'Collapse' : 'Expand') +
            ' ' +
            relation.toLowerCase() +
            ' for ' +
            x.name;
          toggle.setAttribute('aria-label', toggle.title);
          if (open) {
            expandedImages.add(x.id);
            if (related && !tree.hasChildNodes()) {
              const item = link(
                related + '/' + x.id,
                '',
                'nestedFile relatedArtifact'
              );
              item.append(
                icon(related),
                el('b', artifactSections[related].noun),
                el('span', artifactFormat(x)),
                el('i', '›')
              );
              tree.append(item);
            } else if (!tree.hasChildNodes()) expandImage(x, tree);
          } else expandedImages.delete(x.id);
        };
        toggle.onclick = () => setExpanded(tree.hidden);
        setExpanded(expandedImages.has(x.id));
        tree.setAttribute('role', 'group');
        tree.setAttribute('aria-label', relation + ' for ' + x.name);
        group.append(toggle, a, tree);
        list.append(group);
      } else list.append(a);
    }
  }
  $('filter').oninput = rows;
  function button(name, fn) {
    const b = el('button', name);
    b.onclick = async () => {
      try {
        b.disabled = true;
        await fn();
      } catch (e) {
        status(e.message, true);
      } finally {
        b.disabled = false;
      }
    };
    return b;
  }
  async function fileDownload(bytes, extension, compact = false) {
    const info = await downloadInfo(new Blob([bytes]), extension);
    const label = compact ? 'Download ' + extension.toUpperCase() : 'Download';
    const save = button(label, () => download(info.name, bytes));
    if (!compact) save.append(el('span', info.text));
    save.className = 'fileDownload';
    return save;
  }
  function certificateTools(
    container,
    panel,
    certificate,
    cert,
    pair,
    token,
    preferred
  ) {
    const signing = cert.alg === DSA;
    const operations = signing ? ['Sign', 'Verify'] : ['Encrypt', 'Decrypt'];
    for (const op of operations) {
      const control = button(op, () => {
        const closing = control.getAttribute('aria-expanded') === 'true';
        for (const b of container.querySelectorAll('[aria-expanded]'))
          b.setAttribute('aria-expanded', 'false');
        panel.replaceChildren();
        panel.hidden = closing;
        if (closing) return;
        control.setAttribute('aria-expanded', 'true');
        if (op === 'Sign') {
          signingView(
            panel,
            pair,
            certificate,
            items.filter((x) => x.alg === 'Passphrase'),
            preferred,
            generatePhrase,
            () => token === version
          );
          return;
        }
        const input = (title) => {
          const label = el('label', title);
          const picker = el('input');
          picker.type = 'file';
          label.append(picker);
          panel.append(label);
          return picker;
        };
        const source = input(
          op === 'Decrypt'
            ? 'Encrypted file (.cms)'
            : op === 'Verify'
            ? 'Original file'
            : 'File to ' + op.toLowerCase()
        );
        const signature = op === 'Verify' && input('Detached signature (.sig)');
        const report = el('div');
        report.setAttribute('role', 'status');
        const run = button(
          op === 'Verify' ? 'Verify signature' : op + ' and download',
          async () => {
            const file = source.files[0],
              sig = signature && signature.files[0];
            if (!file || (signature && !sig)) return;
            report.textContent = '';
            try {
              if (file.size > (op === 'Decrypt' ? 67584 : 65536))
                throw Error('Choose a file up to 64 KiB.');
              if (sig && sig.size !== 3309)
                throw Error('Choose a detached ML-DSA-65 signature.');
              source.disabled = true;
              if (signature) signature.disabled = true;
              const bytes = new Uint8Array(await file.arrayBuffer());
              const publicKey = await importPublic(cert.spki, cert.alg);
              let result, ext;
              if (op === 'Verify') {
                const valid = await crypto.subtle.verify(
                  DSA,
                  publicKey,
                  await sig.arrayBuffer(),
                  bytes
                );
                report.textContent = valid
                  ? 'Signature verified.'
                  : 'Signature does not match.';
                return;
              }
              if (op === 'Encrypt') {
                result = await encryptFile(certificate, publicKey, bytes);
                ext = 'cms';
              } else {
                result = await decryptFile(certificate, pair.privateKey, bytes);
                ext = 'bin';
              }
              const name = (await hash(result)).slice(0, 8) + '.' + ext;
              if (token === version && run.isConnected) {
                if (op === 'Encrypt') {
                  const id = crypto.randomUUID();
                  await saveResource(
                    {
                      id,
                      type: 'files',
                      ciphertext: true,
                      recipientCertificateId: await hash(certificate),
                      name,
                      created: Date.now(),
                      size: result.length,
                      format: artifactSections.ciphertexts.format
                    },
                    result
                  );
                  if (token !== version || !run.isConnected) return;
                  await refresh();
                  if (token !== version || !run.isConnected) return;
                  report.replaceChildren(
                    'Saved in this browser. ',
                    link('files/' + id, 'Open ciphertext file')
                  );
                } else report.textContent = 'Downloaded ' + name;
                download(name, result);
              }
            } catch (error) {
              report.textContent =
                op === 'Decrypt'
                  ? 'Could not decrypt this CMS file with this certificate.'
                  : error.message;
            } finally {
              source.disabled = false;
              if (signature) signature.disabled = false;
            }
          }
        );
        const update = () => {
          run.disabled =
            !source.files.length || (signature && !signature.files.length);
        };
        panel.onchange = () => {
          report.textContent = '';
          update();
        };
        update();
        panel.append(run, report);
      });
      control.setAttribute('aria-expanded', 'false');
      if ((op === 'Sign' || op === 'Decrypt') && !pair?.privateKey) {
        control.disabled = true;
        control.title = 'Matching private key unavailable';
      }
      container.append(control);
    }
  }
  async function carrierDetails(item, bytes, img, dl, actions, token) {
    const box = $('resource');
    const view = el('div', '', 'carrierDetails');
    const left = el('div'),
      right = el('div', '', 'certificateReadout');
    const png = new Blob([bytes], { type: item.mime });
    const pending = el('button', 'Preparing image…', 'fileDownload');
    pending.disabled = true;
    const imageFormat = dl.querySelector('dd');
    imageFormat.className = 'downloadFormat';
    imageFormat.append(pending);
    left.append(img);
    const heading = el('h2', 'Image');
    const summary = el('p', 'Checking image…', 'notice');
    const tree = el('div', '', 'fileContents');
    right.append(heading, dl, tree, summary);
    view.append(left, right);
    box.replaceChildren(view);

    const phrase = items.find(
      (x) =>
        x.type === 'secrets' && x.id === item.phraseId && x.alg === 'Passphrase'
    );
    try {
      if (!phrase) throw Error();
      const secret = await read(phrase);
      const { canvas, type, data } = await recoverImage(png, secret);
      if (type !== 4 || token !== version) throw Error();
      if (item.signerCert) {
        const { original, cert } = await verifySignedImage(item, data);
        heading.textContent = 'Signed image';
        const signerId = await hash(item.signerCert);
        const signer = el('dd');
        signer.append(
          certificates.has(signerId)
            ? link('certificates/' + signerId, cert.subject)
            : cert.subject
        );
        const signature = el(
          'dd',
          'ML-DSA-65 · Signature valid',
          'downloadFormat'
        );
        const saveSig = await fileDownload(data, 'sig', true);
        saveSig.id = 'downloadSignature';
        signature.append(saveSig);
        const source = el('dd', bytesLabel(original.length), 'downloadFormat');
        source.append(
          await fileDownload(original, item.originalText ? 'txt' : 'bin', true)
        );
        dl.append(
          el('dt', 'Signed by'),
          signer,
          el('dt', 'Signature'),
          signature,
          el('dt', 'Original'),
          source
        );
        tree.remove();
      } else {
        const bundle = cmsInfo(data);
        if (
          !bundle?.certificate ||
          (await hash(bundle.certificate)) !== item.certificateId
        )
          throw Error();
        await showEmbedded(item, tree, bundle.certificate);
      }
      summary.remove();
      const jpeg = await verifiedJpeg(canvas, secret, data, token);
      if (jpeg) pending.replaceWith(jpeg);
      else
        pending.replaceWith(
          el('p', 'JPEG recovery failed. Image download unavailable.', 'notice')
        );
    } catch {
      if (token !== version) return;
      pending.remove();
      heading.textContent = item.signerCert
        ? 'Signature recovery unavailable'
        : 'Certificate recovery unavailable';
      summary.textContent = phrase
        ? 'The protected file could not be verified.'
        : 'The saved passphrase is missing. Choose Reveal hidden content to enter it manually.';
      actions.append(
        button('Reveal hidden content', () =>
          revealFile(new File([bytes], item.name, { type: item.mime }))
        )
      );
      right.append(actions);
    }
  }
  async function certificatePage(item, kind, token) {
    const ca = kind === 'issuer';
    const box = $('resource');
    $('pageName').textContent = ca ? 'Local issuer' : 'Hidden cert';
    $('browse').hidden = true;
    $('parentLink').hidden = false;
    const fromIndex = route === 'certificates';
    $('parentLink').href = fromIndex ? '#/certificates' : '#/files/' + item.id;
    $('parentLink').textContent = fromIndex
      ? '← Certificates'
      : '← ' + item.name;
    box.hidden = false;
    try {
      const { certificate, data } = ca
        ? { certificate: item.issuer }
        : await savedCertificate(item);
      const cert = certificateInfo(certificate);
      const extra = issuedFields(certificate);
      const keyId = await hash(cert.spki);
      const pair = items.find((x) => x.type === 'secrets' && x.id === keyId);
      const verification = await checkSignature(certificate, item.issuer);
      const thumbprint = await hash(certificate);
      const fields = el('dl');
      const field = (k, v) => {
        const dd = el('dd');
        dd.append(v);
        fields.append(el('dt', k), dd);
        return dd;
      };
      const format = field(
        'Format',
        ca ? 'X.509 v3 · DER' : 'X.509 v3 · CMS (.p7b)'
      );
      const page = el('div', '', 'certificateReadout');
      if (!ca) {
        const certDownload = await fileDownload(data, 'p7b', true);
        certDownload.id = 'downloadRecovered';
        format.className = 'downloadFormat';
        format.append(certDownload);
        const actions = el('div', '', 'actions');
        const panel = el('div', '', 'fileOperation');
        panel.hidden = true;
        certificateTools(
          actions,
          panel,
          certificate,
          cert,
          pair,
          token,
          item.phraseId
        );
        page.append(actions, panel);
      }
      if (fromIndex && !ca) field('Image', link('files/' + item.id, item.name));
      field('Subject', cert.subject);
      if (!ca)
        field(
          'Issuer',
          item.issuer
            ? link(
                fromIndex
                  ? 'certificates/' + (await hash(item.issuer))
                  : 'files/' + item.id + '/issuer',
                cert.issuer
              )
            : cert.issuer
        );
      field('Public key', cert.alg);
      field('Key usage', ca ? 'Certificate signing' : extra.usage);
      field('Valid from', cert.from);
      field('Valid until', cert.to);
      field(
        'Signature',
        extra.signature +
          ' · ' +
          (ca && verification === 'Verified with local issuer'
            ? 'Self-signature valid'
            : verification)
      );
      field('SHA-256 thumbprint', thumbprint);
      if (ca) {
        const reusable = (await list('local')).find(
          (x) => x.id === 'issuer/' + thumbprint
        );
        field(
          'Signing key',
          reusable
            ? !canIssue(reusable)
              ? 'Unavailable for new certificates'
              : 'Reusable in this browser'
            : 'Not retained'
        );
        const issued = el('div', '', 'issuedLinks');
        for (const x of items.filter(
          (x) => x.image && x.certificateId && x.issuer
        )) {
          if ((await hash(x.issuer)) === thumbprint)
            issued.append(
              link(
                fromIndex
                  ? 'certificates/' + x.certificateId
                  : 'files/' + x.id + '/certificate',
                x.name + ' · ' + (x.certificateAlg || 'Hidden cert')
              )
            );
        }
        field(
          'Issued certificates',
          issued.childElementCount ? issued : 'None saved'
        );
      } else field('Private key', privateKeyStatus(pair));
      page.append(fields);
      if (token === version) box.replaceChildren(page);
    } catch {
      if (token === version)
        box.replaceChildren(
          el('p', 'Certificate unavailable in this browser.')
        );
    }
  }
  async function verifiedJpeg(canvas, secret, data, token) {
    // Keep the browser's idle canvas encoder moving on a static page.
    let frame;
    const tick = () => {
      if (token === version) frame = requestAnimationFrame(tick);
    };
    tick();
    try {
      const jpg = await encode(canvas, 'image/jpeg', 0.94);
      if (token !== version) return;
      const result = await recoverImage(jpg, secret);
      if (
        result.type !== 4 ||
        result.data.length !== data.length ||
        !data.every((v, i) => result.data[i] === v)
      )
        return;
      const bytes = new Uint8Array(await jpg.arrayBuffer());
      const save = await fileDownload(bytes, 'jpg', true);
      save.id = 'downloadJpeg';
      if (token === version) return save;
    } catch {
      // Never offer an unverified JPEG.
    } finally {
      cancelAnimationFrame(frame);
    }
  }
  async function details(item, token) {
    const { id, name, type, size, created, format } = item;
    const dl = el('dl'),
      actions = el('div', '', 'actions');
    const field = (k, v) => {
      const dd = el('dd');
      dd.append(v);
      dl.append(el('dt', k), dd);
    };
    field('Format', format);
    if (size) field('Size', size.toLocaleString() + ' bytes');
    const age = el('dd');
    age.append(relativeAge(created));
    dl.append(el('dt', type === 'secrets' ? 'Created' : 'Saved'), age);
    if (item.certificateFile) field('SHA-256 thumbprint', id);
    else if (type === 'secrets' && item.publicKey) field('SPKI SHA-256', id);
    const box = $('resource');
    const related = artifactSection(item);
    if (related) {
      const fileView = route === 'files';
      field(
        fileView ? artifactSections[related].noun : 'File',
        link(
          (fileView ? related : 'files') + '/' + id,
          fileView
            ? 'View ' + artifactSections[related].noun.toLowerCase()
            : name
        )
      );
    }
    box.append(dl, actions);
    if (item.ciphertext || item.signatureFile) {
      if (certificates.has(item.recipientCertificateId))
        field(
          'Recipient certificate',
          link(
            'certificates/' + item.recipientCertificateId,
            'View certificate'
          )
        );
      try {
        const bytes = await openFile(item);
        const save = await fileDownload(bytes, item.pem ? 'pem' : 'cms', true);
        if (token === version) actions.append(save);
      } catch {
        if (token === version)
          actions.replaceWith(
            el('p', 'The saved file is unavailable.', 'notice')
          );
      }
      return;
    }
    if (type === 'files' && !item.image && !item.certificateFile) {
      if (item.binary) {
        const bytes = await openFile(item);
        if (token !== version) return;
        const { der } = parse(bytes);
        if (imageLabel(der))
          actions.append(button('Hide in image', () => hideFile(der, name)));
      }
    }
    if (
      (type === 'files' && !item.image && !item.certificateFile) ||
      type === 'secrets'
    ) {
      if (!actions.childElementCount) actions.remove();
      return;
    }
    const bytes = await resourceBytes(id);
    if (token !== version) return;
    if (item.image) {
      const img = el('img');
      img.alt = name;
      preview = URL.createObjectURL(new Blob([bytes], { type: item.mime }));
      img.src = preview;
      if (item.certificateId || item.signerCert)
        return carrierDetails(item, bytes, img, dl, actions, token);
      box.prepend(img);
      actions.append(
        button('Reveal hidden content', () =>
          revealFile(new File([bytes], name, { type: item.mime }))
        )
      );
    } else {
      const { der, cert } = parse(bytes);
      if (cert) {
        field('Subject', cert.subject);
        field('Issuer', cert.issuer);
        field('Serial number', cert.serial);
        field('Valid from', cert.from);
        field('Valid until', cert.to);
        field(
          'Trust',
          item.issuer
            ? 'Local issuer · no external trust established'
            : 'Not verified'
        );
        const keyId = await hash(cert.spki);
        if (token !== version) return;
        const match = items.find((x) => x.type === 'secrets' && x.id === keyId);
        field('Private key', privateKeyStatus(match));
        if (match?.privateKey && [DSA, KEM].includes(cert.alg)) {
          const controls = el('div', '', 'actions'),
            panel = el('div', '', 'fileOperation');
          panel.hidden = true;
          certificateTools(
            controls,
            panel,
            parse(bytes).certificate,
            cert,
            match,
            token
          );
          box.prepend(controls, panel);
        }
        if (!match && ['ML-DSA-65', 'ML-KEM-768'].includes(cert.alg))
          actions.append(
            button('Extract public key', async () => {
              await importKey(cert.spki);
              location.hash = '/secrets/' + keyId;
            })
          );
      }
      if (imageLabel(der))
        actions.append(
          button(cert ? 'Hide certificate in image' : 'Hide in image', () =>
            hideFile(der, name, cert ? id : undefined)
          )
        );
    }
    const extension = item.image
      ? item.mime.split('/')[1].replace('jpeg', 'jpg')
      : name.match(/\.([a-z0-9]{1,8})$/i)?.[1] || 'der';
    if (extension !== 'png')
      actions.prepend(await fileDownload(bytes, extension));
  }
  function fileHeader(item) {
    $('browse').hidden = true;
    const del = $('deleteFile');
    del.hidden = false;
    del.onclick = async () => {
      const stored = item.image || item.certificateFile || item.separatePayload;
      if (
        !confirm(
          'Delete ' +
            item.name +
            (stored ? '' : ' and any unsaved edits') +
            ' from this browser?'
        )
      )
        return;
      del.disabled = true;
      try {
        if (stored) await saveResource(item, null);
        else {
          await deleteFile(item);
          await selectMessage(null, true);
        }
        location.hash = route === 'certificates' ? '/certificates' : '/files';
      } catch (error) {
        status(error.message, true);
      } finally {
        del.disabled = false;
      }
    };
  }
  async function render() {
    const token = ++version;
    prepareCertificate(null);
    $('deleteFile').hidden = true;
    $('secretDetailActions').hidden = true;
    $('keyExports').prepend($('exportKey'));
    $('keyExports').append($('deleteKey'));
    $('secretValue').textContent = '';
    $('secretValue').hidden = true;
    $('revealSecret').textContent = 'Reveal';
    const legacy = location.hash
      .replace(/^#\/keys(?=\/|$)/, '#/secrets')
      .replace(/^#\/images(?=\/|$)/, '#/files');
    if (legacy !== location.hash)
      history.replaceState(history.state, '', legacy);
    if (location.hash === '#/all')
      history.replaceState(history.state, '', '#/overview');
    if (/^#\/messages(?:\/|$)/.test(location.hash))
      history.replaceState(
        history.state,
        '',
        location.hash.replace('#/messages', '#/files')
      );
    const path = location.hash.slice(1);
    const [type, id, extra, ...rest] = path.replace(/^\//, '').split('/');
    route =
      new Map([
        ['workspace', 'stego'],
        ['survival', 'stego'],
        ['auraspeak', 'text-stego'],
        ['desk', 'workbench']
      ]).get(type) ||
      type ||
      'overview';
    const stego = route === 'stego';
    const prose = route === 'text-stego';
    const showingReveal = (stego || prose) && id === 'reveal';
    if (preview) URL.revokeObjectURL(preview);
    $('resource').replaceChildren();
    $('filter').value = '';
    const tool = route === 'workbench' || prose;
    const importing = route === 'secrets' && id === 'import';
    const create =
      importing || (id === 'new' && ['secrets', 'files'].includes(route));
    const library =
      !id && !tool && route !== 'stego' && Object.hasOwn(labels, route);
    $('vaultStart').hidden = $('shortcuts').hidden = $('recent').hidden = true;
    $('filterLabel').hidden = route === 'overview';
    $('library').hidden = !library;
    $('records').replaceChildren();
    $('workspace').hidden = !stego;
    if (stego) setStegoMode(!showingReveal);
    $('tools').hidden = $('resource').hidden = $('parentLink').hidden = true;
    $('pageName').textContent = stego
      ? 'Image Stego'
      : prose
      ? showingReveal
        ? 'Reveal text'
        : 'Hide text'
      : route === 'workbench'
      ? 'Workbench'
      : Object.hasOwn(labels, route)
      ? labels[route]
      : 'Resource unavailable';
    $('secretActions').hidden = !library || route !== 'secrets';
    $('browse').hidden = stego || prose || ['overview', 'secrets'].includes(route);
    $('createFile').hidden = !library || route !== 'files';
    const imports = $('imports');
    if (imports.classList.contains('standalone') !== importing)
      imports.open = importing;
    imports.classList.toggle('standalone', importing);
    imports.hidden = route === 'secrets' && !importing;
    $('desk').querySelector('.algorithms').hidden = importing;
    if (path !== 'survival') window.scrollTo(0, 0);
    await refresh();
    if (token !== version) return;
    const entry =
      route === 'certificates' && !extra ? certificates.get(id) : null;
    const item =
      entry?.source ||
      items.find(
        (x) => x.id === id && (x.type === route || artifactSection(x) === route)
      );
    const nestedCert =
      item?.image &&
      item.certificateId &&
      !rest.length &&
      ['certificate', 'issuer'].includes(extra);
    const activeSection =
      nestedCert || item?.certificateFile
        ? 'certificates'
        : stego
        ? showingReveal
          ? 'stego/reveal'
          : 'stego/hide'
        : prose
        ? showingReveal
          ? 'text-stego/reveal'
          : 'text-stego/hide'
        : route;
    for (const a of $('routes').querySelectorAll('a')) {
      if (a.dataset.type === activeSection)
        a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    if (library) {
      if (route === 'overview') {
        const ready = items.some(
          (x) => x.type === 'secrets' && (x.alg === 'Passphrase' || x.publicKey)
        );
        $('vaultStart').hidden = ready;
        $('shortcuts').hidden = !ready;
        $('recent').hidden = !items.length;
        if (ready && !imageAction.querySelector('canvas')) {
          const artwork = city();
          artwork.setAttribute('aria-hidden', 'true');
          imageAction.prepend(artwork);
        }
        if (!items.length) return;
      }
      if (route === 'certificates') {
        await Promise.all([...certificates.values()].map(describeCertificate));
        if (token !== version) return;
      }
      rows();
      return;
    }
    if (route === 'stego') return;
    if (entry && entry.kind !== 'import')
      return certificatePage(entry.source, entry.kind, token);
    if (nestedCert) return certificatePage(item, extra, token);
    if (!tool && !create && (!item || extra)) {
      $('pageName').textContent = 'Resource unavailable';
      $('resource').hidden = false;
      $('resource').append(
        el('p', 'This item is missing from this browser.'),
        link('overview', 'Back to overview')
      );
      return;
    }
    if (item || create) {
      $('parentLink').hidden = false;
      $('parentLink').href = '#/' + route;
      $('parentLink').textContent = '← ' + labels[route];
      $('pageName').textContent =
        item?.name ||
        (importing
          ? 'Import a certificate or key'
          : route === 'secrets'
          ? 'Generate secret'
          : 'New text file');
    }
    if (item) {
      $('resource').hidden = false;
      if (route === 'files' || entry) fileHeader(item);
      await details(item, token);
      if (token !== version) return;
    }
    if (
      item?.image ||
      item?.certificateFile ||
      item?.ciphertext ||
      item?.signatureFile
    )
      return;
    if (tool || route === 'secrets' || route === 'files') {
      if (route === 'secrets' && item) {
        await selectKey(id);
        if (token !== version) return;
        $('secretDetailActions').hidden = false;
        if (item.privateKey) {
          const issuers = (await list('local')).filter((x) =>
            x.id.startsWith('issuer/')
          );
          if (token !== version) return;
          prepareCertificate(
            item,
            items.filter((x) => x.alg === 'Passphrase'),
            issuers
          );
        }
        $('secretDetailActions').prepend($('deleteKey'));
        if (item.publicKey) {
          const format = $('resource').querySelector('dd');
          format.className = 'keyFormat';
          format.append($('exportKey'));
          return;
        }
      }
      if (route === 'files' && !(await selectMessage(item))) {
        location.replace('#/workbench');
        return;
      }
      if (token !== version) return;
      if (tool) await refreshFiles();
      if (token !== version) return;
      $('tools').hidden = false;
      $('desk').classList.toggle('single', !tool);
      $('desk').classList.toggle(
        'binaryDetail',
        route === 'files' && !!item?.binary
      );
      $('desk').classList.toggle('prose', prose);
      $('desk').classList.toggle('proseReveal', prose && showingReveal);
      $('desk').firstElementChild.hidden = route === 'files' || prose;
      $('desk').children[1].hidden =
        route === 'secrets' || (prose && showingReveal);
      $('prosePanel').hidden = !prose;
      $('support').hidden =
        prose || route === 'files' || (route === 'secrets' && !create);

      $('keyInfo').hidden = !selectedId() || (route === 'secrets' && create);
      $('keys').hidden = route === 'secrets';
      $('desk').classList.toggle('viewKey', route === 'secrets' && !create);
      if (prose) {
        $('prosePanel').append($('auraspeak'));
        $('auraspeak').open = true;
        $('encodePoem').hidden = showingReveal;
        $('decodePoem').hidden = !showingReveal;
        $('copyPoem').hidden = $('sharePoem').hidden = showingReveal;
        $('auraGenerate').hidden = showingReveal;
        $('poem').readOnly = !showingReveal;
        $('poem').placeholder = showingReveal
          ? 'Paste the complete carrier here.'
          : 'Your carrier will appear here.';
        $('auraIntro').textContent = showingReveal
          ? 'Paste an Auraspeak carrier and enter the matching secret to open it.'
          : 'Write a message and encode it as an Auraspeak carrier.';
      } else if ($('prosePanel').contains($('auraspeak'))) {
        $('localModel').after($('auraspeak'));
        $('auraspeak').open = false;
        for (const id of [
          'encodePoem',
          'decodePoem',
          'copyPoem',
          'sharePoem',
          'auraGenerate'
        ])
          $(id).hidden = false;
        $('poem').readOnly = false;
        $('poem').placeholder =
          'Paste a carrier here, or encode the message above.';
        $('auraIntro').textContent =
          'Turn the message into encoded prose or open a carrier.';
      }
    }
  }
  async function accept(file) {
    if (!file.size || file.size > 20000000)
      throw Error('Choose a nonempty file up to 20 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const name = file.name,
      created = Date.now(),
      size = file.size;
    const mime = has(bytes, 137, 80, 78, 71)
      ? 'image/png'
      : has(bytes, 255, 216, 255)
      ? 'image/jpeg'
      : has(bytes, 82, 73, 70, 70) && has(bytes.subarray(8), 87, 69, 66, 80)
      ? 'image/webp'
      : null;
    const id = crypto.randomUUID();
    if (mime) {
      const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
      const { width, height } = bitmap;
      bitmap.close();
      if (width * height > 40000000)
        throw Error('Image exceeds 40 megapixels.');
      await saveResource(
        {
          id,
          type: 'images',
          created,
          name,
          size,
          mime,
          format: mime.slice(6).toUpperCase() + ' · ' + width + ' × ' + height
        },
        bytes
      );
      return 'files/' + id;
    }
    if (size > 67584)
      throw Error(
        'Use PNG, JPEG or WebP for images. Other files are limited to 64 KiB, with room for CMS overhead.'
      );
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        bytes
      );
    } catch {}
    const value = text?.trim() || '';
    if (/-----BEGIN [^-]*PRIVATE KEY-----/.test(value))
      throw Error('Private key import is disabled.');
    const { der, cert, cms } = parse(bytes);
    const ciphertext = cms?.label === 'CMS · ML-KEM-768 + AES-256-GCM';
    const signatureFile = cms?.label === 'CMS · ML-DSA-65 signature';
    if (size > 65536 && !ciphertext && !signatureFile)
      throw Error('Choose a file up to 64 KiB.');
    if (ciphertext || signatureFile) {
      await saveResource(
        {
          id,
          type: 'files',
          ciphertext,
          signatureFile,
          pem: der !== bytes,
          name,
          size,
          created,
          format: cms.label
        },
        bytes
      );
      return 'files/' + id;
    }
    if (cert) return 'files/' + (await archiveCert(bytes, name));
    const label = imageLabel(der);
    if (
      value.startsWith('m1.') ||
      /^[a-f0-9]{64}$/i.test(value) ||
      value.startsWith('-----BEGIN PUBLIC KEY') ||
      label?.includes('public key')
    ) {
      const key = await importKey(bytes);
      return 'secrets/' + key;
    }
    if (value.startsWith('-----BEGIN '))
      throw Error('Unsupported or invalid PEM file.');
    const binary =
      !!cms || text === undefined || /[\x00-\x08\x0b\x0e-\x1f]/.test(text);
    await storeFile(
      {
        id,
        name,
        size,
        created,
        binary,
        format: binary ? label || 'Binary' : 'Text'
      },
      bytes
    );
    return 'files/' + id;
  }
  async function intake(files) {
    if (!files.length) return;
    if (files.length > 100) throw Error('Choose up to 100 files at a time.');
    const saved = [],
      errors = [];
    for (const file of files) {
      try {
        saved.push(await accept(file));
      } catch (e) {
        errors.push(file.name + ' — ' + e.message);
      }
    }
    const dest = files.length === 1 ? saved[0] : 'overview';
    if (saved.length) {
      if (location.hash === '#/' + dest) await render();
      else location.hash = '/' + dest;
    }
    status(
      [
        saved.length ? saved.length + ' imported into this browser.' : '',
        ...errors
      ].join(' '),
      !!errors.length
    );
  }
  $('browse').onclick = () => $('intake').click();
  $('intake').onchange = (e) => {
    const files = Array.from(e.target.files);
    e.target.value = '';
    intake(files).catch((e) => status(e.message, true));
  };
  document.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    $('dropHint').hidden = !!e.target.closest('#drop, #certDrop');
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) $('dropHint').hidden = true;
  });
  document.addEventListener('drop', (e) => {
    $('dropHint').hidden = true;
    e.preventDefault();
    if (!e.target.closest('#drop, #certDrop'))
      intake(Array.from(e.dataTransfer.files)).catch((e) =>
        status(e.message, true)
      );
  });
  window.addEventListener('hashchange', () =>
    render().catch((e) => status(e.message, true))
  );
  const refreshAges = () =>
    document.querySelectorAll('time[data-created]').forEach(updateAge);
  setInterval(refreshAges, 15000);
  document.addEventListener('visibilitychange', refreshAges);
  await render();
  return { refresh, render };
}
