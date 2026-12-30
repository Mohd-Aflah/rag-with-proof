// Two small measurements without a model or network. Usage: node research/check.mjs
// 1. What other thresholds would have given, from the rows recorded in eval/results.json.
// 2. Which mistakes, planted by a program, get past the check of written answers.
// Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import fs from 'node:fs';
import { Local } from '../server/local.js';
import { UserError, writeAnswer } from '../server/writer.js';
import { splitPage } from '../src/rag.js';
import { SAMPLE } from '../src/sample.js';
import { range, summarise } from '../src/score.js';

const recorded = JSON.parse(fs.readFileSync(new URL('../eval/results.json', import.meta.url)));
const rows = recorded.rows.map(([a, margin, exact, overlap]) => ({ answerable: !!a, margin, exact, overlap }));
const round = (n) => Math.round(n * 1000) / 1000;
const measure = ({ hits, total }) => ({ hits, total, share: round(total ? hits / total : 0), range: range(hits, total).map(round) });
const thresholds = [-Infinity, 0, 2.5, 5, recorded.threshold, 10, 12.5].map((t) => {
  const s = summarise(rows, t);
  return {
    threshold: t === -Infinity ? 'always answers' : t,
    right_when_answering: measure(s.rightWhenAnswering),
    right_of_answerable: measure(s.rightOfAnswerable),
    refused_when_impossible: measure(s.refusedWhenImpossible),
  };
});
const search = Object.fromEntries(
  Object.entries(recorded.search).map(([name, s]) => [
    name,
    { first: measure({ hits: s.first, total: rows.length }), first_five: measure({ hits: s.firstFive, total: rows.length }) },
  ]),
);

const passages = SAMPLE.pages.flatMap((text, i) => splitPage(text, i + 1));
const claims = passages.flatMap((p, at) =>
  (p.text.match(/.+?[.!?](?=\s|$)/g) ?? []).map((s) => ({ quote: s.trim(), text: s.trim(), passage: at + 1 })),
);
const other = (digit) => String((+digit % 9) + 1);
const figure = (c, change) => (/\d/.test(c.text) ? change(c) : null);
const MISTAKES = {
  'nothing changed': (c) => c,
  'figure changed in the sentence': (c) => figure(c, () => ({ ...c, text: c.text.replace(/\d/, other) })),
  'figure changed in the quote and the sentence': (c) =>
    figure(c, () => ({ ...c, text: c.text.replace(/\d/, other), quote: c.quote.replace(/\d/, other) })),
  'one word of the quote changed': (c) => ({ ...c, quote: c.quote.replace(/ \S+ /, ' something ') }),
  'passage number that does not exist': (c) => ({ ...c, passage: passages.length + 1 }),
  'number of a passage on another page': (c) => {
    const page = passages[c.passage - 1].page;
    return { ...c, passage: passages.findIndex((p) => p.page !== page) + 1 };
  },
  'no quote': (c) => ({ ...c, quote: '' }),
  'true quote, but in capital letters': (c) => ({ ...c, quote: c.quote.toUpperCase() }),
  'meaning turned round, true quote': (c) => ({ ...c, text: `It is not true that ${c.text}` }),
  'sentence about something else, true quote': (c) => ({ ...c, text: 'Staff may bring their dogs to work.' }),
};
let reply;
class Fixed extends Local {
  json = async () => reply;
}
const written = {};
for (const [name, change] of Object.entries(MISTAKES)) {
  const row = (written[name] = { sentences: 0, left_out: 0, shown: 0 });
  for (const part of claims.map(change).filter(Boolean)) {
    reply = { found: true, parts: [part] };
    row.sentences++;
    try {
      await writeAnswer(new Fixed(), 'A question', passages);
      row.shown++;
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      row.left_out++;
    }
  }
}
const out = {
  about: 'Thresholds and ranges are worked out from the recorded rows. The written answers are made up by a program, no model wrote them.',
  thresholds,
  search,
  passages: passages.length,
  written,
};
fs.writeFileSync(new URL('results.json', import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
const say = (m) => `${m.hits} of ${m.total}, ${(m.share * 100).toFixed(1)}% (${m.range.map((r) => (r * 100).toFixed(1)).join(' to ')})`;
console.table(thresholds.map((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.hits === undefined ? v : say(v)]))));
console.table(Object.entries(search).map(([name, s]) => ({ name, first: say(s.first), five: say(s.first_five) })));
console.log(`${claims.length} sentences in ${passages.length} passages`);
console.table(written);
