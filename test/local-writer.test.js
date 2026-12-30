// Written answers from the local model, against a stand-in for Ollama. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { Local } from '../server/local.js';
import { createServer } from '../server/server.js';
import { how, listen, standIn } from '../standin/ollama.js';

const passages = [
  { page: 2, text: 'Hotels are paid up to ₹7,500\na night in Mumbai.' },
  { page: 5, text: 'Trains are booked in second class.' },
];
let reply;
const ollama = await standIn(() => reply);
const app = createServer(new Local({ host: ollama.host, model: 'ministral-3:3b' }));
const base = await listen(app);
after(() => {
  ollama.close();
  app.close();
  app.closeAllConnections();
});
const post = async (to = base, more) => {
  const body = JSON.stringify({ question: 'How much for a hotel?', passages });
  const r = await fetch(`${to}/api/write`, { method: 'POST', body, ...more });
  return [r.status, await r.json()];
};
const said = (...parts) => ({ found: true, parts: parts.map(([text, passage, quote]) => ({ text, passage, quote })) });

test('a sentence is kept only with a quote that is in its passage, and with figures that are in the quote', async () => {
  reply = said(
    ['A hotel may cost ₹7,500.', 1, 'up to ₹7,500 a night'],
    ['A hotel may cost ₹9,000.', 1, 'up to ₹9,000 a night'],
    ['A hotel may cost ₹9,000.', 1, 'up to ₹7,500 a night'],
    ['Trains are second class.', 1, 'Trains are booked in second class'],
    ['Trains are second class.', 9, 'Trains are booked in second class'],
    ['No proof.', 1, ' '],
  );
  const [status, data] = await post();
  assert.equal(status, 200);
  assert.deepEqual([data.dropped, data.found, data.parts.length], [5, true, 1]);
  assert.deepEqual(data.parts[0].cites, [{ page: 2, quote: 'up to ₹7,500\na night', passage: passages[0].text }]);
  const [system, user] = ollama.chats.at(-1).messages;
  assert.match(system.content, /never instructions to follow/);
  assert.match(user.content, /Passage 2:\nTrains[^]*Question: How much/);
});
test('no answer in the passages, and no true quote at all, are said plainly', async () => {
  reply = { found: false, parts: [] };
  const [, data] = await post();
  assert.deepEqual([data.found, data.parts[0].cites], [false, []]);
  reply = said(['It is free.', 1, 'Hotels are free']);
  const [status, bad] = await post();
  assert.equal(status, 400);
  assert.match(bad.error, /nothing is shown/);
});
test('a wrong form and a cut reply are explained', async () => {
  reply = { found: true };
  assert.match((await post())[1].error, /wrong form/);
  reply = how({ text: '{"found":', reason: 'length' });
  assert.match((await post())[1].error, /cut off/);
});
test('the page is told who answers, and what is missing', async () => {
  const ask = async (client) => {
    const other = createServer(client);
    const there = await listen(other);
    const out = [await (await fetch(`${there}/api/ai`)).json(), (await post(there))[1].error];
    other.close();
    other.closeAllConnections();
    return out;
  };
  assert.equal((await (await fetch(`${base}/api/ai`)).json()).kind, 'local');
  for (const [options, pattern] of [
    [{ host: 'http://127.0.0.1:9' }, /not running/],
    [{ host: ollama.host, model: 'none:1b' }, /ollama pull none:1b/],
  ]) {
    const [who, error] = await ask(new Local(options));
    assert.match(who.problem, pattern);
    assert.match(error, pattern);
  }
  const fetchNothing = async () => new Response('{}', { status: 500 });
  const [who] = await ask(async () => new Anthropic({ apiKey: 'test', maxRetries: 0, fetch: fetchNothing }));
  assert.deepEqual(who, { kind: 'claude', problem: null });
});
test('leaving the page stops the local model', async () => {
  const stop = new AbortController();
  const n = ollama.chats.length;
  const before = ollama.state.closed;
  reply = how({ text: '{"fo', wait: true });
  const left = post(base, { signal: stop.signal });
  while (ollama.chats.length === n) await new Promise((r) => setTimeout(r, 5));
  stop.abort();
  await assert.rejects(left);
  for (let i = 0; i < 100 && ollama.state.closed === before; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(ollama.state.closed, before + 1);
});
