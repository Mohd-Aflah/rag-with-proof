import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { exact, overlap, range, summarise } from '../src/score.js';

test('marking follows the SQuAD rules', () => {
  assert.equal(exact('The Rhine.', ['Rhine']), 1);
  assert.equal(overlap('in the river Rhine', ['the Rhine']), 0.5);
  assert.equal(overlap('Danube', ['Rhine']), 0);
  assert.equal(overlap('no no', ['no']), 2 / 3);
});

test('the likely range matches a published Wilson example', () => {
  const [low, high] = range(81, 263);
  assert.ok(Math.abs(low - 0.2553) < 0.001 && Math.abs(high - 0.3662) < 0.001);
  assert.deepEqual(range(0, 0), [0, 0]);
});

test('a wrong answer never counts as right, and refusing everything answers nothing', () => {
  const rows = [
    { answerable: true, margin: 5, exact: 1, overlap: 1 },
    { answerable: true, margin: 5, exact: 0, overlap: 0 },
    { answerable: false, margin: 5, exact: 0, overlap: 0 },
    { answerable: false, margin: -5, exact: 0, overlap: 0 },
  ];
  const s = summarise(rows, 0);
  assert.deepEqual([s.rightWhenAnswering.hits, s.rightWhenAnswering.total, s.refusedWhenImpossible.hits], [1, 3, 1]);
  assert.equal(summarise(rows, 99).rightWhenAnswering.total, 0);
});

test('the published results add up', () => {
  const r = JSON.parse(fs.readFileSync(new URL('../eval/results.json', import.meta.url)));
  assert.equal(r.rows.length, r.questions.test);
  const rows = r.rows.map(([a, margin, e, o]) => ({ answerable: a === 1, margin, exact: e, overlap: o }));
  assert.equal(rows.filter((x) => x.answerable).length, rows.length / 2);
  assert.equal(summarise(rows, r.threshold).rightWhenAnswering.hits, r.answers.rightWhenAnswering.hits);
});
