import assert from 'node:assert/strict';
import test from 'node:test';
import { Library } from '../src/library.js';
import { KeywordIndex, bestQuote, decide, meaningSearch, merge, searchWords, splitPage } from '../src/rag.js';
import { FileProblem, LIMITS, readFile, toPages } from '../src/reader.js';
import { SAMPLE } from '../src/sample.js';

test('passages are exact pieces of the page and nothing is lost', () => {
  for (const page of SAMPLE.pages) {
    const passages = splitPage(page, 1, { target: 40 });
    assert.ok(passages.length > 1);
    let covered = 0;
    for (const { text } of passages) {
      const at = page.indexOf(text);
      assert.ok(at >= 0 && at <= covered + 1, 'no gap between passages');
      covered = at + text.length;
    }
    assert.equal(covered, page.length);
  }
});

test('prices, decimals and long tables survive splitting', () => {
  assert.equal(
    splitPage('The rate is 1.5 times. It costs ₹7,500.', 1)[0].text,
    'The rate is 1.5 times. It costs ₹7,500.',
  );
  const report = 'Accuracy rose from 70.7% to 99.7% in version 2.1.4 of the model. '.repeat(12).trim();
  assert.ok(
    splitPage(report, 1, { target: 15 }).every((p) => /^Accuracy.*model\.$/.test(p.text)),
    'cut only between sentences',
  );
  const table = 'cell '.repeat(1000).trim();
  assert.ok(splitPage(table, 1).every((p) => p.text.split(' ').length <= 90));
  assert.equal(splitPage('  \n ', 1).length, 0);
});

test('each passage keeps its page, and a short last sentence opens the next passage too', () => {
  const page = Array.from({ length: 8 }, (_, i) => `Sentence ${i} has exactly seven words here.`).join(' ');
  const passages = splitPage(page, 4, { target: 20 });
  assert.deepEqual(
    passages.map((p) => [p.page, p.text.match(/\d/g).join('')]),
    [
      [4, '0123'],
      [4, '3456'],
      [4, '67'],
    ],
  );
  // Text without a full stop is one passage, with its line breaks turned into spaces.
  assert.deepEqual(splitPage('A heading without a stop\nNext line here', 3), [
    { page: 3, text: 'A heading without a stop Next line here' },
  ]);
});

test('search words ignore case, accents, common words and simple endings', () => {
  assert.deepEqual(searchWords('The Cafés are closing policies'), ['cafe', 'clos', 'policy']);
  assert.deepEqual(searchWords('മലയാളം 24').length > 1, true);
});

test('keyword search prefers rare words and finds nothing for unknown ones', () => {
  const index = new KeywordIndex(['staff leave policy', 'staff travel policy', 'staff parking policy']);
  assert.equal(index.search('staff parking')[0], 2);
  assert.deepEqual(index.search('zebra'), []);
});

test('figures are search words too, and a question of common words alone finds nothing', () => {
  assert.deepEqual(searchWords('Is ₹7,500 the limit?'), ['7', '500', 'limit']);
  const index = new KeywordIndex(['Hotels cost ₹7,500 a night.', 'Hotels cost ₹4,500 a night.']);
  assert.equal(index.search('7,500')[0], 0);
  assert.deepEqual(index.search('What is it?'), []);
});

test('keyword search gives no more than asked, equal passages in their order, and likes a word said more often', () => {
  const same = new KeywordIndex(Array.from({ length: 30 }, () => 'annual leave'));
  assert.deepEqual(same.search('leave', 3), [0, 1, 2]);
  assert.equal(same.search('leave').length, 20);
  const index = new KeywordIndex(['travel policy and leave', 'leave leave leave policy', 'parking']);
  assert.deepEqual(index.search('leave'), [1, 0]);
});

test('meaning search orders by likeness', () => {
  assert.deepEqual(
    meaningSearch(
      [
        [1, 0],
        [0.6, 0.8],
        [0, 1],
      ],
      [0, 1],
    ),
    [2, 1, 0],
  );
});

test('merging rewards passages that both searches like', () => {
  assert.equal(
    merge([
      [1, 2, 3],
      [4, 2, 5],
    ])[0],
    2,
  );
});

test('merging goes by place alone, and keeps what only one search found', () => {
  assert.deepEqual(
    merge(
      [
        [1, 2, 3],
        [4, 5, 6],
      ],
      2,
    ),
    [1, 4],
  );
  assert.deepEqual(merge([[7], []]), [7]);
  assert.deepEqual(merge([[], []]), []);
  // First and third place together count a little more than second place twice: 1/61 + 1/63 against 2/62.
  assert.deepEqual(
    merge([
      [5, 2, 9],
      [8, 2, 5],
    ]).slice(0, 2),
    [5, 2],
  );
});

test('a quote is no longer than allowed, and does not run across a part that is not in the passage', () => {
  const offsets = [null, [0, 1], [2, 3], [4, 5], [6, 7]];
  const starts = [0, 5, -9, -9, -9];
  const ends = [0, 0, 1, 2, 9];
  assert.deepEqual(bestQuote(starts, ends, offsets), { from: 0, to: 7, margin: 14 });
  assert.deepEqual(bestQuote(starts, ends, offsets, { longest: 3 }), { from: 0, to: 5, margin: 7 });
  // From the first part to the last would score 14, but the part between them has no place in the passage.
  assert.deepEqual(bestQuote([0, 5, 0, 0], [0, 0, 0, 9], [null, [0, 1], null, [4, 5]]), {
    from: 4,
    to: 5,
    margin: 9,
  });
  // When "no answer" scores higher than every quote, the margin is below zero.
  assert.deepEqual(bestQuote([5, 1], [5, 1], [null, [0, 3]]), { from: 0, to: 3, margin: -8 });
});

test('the best quote runs forwards, stays inside the passage and has a margin', () => {
  const offsets = [null, null, [0, 3], [4, 7], [8, 11]];
  assert.deepEqual(bestQuote([1, 9, 0, 5, 0], [1, 9, 8, 0, 4], offsets), { from: 4, to: 11, margin: 7 });
  assert.equal(bestQuote([1, 9], [1, 9], [null, null]), null);
});

test('it refuses below the threshold', () => {
  assert.equal(decide([{ margin: 2 }, null, { margin: 5 }], 5).answered, true);
  assert.equal(decide([{ margin: 2 }], 5).answered, false);
  assert.equal(decide([null], -99).answered, false);
});

test('the strongest quote is chosen, and a refusal still names the closest text', () => {
  const quotes = [
    { margin: 1, id: 'a' },
    { margin: 9, id: 'b' },
    { margin: 3, id: 'c' },
  ];
  assert.deepEqual(decide(quotes, 5), { answered: true, best: quotes[1] });
  assert.deepEqual(decide(quotes, 9.25), { answered: false, best: quotes[1] });
  assert.deepEqual(decide([], 0), { answered: false, best: null });
});

test('text files are cut at blank lines', () => {
  const pages = toPages(Array.from({ length: 10 }, (_, i) => `Part ${i} ` + 'word '.repeat(100)).join('\n\n'));
  assert.ok(pages.length > 1 && pages.every((p) => p.split(/\s+/).length <= 400));
});

test('a blank line at the end of a text file adds no empty page', () => {
  const part = 'word '.repeat(450).trim();
  assert.deepEqual(toPages(`${part}\n\n`), [part]);
  assert.deepEqual(toPages(`${part}\n\n${part}\n \n`), [part, part]);
});

test('a question returns passages with their pages and quotes', async () => {
  const models = {
    vectors: async (texts) => texts.map(() => [1, 0]),
    rank: async (_, texts) => texts.map((t) => (t.includes('Mumbai') ? 9 : 0)),
    read: async (_, text) => ({ from: 0, to: 5, margin: text.includes('Mumbai') ? 6 : -4 }),
  };
  const library = await Library.open(models, SAMPLE.pages);
  const { evidence } = await library.ask('hotel limit in Mumbai');
  assert.equal(evidence[0].page, 2);
  assert.ok(evidence[0].text.includes('Mumbai') && evidence[0].keywordPlace > 0);
  await assert.rejects(Library.open(models, ['', ' ']));
});

test('the five passages that fit best are read, the best first, each with its place in both searches', async () => {
  const fit = { topic1: 2, topic2: 7, topic3: 5, topic4: -1, topic5: 9, topic6: 0, topic7: 4, topic8: 1 };
  const of = (text) => text.match(/topic\d/)[0];
  const read = [];
  const progress = [];
  const models = {
    vectors: async (texts, onDone = () => {}) => {
      onDone(texts.length);
      return texts.map(() => [1, 0]);
    },
    rank: async (_, texts) => texts.map((t) => fit[of(t)]),
    read: async (_, text) => {
      read.push(of(text));
      return { from: 0, to: 4, margin: fit[of(text)] };
    },
  };
  const pages = Object.keys(fit).map((topic) => `Rules for ${topic} stand here.`);
  const library = await Library.open(models, pages, (done, total) => progress.push([done, total]));
  assert.deepEqual(progress, [[8, 8]]);
  const { evidence } = await library.ask('What is topic3?');
  assert.deepEqual(read, ['topic5', 'topic2', 'topic3', 'topic7', 'topic1']);
  assert.deepEqual(
    evidence.map((e) => [e.page, e.keywordPlace, e.meaningPlace, e.quote.margin]),
    [
      [5, 0, 5, 9],
      [2, 0, 2, 7],
      // Only this passage holds a word of the question, so the keyword search found it first and no other.
      [3, 1, 3, 5],
      [7, 0, 7, 4],
      [1, 0, 1, 2],
    ],
  );
});

const file = (name, text, more = {}) => ({ name, type: '', size: text.length, text: async () => text, ...more });
const problem = (pattern) => (error) => error instanceof FileProblem && pattern.test(error.message);

test('a text file is read, and one without text or over 25 MB is refused with a reason', async () => {
  assert.deepEqual(await readFile(file('notes.md', 'One.\n\nTwo.')), ['One.\n\nTwo.']);
  assert.deepEqual(await readFile(file('limit.txt', 'Hello.', { size: LIMITS.bytes })), ['Hello.']);
  await assert.rejects(readFile(file('empty.txt', ' \n\n ')), problem(/No text was found/));
  await assert.rejects(readFile(file('big.txt', 'Hello.', { size: LIMITS.bytes + 1 })), problem(/larger than 25 MB/));
});

test('a text of 150 parts is read, and a longer one is refused', () => {
  const part = 'word '.repeat(400).trim();
  assert.equal(toPages(Array(LIMITS.pages).fill(part).join('\n\n')).length, 150);
  assert.throws(() => toPages(Array(LIMITS.pages + 1).fill(part).join('\n\n')), problem(/too long/));
});
