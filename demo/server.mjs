import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTaxPlugin } from '../dist/index.js';
import { createLocalRateProvider } from '../dist/providers/index.js';
import { createTaxRouteHandler } from '../dist/next/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3456;

const zipRates = {
  '90210': 0.095,
  '10001': 0.08875,
};

const defaultPlugin = createTaxPlugin({
  provider: createLocalRateProvider({ zipRates }),
  cache: { ttlMs: 60_000, maxEntries: 100 },
});

const nexusPlugin = createTaxPlugin({
  provider: createLocalRateProvider({ zipRates }),
  nexusStates: ['CA', 'NY', 'TX'],
  cache: { ttlMs: 60_000, maxEntries: 100 },
});

const defaultHandler = createTaxRouteHandler(defaultPlugin);
const nexusHandler = createTaxRouteHandler(nexusPlugin);

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/') {
    try {
      const html = await readFile(join(__dirname, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Failed to load demo/index.html');
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/tax/calculate') {
    try {
      const body = await readBody(req);
      const webReq = new Request(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': req.headers['content-type'] || 'application/json' },
        body,
      });

      const nexusOnly = url.searchParams.get('nexusOnly') === 'true';
      const handler = nexusOnly ? nexusHandler : defaultHandler;
      const webRes = await handler(webReq);

      const resHeaders = {};
      webRes.headers.forEach((value, key) => {
        resHeaders[key] = value;
      });
      const resBody = await webRes.text();

      res.writeHead(webRes.status, resHeaders);
      res.end(resBody);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'INTERNAL_ERROR', message: String(err) }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(PORT, () => {
  console.log(`Demo storefront running at http://localhost:${PORT}`);
});
