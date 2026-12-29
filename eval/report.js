// Joins the measured parts into results.json. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import fs from 'node:fs';
import { summarise } from '../src/score.js';

const here = new URL('.', import.meta.url);
const rows = fs
  .readFileSync(new URL('../data/rows.jsonl', here), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line));
const tune = rows.filter((r) => r.split === 'tune');
const test = rows.filter((r) => r.split === 'test');

const flat = (list, depth) =>
  list.map((r) => ({ answerable: r.answerable, ...r.byDepth[depth] })).map(({ text, ...rest }) => rest);

/** The threshold that best balances right answers and right refusals, on the tuning half only. */
function choose(list) {
  let best = { score: -1 };
  for (let t = -15; t <= 15; t += 0.25) {
    const s = summarise(list, t);
    const score = (s.rightOfAnswerable.share + s.refusedWhenImpossible.share) / 2;
    if (score > best.score) best = { score, t };
  }
  return best;
}

const depths = Object.fromEntries([1, 3, 5].map((d) => [d, choose(flat(tune, d))]));
// How many passages compete to give the answer is also chosen on the tuning half.
const depth = Number(Object.entries(depths).sort((a, b) => b[1].score - a[1].score)[0][0]);
const threshold = depths[depth].t;
const foundIn = (name, top) => test.filter((r) => r.places[name] >= 0 && r.places[name] < top).length;
const results = {
  data: 'SQuAD 2.0 development set: 35 Wikipedia articles, 1,204 passages, all searched for every question',
  questions: { tune: tune.length, test: test.length },
  search: Object.fromEntries(
    ['keyword', 'meaning', 'both', 'ranked'].map((name) => [
      name,
      { first: foundIn(name, 1), firstFive: foundIn(name, 5) },
    ]),
  ),
  tuning: depths,
  depth,
  threshold,
  answers: summarise(flat(test, depth), threshold),
  rows: flat(test, depth).map((r) => [
    Number(r.answerable),
    Math.round(r.margin * 100) / 100,
    r.exact,
    Math.round(r.overlap * 100) / 100,
  ]),
};
fs.writeFileSync(new URL('results.json', here), JSON.stringify(results));
const { rows: _, ...shown } = results;
console.log(JSON.stringify(shown, null, 1));
