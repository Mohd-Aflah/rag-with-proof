// Measures search and answers on SQuAD 2.0. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
// usage: node eval/run.js [minutes]    saves as it goes, and carries on where it stopped
import fs from 'node:fs';
import * as lib from '@huggingface/transformers';
import { KeywordIndex, meaningSearch, merge } from '../src/rag.js';
import { loadModels } from '../src/models.js';
import { exact, overlap } from '../src/score.js';
import { loadTest } from './data.js';

const until = Date.now() + Number(process.argv[2] ?? 60) * 60_000;
const { passages, questions } = loadTest();
const models = await loadModels(lib);

const saved = new URL('../data/vectors.bin', import.meta.url);
if (!fs.existsSync(saved)) {
  const made = await models.vectors(passages);
  fs.writeFileSync(saved, Buffer.concat(made.map((v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength))));
}
const bytes = fs.readFileSync(saved);
const all = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
const size = all.length / passages.length;
const vectors = passages.map((_, i) => all.subarray(i * size, (i + 1) * size));
const keywords = new KeywordIndex(passages);

const file = new URL('../data/rows.jsonl', import.meta.url);
const done = new Set(
  fs.existsSync(file)
    ? fs
        .readFileSync(file, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line).id)
    : [],
);
for (const q of questions) {
  if (done.has(q.id)) continue;
  if (Date.now() > until) break;
  const [vector] = await models.vectors([q.question]);
  const lists = { keyword: keywords.search(q.question), meaning: meaningSearch(vectors, vector) };
  lists.both = merge([lists.keyword, lists.meaning]);
  const fit = await models.rank(
    q.question,
    lists.both.map((id) => passages[id]),
  );
  lists.ranked = lists.both
    .map((id, i) => [id, fit[i]])
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  const quotes = [];
  for (const id of lists.ranked.slice(0, 5)) {
    const found = await models.read(q.question, passages[id]);
    if (found) quotes.push({ id, margin: found.margin, text: passages[id].slice(found.from, found.to).trim() });
  }
  const pick = (list) => list.reduce((a, b) => (b.margin > a.margin ? b : a));
  const judge = (b) => ({
    margin: b.margin,
    text: b.text,
    exact: exact(b.text, q.answers),
    overlap: overlap(b.text, q.answers),
  });
  const row = {
    id: q.id,
    split: q.split,
    answerable: q.answerable,
    places: Object.fromEntries(Object.entries(lists).map(([name, list]) => [name, list.indexOf(q.passage)])),
    byDepth: { 1: judge(quotes[0]), 3: judge(pick(quotes.slice(0, 3))), 5: judge(pick(quotes)) },
  };
  fs.appendFileSync(file, JSON.stringify(row) + '\n');
  done.add(q.id);
}
console.log(done.size, 'of', questions.length, 'questions measured');
