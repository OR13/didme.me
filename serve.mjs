import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = await realpath(fileURLToPath(new URL('./public', import.meta.url)));
const config = JSON.parse(await readFile(new URL('./vercel.json', import.meta.url)));
const paths = new Map(config.rewrites.map(({ source, destination }) => [source, destination]));
const redirects = new Map(config.redirects.map(({ source, destination }) => [source, destination]));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.p7b': 'application/pkcs7-mime'
};
const port = Number(process.env.PORT || 3000);
createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const url = new URL(request.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname).replace(/\/$/, '') || '/';
    if (redirects.has(pathname)) {
      response.writeHead(308, { Location: redirects.get(pathname) }).end();
      return;
    }
    const file = await realpath(resolve(root, '.' + (paths.get(pathname) || pathname)));
    if (!file.startsWith(root + sep)) throw Error('Not found');
    const data = await readFile(file);
    response.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Content-Length': data.length
    }).end(request.method === 'HEAD' ? undefined : data);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
