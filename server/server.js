// Serves the page on this computer and adds written answers. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import fs from 'node:fs/promises';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { chooser, describe } from './local.js';
import { UserError, explain, writeAnswer } from './writer.js';

const ROOT = new URL('../', import.meta.url);
const TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  woff2: 'font/woff2',
};
const ALLOWED = /^\/(index\.html|src\/[\w-]+\.(js|css)|eval\/results\.json|kit\/[\w-]+\.(css|js|svg|png|woff2)|documentation\/([\w-]+\/)?([\w-]+\.(html|svg|png)))$/;

async function readBody(req, limit = 200_000) {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new UserError('That request is too large.');
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts));
}

function check({ question, passages } = {}) {
  const good =
    typeof question === 'string' &&
    question.trim() &&
    question.length <= 300 &&
    Array.isArray(passages) &&
    passages.length > 0 &&
    passages.length <= 10 &&
    passages.every(
      (p) => Number.isInteger(p?.page) && typeof p.text === 'string' && p.text.trim() && p.text.length < 20_000,
    );
  if (!good) throw new UserError('Ask a question about an open document first.');
}

/** `client` is a Claude client, a local model, or a function that chooses one for each request. */
export function createServer(client) {
  const choose = typeof client === 'function' ? client : async () => client;
  return http.createServer(async (req, res) => {
    const send = (code, data) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    res.setHeader('x-content-type-options', 'nosniff');
    try {
      // Other websites must not be able to spend this computer's API credit.
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? ''))
        return send(403, { error: 'Open this app through localhost.' });
      const { origin, host } = req.headers;
      if (req.method === 'POST' && origin && new URL(origin).host !== host)
        return send(403, { error: 'That request came from another site.' });

      const path = new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
      if (req.method === 'POST' && path === '/api/write') {
        const body = await readBody(req);
        check(body);
        const stop = new AbortController();
        res.on('close', () => stop.abort());
        return send(200, await writeAnswer(await choose(), body.question.trim(), body.passages, stop.signal));
      }
      if (req.method === 'GET' && path === '/api/ai') return send(200, await describe(await choose()));
      if (req.method === 'GET' && ALLOWED.test(path)) {
        let file = await fs.readFile(new URL('.' + path, ROOT));
        if (path === '/index.html') file = String(file).replace('<html lang="en">', '<html lang="en" data-writer="on">');
        return res.writeHead(200, { 'content-type': TYPES[path.split('.').at(-1)] }).end(file);
      }
      send(404, { error: 'Not found.' });
    } catch (error) {
      if (res.destroyed) return;
      if (error instanceof SyntaxError) return send(400, { error: 'That request could not be read.' });
      if (!(error instanceof UserError)) console.error(error.name, error.message);
      send(error instanceof UserError ? 400 : 502, { error: explain(error) });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  createServer(chooser(new Anthropic())).listen(port, '127.0.0.1', () => console.log(`Open http://localhost:${port}`));
}
