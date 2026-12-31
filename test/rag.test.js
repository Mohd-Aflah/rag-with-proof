import assert from 'node:assert/strict';
import test from 'node:test';
import { Library } from '../src/library.js';
import { KeywordIndex, bestQuote, decide, meaningSearch, merge, searchWords, splitPage } from '../src/rag.js';
import { toPages } from '../src/reader.js';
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

test('search words ignore case, accents, common words and simple endings', () => {
  assert.deepEqual(searchWords('The Cafés are closing policies'), ['cafe', 'clos', 'policy']);
  assert.deepEqual(searchWords('മലയാളം 24').length > 1, true);
});

test('keyword search prefers rare words and finds nothing for unknown ones', () => {
  const index = new KeywordIndex(['staff leave policy', 'staff travel policy', 'staff parking policy']);
  assert.equal(index.search('staff parking')[0], 2);
  assert.deepEqual(index.search('zebra'), []);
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
