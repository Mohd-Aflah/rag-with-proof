// Picks the test questions. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
// Needs data/dev-v2.0.json from https://rajpurkar.github.io/SQuAD-explorer/
import fs from 'node:fs';

const FILE = new URL('../data/dev-v2.0.json', import.meta.url);
const SIZES = { tune: 150, test: 300 }; // of each kind: with an answer, and without one

/**
 * Every passage of all 35 articles is searched, not just the right article.
 * The refusal threshold is set on one half of the articles and reported on the other half.
 */
export function loadTest() {
  const { data } = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const passages = [];
  const pools = { tune: { yes: [], no: [] }, test: { yes: [], no: [] } };
  data.forEach((article, a) => {
    const split = a % 2 ? 'test' : 'tune';
    for (const paragraph of article.paragraphs) {
      const passage = passages.push(paragraph.context) - 1;
      for (const qa of paragraph.qas) {
        pools[split][qa.is_impossible ? 'no' : 'yes'].push({
          id: qa.id,
          split,
          passage,
          question: qa.question.trim(),
          answerable: !qa.is_impossible,
          answers: [...new Set(qa.answers.map((x) => x.text))],
        });
      }
    }
  });
  const random = generator(2026);
  const questions = Object.entries(pools).flatMap(([split, kinds]) =>
    Object.values(kinds).flatMap((pool) => shuffle(pool, random).slice(0, SIZES[split])),
  );
  return { passages, questions };
}

/** A repeatable random number source, so every run uses the same questions. */
function generator(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
