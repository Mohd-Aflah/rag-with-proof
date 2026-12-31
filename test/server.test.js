// Runs the real server and SDK against a stand-in for the model service, so no key is needed.
import assert from 'node:assert/strict';
import http from 'node:http';
import test, { after, before } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { createServer } from '../server/server.js';
import { checkedParts } from '../server/writer.js';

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
  const trouble = {
    busy: [429, 'rate_limit_error', 'Slow down.'],
    credit: [400, 'invalid_request_error', 'Your credit balance is too low to access the API.'],
    down: [500, 'api_error', 'Something broke.'],
  }[mode];
  if (trouble)
    return res
      .writeHead(trouble[0], { 'content-type': 'application/json' })
      .end(JSON.stringify({ type: 'error', error: { type: trouble[1], message: trouble[2] } }));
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
    delta: { stop_reason: { refuse: 'refusal', cut: 'max_tokens' }[mode] ?? 'end_turn' },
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

const said = async (body, headers) => {
  const reply = await post(body, headers);
  return [reply.status, (await reply.json()).error];
};

test('a cut-off answer and trouble at the model service are explained, each in its own words', async () => {
  const ask = () => said({ question: 'Hotel limit?', passages });
  mode = 'cut';
  assert.deepEqual(await ask(), [400, 'The answer was cut off. Ask something narrower.']);
  mode = 'busy';
  assert.deepEqual(await ask(), [502, 'Too many requests right now. Wait a minute and try again.']);
  mode = 'credit';
  assert.deepEqual(await ask(), [502, 'The API account has no credit left.']);
  mode = 'down';
  assert.deepEqual(await ask(), [502, 'The model service had a problem. Try again shortly.']);
  mode = 'good';
});

test('Claude gets the question and each passage as its own document, named by its page', async () => {
  mode = 'good';
  const two = [...passages, { page: 5, text: 'Trains are booked in second class.' }];
  assert.equal((await post({ question: '  Hotel limit?  ', passages: two, more: 'not passed on' })).status, 200);
  const sent = seen.messages[0].content;
  assert.deepEqual(
    sent.map((part) => [part.type, part.title ?? null, part.source?.data ?? part.text]),
    [
      ['document', 'Page 2', two[0].text],
      ['document', 'Page 5', two[1].text],
      ['text', null, 'Hotel limit?'],
    ],
  );
  assert.equal(seen.messages.length, 1);
});

test('requests over the limits are refused before the model is asked', async () => {
  const first = 'Ask a question about an open document first.';
  const one = passages[0];
  mode = 'good';
  seen = null;
  for (const body of [
    { question: 'x'.repeat(301), passages },
    { question: '   ', passages },
    { question: 7, passages },
    { question: 'x', passages: [] },
    { question: 'x', passages: Array(11).fill(one) },
    { question: 'x', passages: [{ page: 1, text: 'y'.repeat(20_000) }] },
    { question: 'x', passages: [{ page: 1, text: '  ' }] },
    { question: 'x', passages: [{ page: 1.5, text: 'y' }] },
    { question: 'x', passages: [{ page: '1', text: 'y' }] },
    { question: 'x', passages: [null] },
    { question: 'x', passages: 'y' },
    { question: 'x' },
    [],
  ])
    assert.deepEqual(await said(body), [400, first], JSON.stringify(body).slice(0, 60));
  assert.deepEqual(await said({ question: 'x', passages: [{ page: 1, text: 'y'.repeat(200_001) }] }), [
    400,
    'That request is too large.',
  ]);
  const broken = await fetch(base + '/api/write', { method: 'POST', body: '{"question":' });
  assert.deepEqual([broken.status, (await broken.json()).error], [400, 'That request could not be read.']);
  assert.equal(seen, null);
  // The limits themselves are allowed: 300 characters, ten passages, and a passage just under 20,000 characters.
  const most = { question: 'x'.repeat(300), passages: [{ page: 1, text: 'y'.repeat(19_999) }, ...Array(9).fill(one)] };
  assert.equal((await post(most)).status, 200);
});

test('only this computer and the page itself may ask for an answer', async () => {
  const ask = (headers) =>
    new Promise((done) =>
      http
        .request(base + '/api/write', { method: 'POST', headers }, async (reply) => {
          let text = '';
          for await (const chunk of reply) text += chunk;
          done([reply.statusCode, JSON.parse(text).error]);
        })
        .end(JSON.stringify({ question: 'Hotel limit?', passages })),
    );
  const port = new URL(base).port;
  mode = 'good';
  seen = null;
  assert.deepEqual(await ask({ host: 'rag.example' }), [403, 'Open this app through localhost.']);
  assert.deepEqual(await ask({ host: `localhost.rag.example:${port}` }), [403, 'Open this app through localhost.']);
  assert.deepEqual(await ask({ origin: 'https://rag.example' }), [403, 'That request came from another site.']);
  // Another program on this computer, on its own port, is another site too.
  assert.deepEqual(await ask({ origin: 'http://127.0.0.1:1' }), [403, 'That request came from another site.']);
  // A page without an address of its own, such as a file opened from disk, sends "null". It gets no answer either.
  assert.notEqual((await ask({ origin: 'null' }))[0], 200);
  assert.equal(seen, null);
  assert.deepEqual(await ask({ origin: base }), [200, undefined]);
  assert.deepEqual(await ask({ host: `localhost:${port}`, origin: `http://localhost:${port}` }), [200, undefined]);
});

test('a citation is kept only when it names a passage that exists and gives words from it', () => {
  const two = [...passages, { page: 5, text: 'Trains are booked in second class.' }];
  const content = [
    {
      type: 'text',
      text: 'Hotels have a limit. ',
      citations: [
        { document_index: 0, cited_text: ' up to ₹7,500 a night ' },
        { document_index: 1, cited_text: 'up to ₹7,500 a night' },
        { document_index: 5, cited_text: 'Hotels' },
        { document_index: 0, cited_text: '  ' },
        { document_index: 0 },
        { cited_text: 'Hotels' },
      ],
    },
    { type: 'thinking', thinking: 'Hotels are paid up to ₹9,000.' },
    { type: 'text', text: 'Trains are second class.', citations: [{ document_index: 1, cited_text: 'second class' }] },
    { type: 'text', text: 'Book early.' },
  ];
  assert.deepEqual(checkedParts(content, two), [
    { text: 'Hotels have a limit. ', cites: [{ page: 2, quote: 'up to ₹7,500 a night', passage: two[0].text }] },
    { text: 'Trains are second class.', cites: [{ page: 5, quote: 'second class', passage: two[1].text }] },
    { text: 'Book early.', cites: [] },
  ]);
});
