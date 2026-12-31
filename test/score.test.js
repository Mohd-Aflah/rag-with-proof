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

test('case, punctuation and the words a, an and the do not count, and the closest accepted answer does', () => {
  assert.equal(exact('the RHINE!', ['Danube', 'Rhine']), 1);
  assert.equal(exact('Rhine river', ['Rhine']), 0);
  assert.equal(exact('Rhine', []), 0);
  assert.equal(overlap('River Rhine', ['Danube', 'the rhine river.']), 1);
  assert.equal(overlap('', ['Rhine']), 0);
  assert.equal(overlap('Rhine', []), 0);
  // One shared word of three given and one accepted: 2 x 1 / (3 + 1).
  assert.equal(overlap('Rhine near Basel', ['The Rhine']), 0.5);
});

test('the likely range lies around the share and narrows with more questions', () => {
  const [none, some] = range(0, 10);
  assert.ok(Math.abs(none) < 1e-9 && some > 0.2 && some < 0.35);
  const [most, all] = range(10, 10);
  assert.ok(Math.abs(all - 1) < 1e-9 && most > 0.65 && most < 0.8);
  const width = (hits, total) => range(hits, total)[1] - range(hits, total)[0];
  assert.ok(width(50, 100) > width(500, 1000));
  const [low, high] = range(500, 1000);
  assert.ok(low < 0.5 && high > 0.5);
});

test('an answer counts from the threshold on, and is right from half the words on', () => {
  const rows = [
    { answerable: true, margin: 5, exact: 0, overlap: 0.5 },
    { answerable: true, margin: 5, exact: 0, overlap: 0.49 },
    { answerable: true, margin: 4.99, exact: 1, overlap: 1 },
    { answerable: false, margin: 5, exact: 0, overlap: 0 },
    { answerable: false, margin: 4.99, exact: 0, overlap: 0 },
  ];
  const s = summarise(rows, 5);
  const count = (m) => [m.hits, m.total];
  assert.deepEqual(count(s.answeredWhenPossible), [2, 3]);
  assert.deepEqual(count(s.rightOfAnswerable), [1, 3]);
  assert.deepEqual(count(s.rightWhenAnswering), [1, 3]);
  assert.deepEqual(count(s.exactOfAnswerable), [0, 3]);
  assert.deepEqual(count(s.refusedWhenImpossible), [1, 2]);
  assert.deepEqual(s.rightOfAnswerable.range, range(1, 3));
  assert.equal(summarise([], 0).rightWhenAnswering.share, 0);
});

test('the README shows the measured results', () => {
  const r = JSON.parse(fs.readFileSync(new URL('../eval/results.json', import.meta.url)));
  const readme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const rows = r.rows.map(([a, margin, e, o]) => ({ answerable: a === 1, margin, exact: e, overlap: o }));
  const s = summarise(rows, r.threshold);
  for (const [key, m] of Object.entries(r.answers))
    if (key !== 'threshold') assert.deepEqual([s[key].hits, s[key].total], [m.hits, m.total], key);
  const percent = (share) => `${Math.round(share * 100)}%`;
  const cells = (name) =>
    readme
      .split(/\r?\n/)
      .find((line) => line.startsWith(`| ${name} |`))
      ?.split('|')
      .slice(2, 4)
      .map((cell) => cell.replaceAll('*', '').trim());
  for (const [name, key] of [
    ['Right, when it chose to answer', 'rightWhenAnswering'],
    ['Answered correctly, when an answer existed', 'rightOfAnswerable'],
    ['Refused, when no answer existed', 'refusedWhenImpossible'],
  ]) {
    const m = s[key];
    assert.deepEqual(
      cells(name),
      [`${percent(m.share)} (${m.hits} of ${m.total})`, m.range.map(percent).join(' to ')],
      name,
    );
  }
  for (const [name, key] of [
    ['Keywords only', 'keyword'],
    ['Meaning only', 'meaning'],
    ['Both merged', 'both'],
    ['Merged, then re-ranked', 'ranked'],
  ]) {
    const { first, firstFive } = r.search[key];
    assert.deepEqual(cells(name), [percent(first / rows.length), percent(firstFive / rows.length)], name);
  }
  assert.ok(readme.includes(`${percent(s.exactOfAnswerable.share)} of the answerable questions got an exact match`));
});
