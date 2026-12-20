import { decode, encode as base64 } from './vault-crypto.js';
import { city } from './city.js';
import { demoPhrase } from './codewords.js';
import { smallLimit } from './codec.js';
import { dimensions, raster } from './pixels.js';
import { embed, unpack } from './image-payload.js';
import { encode, trials } from './trials.js';
import { encryptToPoem, openPoem } from './auraspeak/oramath.ts';

const utf = new TextEncoder();
async function illustration({ body, ...artifact }) {
  const bytes = decode(body);
  const secret = demoPhrase();
  const art = city();
  const canvas =
    bytes.length > smallLimit
      ? raster(art, ...dimensions(art.width, art.height, true))
      : art;
  const { png, verified } = await embed(canvas, secret, 4, bytes);
  const jpg = await encode(canvas, 'image/jpeg', 0.94);
  const results = [];
  for (const [label, make] of trials(canvas, png, jpg))
    results.push([label, !!(await verified(await make()))]);
  if (!results[0][1]) throw Error('PNG recovery failed');
  const preview = results[1][1] ? jpg : png;
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(preview);
  });
  const bitmap = await createImageBitmap(preview);
  const carrier = raster(bitmap, bitmap.width, bitmap.height);
  bitmap.close();
  const opened = await unpack(carrier, secret);
  if (opened.type !== 4 || base64(opened.data) !== body)
    throw Error('Published image did not round-trip');
  return {
    ...artifact,
    size: opened.data.length,
    body: base64(opened.data),
    secret,
    results,
    src
  };
}
async function exchange(question, answer) {
  const secret = demoPhrase();
  const request = await encryptToPoem(utf.encode(question), secret, 'request');
  const received = await openPoem(request, secret, 'request');
  const binding = { replyTo: received.id };
  const reply = await encryptToPoem(utf.encode(answer), secret, binding);
  const opened = await openPoem(reply, secret, binding);
  const decoder = new TextDecoder();
  if (
    decoder.decode(received.message) !== question ||
    decoder.decode(opened.message) !== answer
  )
    throw Error('Exchange failed verification');
  return { secret, question, answer, request, reply };
}
window.generateDemos = async (files) => {
  const images = [];
  for (const file of files) images.push(await illustration(file));
  const prose = [];
  for (const pair of [
    ['What time is it?', 'It’s 11:58 PM.'],
    ['Where should we meet?', 'Under the red lanterns.'],
    ['Which train do we take?', 'The midnight express.'],
    ['What’s the call sign?', 'Lucky Cat Seven.'],
    ['Where is the key?', 'Locker 42 at Central Station.'],
    ['What’s playing tonight?', 'Pirate radio on 88.3 FM.']
  ])
    prose.push(await exchange(...pair));
  return { images, prose };
};
