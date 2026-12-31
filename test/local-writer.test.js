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
/** The quote that is shown for one sentence about one passage, or "left out". */
const keptFrom = (text) => async (sentence, quote) => {
  reply = said([sentence, 1, quote]);
  const body = JSON.stringify({ question: 'How much?', passages: [{ page: 2, text }] });
  const r = await fetch(`${base}/api/write`, { method: 'POST', body });
  return r.status === 200 ? (await r.json()).parts[0].cites[0].quote : 'left out';
};

test('a quote that is only a piece of a figure is not taken as a quote', async () => {
  const kept = keptFrom(
    'Hotels are paid up to ₹7,500 a night in Mumbai, and up to ₹4,500 elsewhere. The meal allowance is ₹1,200, and needs no receipts. Other costs above ₹500 need a receipt. Overtime is paid at 1.5 times the rate. Claims close after 30 days.',
  );
  // Each of these quotes stands in the passage letter for letter, but its figure is cut out of a larger one.
  assert.equal(await kept('A hotel may cost ₹500 a night.', '500 a night'), 'left out');
  assert.equal(await kept('A hotel may cost ₹7.', 'up to ₹7'), 'left out');
  assert.equal(await kept('Elsewhere a hotel may cost ₹4.', 'up to ₹4'), 'left out');
  assert.equal(await kept('Overtime is paid at 5 times the rate.', '5 times the rate'), 'left out');
  assert.equal(await kept('Overtime is paid at 1 times the rate.', 'Overtime is paid at 1'), 'left out');
  assert.equal(await kept('Claims close after 3 days.', 'Claims close after 3'), 'left out');
  // Whole figures are kept: without the sign before them, and before a comma or a full stop.
  assert.equal(await kept('A hotel may cost ₹7,500 a night.', '7,500 a night'), '7,500 a night');
  assert.equal(await kept('A hotel may cost ₹7,500.', 'up to ₹7,500'), 'up to ₹7,500');
  assert.equal(await kept('Elsewhere it is ₹4,500.', '₹4,500 elsewhere.'), '₹4,500 elsewhere.');
  assert.equal(await kept('Meals are ₹1,200.', 'allowance is ₹1,200'), 'allowance is ₹1,200');
  assert.equal(await kept('Overtime is paid at 1.5 times.', 'paid at 1.5'), 'paid at 1.5');
  assert.equal(await kept('Claims close after 30 days.', 'Claims close after 30'), 'Claims close after 30');
  // 500 is also inside 7,500 and 4,500, but it stands on its own further on.
  assert.equal(await kept('Costs above ₹500 need a receipt.', '500'), '500');
});
test('the signs in a quote are taken as they are, not as a pattern', async () => {
  const kept = keptFrom(
    'Claims (with receipts) are paid in full [see rule 4]. Is a late claim paid? No. Hotels cost ₹7,500 a night.',
  );
  const whole = '(with receipts) are paid in full [see rule 4].';
  assert.equal(await kept('Claims with receipts are paid in full.', whole), whole);
  assert.equal(await kept('A late claim is not paid.', 'Is a late claim paid? No.'), 'Is a late claim paid? No.');
  // A full stop stands for a full stop only, so "7.500" is not found in "7,500".
  assert.equal(await kept('Hotels have a price.', 'Hotels cost ₹7.500 a night'), 'left out');
  assert.equal(await kept('Claims are paid.', 'Claims .* paid'), 'left out');
  assert.equal(await kept('Claims are paid.', 'Claims|Hotels'), 'left out');
});
test('a model that finds an answer but writes no sentence is taken as finding none', async () => {
  reply = { found: true, parts: [] };
  assert.deepEqual(await post(), [
    200,
    { parts: [{ text: 'The passages do not seem to answer this.', cites: [] }], dropped: 0, found: false },
  ]);
  reply = said(['A hotel may cost ₹7,500.', 1, 'up to ₹7,500 a night']);
  reply.found = false;
  assert.equal((await post())[1].found, false);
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
