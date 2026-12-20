import { env, pipeline } from '@huggingface/transformers';
import wasmModule from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs';
import { modelPath } from './model-config.ts';

// Pinned to the OR13 SmolLM2 Q8 build. Only static assets are requested.
// Resolve every asset before inference, including the WASM binary.
const base = 'https://or13.io/auraspeak/';
const wasm = 'ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm';
const assets = [
  [
    'config.json',
    936,
    '032600642205a8a9a5632f05bcc9460591852db72cdd484f5bd5d050aa687894'
  ],
  [
    'generation_config.json',
    132,
    '3a6555a034b32bf2fc6d35cc16207dc95c8af520b2d45febe48a1ad6cb46ff63'
  ],
  [
    'tokenizer_config.json',
    3794,
    '7b85619980209ca801effcd87e5df7084a21abc3d8b8d27003a6b4ffcce170ef'
  ],
  [
    'tokenizer.json',
    2053526,
    '139d2f4b4919b90953bdd3c0c40c94c9b23074799a766508dc3bf5eb8ab73351'
  ],
  [
    wasm,
    26861777,
    '49871f5a4409519797e127440868a6d1923339d9185907f301a5b2a1d90af082'
  ],
  [
    'onnx/model_quantized.onnx',
    137479710,
    'd5754584650dbbadc2b9d340e2881c51fb0f38c485b0387c04cbf5935a2d4041'
  ]
];
const total = assets.reduce((n, [, size]) => n + size, 0);
const report = (type, text, loaded) =>
  postMessage({ type, text, loaded, total });
const request = (req) =>
  new Promise((ok, fail) => {
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
async function cache() {
  const req = indexedDB.open('didme.auraspeak.assets', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('files');
  return request(req);
}
function write(db, key, value) {
  return new Promise((ok, fail) => {
    const tx = db.transaction('files', 'readwrite');
    tx.oncomplete = ok;
    tx.onabort = () => fail(tx.error);
    const store = tx.objectStore('files');
    if (value) store.put(value, key);
    else store.clear();
  });
}
async function valid(blob, size, hash) {
  if (blob?.size !== size) return false;
  const bytes = new Uint8Array(
    await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  );
  return (
    Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') === hash
  );
}
async function download(name, size, hash, loaded) {
  const url =
    base + (name === wasm ? 'assets/' : 'models/' + modelPath + '/') + name;
  const res = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.timeout(300000)
  });
  if (!res.ok)
    throw Error(name + ' download failed (HTTP ' + res.status + ').');
  const reader = res.body.getReader(),
    chunks = [];
  let n = 0,
    last = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > size) {
      await reader.cancel();
      throw Error('Unexpected size for ' + name);
    }
    chunks.push(value);
    if (n - last > 500000) {
      report('progress', 'Downloading ' + name, loaded + n);
      last = n;
    }
  }
  const blob = new Blob(chunks, {
    type: name === wasm ? 'application/wasm' : 'application/octet-stream'
  });
  if (!(await valid(blob, size, hash)))
    throw Error('Integrity check failed for ' + name);
  return blob;
}
let generator;
async function load(db) {
  const files = new Map();
  let loaded = 0;
  for (const [name, size, hash] of assets) {
    report('progress', 'Checking ' + name, loaded);
    let blob = await request(
      db.transaction('files').objectStore('files').get(hash)
    );
    if (!(await valid(blob, size, hash))) {
      report('progress', 'Downloading ' + name, loaded);
      blob = await download(name, size, hash, loaded);
      await write(db, hash, blob);
    }
    files.set(name, blob);
    loaded += size;
  }
  report('progress', 'Starting SmolLM2', total);
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.useBrowserCache = false;
  env.localModelPath = '/models/';
  env.fetch = async (path) => {
    const name = String(path)
      .split(modelPath + '/')
      .at(-1);
    const blob = files.get(name);
    return blob
      ? new Response(blob, { headers: { 'Content-Length': String(blob.size) } })
      : new Response(null, { status: 404 });
  };
  const urls = {
    wasm: URL.createObjectURL(files.get(wasm)),
    mjs: URL.createObjectURL(
      new Blob([wasmModule], { type: 'text/javascript' })
    )
  };
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.wasmPaths = urls;
  try {
    generator = await pipeline('text-generation', modelPath, {
      device: 'wasm',
      dtype: 'q8'
    });
  } finally {
    files.clear();
    for (const url of Object.values(urls)) URL.revokeObjectURL(url);
  }
}
self.onmessage = async ({ data }) => {
  let db;
  try {
    db = await cache();
    if (data.type === 'check') {
      const keys = await request(
        db.transaction('files').objectStore('files').getAllKeys()
      );
      report(
        'cached',
        '',
        assets.reduce(
          (sum, [, size, hash]) => sum + (keys.includes(hash) ? size : 0),
          0
        )
      );
    } else if (data.type === 'clear') {
      await write(db);
      report('cached', '', 0);
    } else {
      if (!generator) await load(db);
      if (data.type === 'generate') {
        report('progress', 'Writing a reply on this device', total);
        const [result] = await generator(
          [
            {
              role: 'system',
              content:
                'Answer in one short sentence. If asked for the time, the browser clock says ' +
                data.clock +
                '.'
            },
            { role: 'user', content: data.message }
          ],
          { max_new_tokens: 32, do_sample: false }
        );
        const reply = result.generated_text.at(-1);
        if (reply?.role !== 'assistant' || !reply.content?.trim())
          throw Error('The model returned an empty reply.');
        report('reply', reply.content.trim());
      } else report('ready', 'Model ready on this device.');
    }
  } catch (e) {
    report('error', e.message || String(e));
  } finally {
    db?.close();
  }
};
