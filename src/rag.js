// Finding and judging evidence. No dependencies, so it runs in a browser or in Node.
// Copyright (c) 2026 Mohammed Aflah. MIT Licence.

/** Splits a page into passages of whole sentences, each overlapping the last by one sentence. */
export function splitPage(text, page, { target = 60 } = {}) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean.match(/(?:.+?[.!?]+(?=\s|$)\s*)|(?:.+$)/g) ?? [];
  const passages = [];
  let current = [];
  let words = 0;

  const save = () => {
    const joined = current.join('').trim();
    if (joined) passages.push({ page, text: joined });
  };

  for (const sentence of sentences.flatMap((s) => breakLong(s, target * 1.5))) {
    const size = countWords(sentence);
    if (words + size > target * 1.5 && current.length) {
      save();
      const last = current.at(-1);
      const overlap = countWords(last) < target / 2;
      current = overlap ? [last] : [];
      words = overlap ? countWords(last) : 0;
    }
    current.push(sentence);
    words += size;
  }
  save();
  return passages;
}

const countWords = (text) => text.split(/\s+/).filter(Boolean).length;

/** Tables and lists can have no full stops, so very long runs are cut by word count. */
function breakLong(sentence, limit) {
  const words = sentence.split(/(?<=\s)/);
  if (words.length <= limit) return [sentence];
  const parts = [];
  for (let i = 0; i < words.length; i += limit) parts.push(words.slice(i, i + limit).join(''));
  return parts;
}

const COMMON = new Set(
  'a an and are as at be been by did do does for from had has have how in is it its of on or that the their there these this to was were what when where which who whom whose why will with'.split(
    ' ',
  ),
);

/** Turns text into search words: lower case, no accents, simple endings removed. */
export function searchWords(text) {
  const words =
    text
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.filter((w) => !COMMON.has(w)).map(stem);
}

function stem(word) {
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/** Keyword search with BM25 scoring. */
export class KeywordIndex {
  constructor(texts, { k1 = 1.2, b = 0.75 } = {}) {
    this.k1 = k1;
    this.b = b;
    this.lengths = [];
    this.lists = new Map(); // word -> [[passage, count], ...]
    texts.forEach((text, id) => {
      const counts = new Map();
      const words = searchWords(text);
      for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
      for (const [w, n] of counts) {
        if (!this.lists.has(w)) this.lists.set(w, []);
        this.lists.get(w).push([id, n]);
      }
      this.lengths.push(words.length);
    });
    this.average = this.lengths.reduce((a, b) => a + b, 0) / Math.max(1, this.lengths.length);
  }

  search(question, limit = 20) {
    const scores = new Map();
    const total = this.lengths.length;
    for (const word of new Set(searchWords(question))) {
      const list = this.lists.get(word);
      if (!list) continue;
      const rarity = Math.log(1 + (total - list.length + 0.5) / (list.length + 0.5));
      for (const [id, n] of list) {
        const size = 1 - this.b + (this.b * this.lengths[id]) / this.average;
        const gain = (rarity * n * (this.k1 + 1)) / (n + this.k1 * size);
        scores.set(id, (scores.get(id) ?? 0) + gain);
      }
    }
    return top(scores, limit);
  }
}

/** Meaning search. Vectors must have length 1, so the dot product is their likeness. */
export function meaningSearch(vectors, question, limit = 20) {
  const scores = new Map();
  vectors.forEach((v, id) => {
    let sum = 0;
    for (let i = 0; i < v.length; i++) sum += v[i] * question[i];
    scores.set(id, sum);
  });
  return top(scores, limit);
}

const top = (scores, limit) =>
  [...scores]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit)
    .map(([id]) => id);

/** Merges ranked lists by position (reciprocal rank fusion), so their scores need no common scale. */
export function merge(lists, limit = 20, k = 60) {
  const scores = new Map();
  for (const list of lists) list.forEach((id, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1)));
  return top(scores, limit);
}

/**
 * Picks the best quote from a reading model's scores for one passage.
 * starts, ends: a score for each token. offsets: where each token sits in the passage, or null outside it.
 * margin says how much better the quote scored than "there is no answer here".
 */
export function bestQuote(starts, ends, offsets, { longest = 30 } = {}) {
  const none = starts[0] + ends[0];
  let best = null;
  for (let i = 1; i < starts.length; i++) {
    if (!offsets[i]) continue;
    for (let j = i; j < Math.min(ends.length, i + longest) && offsets[j]; j++) {
      const score = starts[i] + ends[j];
      if (!best || score > best.score) best = { score, from: offsets[i][0], to: offsets[j][1] };
    }
  }
  return best && { from: best.from, to: best.to, margin: best.score - none };
}

/** Chooses between passages, and refuses when the evidence is weaker than the threshold. */
export function decide(quotes, threshold) {
  const best = quotes.filter(Boolean).reduce((a, b) => (!a || b.margin > a.margin ? b : a), null);
  if (!best) return { answered: false, best: null };
  return { answered: best.margin >= threshold, best };
}
