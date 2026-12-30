// Runs the real server and SDK against a stand-in for the model service, so no key is needed.
import assert from 'node:assert/strict';
import http from 'node:http';
import test, { after, before } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { createServer } from '../server/server.js';

const passages = [{ page: 2, text: 'Hotels are paid up to ₹7,500 a night in Mumbai.' }];
const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));
let mode = 'good';
let seen;
let base;

const fake = http.createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  seen = JSON.parse(body);
  if (mode === 'badkey')
    return res
      .writeHead(401, { 'content-type': 'application/json' })
      .end('{"type":"error","error":{"type":"authentication_error","message":"no"}}');
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const event = (data) => res.write(`event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`);
  const cite = (cited_text, document_index) => ({
    type: 'char_location',
    cited_text,
    document_index,
    document_title: null,
    start_char_index: 0,
    end_char_index: 9,
  });
  event({
    type: 'message_start',
    message: {
      id: 'm',
      type: 'message',
      role: 'assistant',
      model: 'x',
      content: [],
      stop_reason: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    },
  });
  event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '', citations: [] } });
  for (const citation of [cite('up to ₹7,500 a night', 0), cite('up to ₹9,000 a night', 0), cite('Hotels', 7)])
    event({ type: 'content_block_delta', index: 0, delta: { type: 'citations_delta', citation } });
  event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Up to ₹7,500.' } });
  event({ type: 'content_block_stop', index: 0 });
  event({
    type: 'message_delta',
    delta: { stop_reason: mode === 'refuse' ? 'refusal' : 'end_turn' },
    usage: { output_tokens: 5 },
  });
  event({ type: 'message_stop' });
  res.end();
});
let app;

before(async () => {
  const baseURL = `http://127.0.0.1:${await listen(fake)}`;
  app = createServer(new Anthropic({ apiKey: 'test', baseURL, maxRetries: 0 }));
  base = `http://127.0.0.1:${await listen(app)}`;
});
after(() => {
  app.close();
  fake.close();
});
const post = (body, headers = {}) =>
  fetch(base + '/api/write', { method: 'POST', body: JSON.stringify(body), headers });

test('only citations whose words are in the passage are kept', async () => {
  mode = 'good';
  const { parts } = await (await post({ question: 'Hotel limit?', passages })).json();
  assert.deepEqual(parts, [
    { text: 'Up to ₹7,500.', cites: [{ page: 2, quote: 'up to ₹7,500 a night', passage: passages[0].text }] },
  ]);
  assert.equal(seen.messages[0].content[0].citations.enabled, true);
});

test('failures become clear messages', async () => {
  mode = 'refuse';
  assert.match((await (await post({ question: 'x', passages })).json()).error, /declined/);
  mode = 'badkey';
  assert.match((await (await post({ question: 'x', passages })).json()).error, /key was not accepted/);
});

test('bad requests and other websites are turned away', async () => {
  assert.equal((await post({ question: '', passages })).status, 400);
  assert.equal((await post({ question: 'x', passages: [{ page: 1 }] })).status, 400);
  assert.equal((await post({ question: 'x', passages }, { origin: 'https://example.com' })).status, 403);
});

test('the documentation and its font are served', async () => {
  assert.match(await (await fetch(base + '/documentation/limits/')).text(), /<h1>Privacy and limits<\/h1>/);
  const font = await fetch(base + '/kit/literata-latin-wght-normal.woff2');
  assert.equal(font.headers.get('content-type'), 'font/woff2');
  assert.equal(new TextDecoder().decode((await font.arrayBuffer()).slice(0, 4)), 'wOF2');
});

test('only the page and its files are served', async () => {
  assert.match(await (await fetch(base)).text(), /data-writer="on"/);
  for (const path of ['/package.json', '/server/writer.js', '/src/..%2fpackage.json', '/.git/config'])
    assert.equal((await fetch(base + path)).status, 404, path);
});
