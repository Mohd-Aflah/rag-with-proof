// The page. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import { decide } from './rag.js';
import { FileProblem, readFile } from './reader.js';
import { SAMPLE } from './sample.js';
import { summarise } from './score.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const percent = (x) => `${Math.round(x * 100)}%`;

const results = await (await fetch('eval/results.json')).json();
const rows = results.rows.map(([a, margin, exact, overlap]) => ({ answerable: a === 1, margin, exact, overlap }));
const canWrite = document.documentElement.dataset.writer === 'on';

let pages = [];
let evidence = [];
let asked = '';
let turn = 0; // answers to anything older than this are ignored
let ready = false;
let threshold = results.threshold;

const worker = new Worker('src/worker.js', { type: 'module' });
worker.onerror = () =>
  status('This browser could not start the models. Try a current version of Chrome, Edge, Firefox or Safari.');
worker.onmessage = ({ data }) => {
  if (data.type === 'loading' && !ready) {
    const mb = (n) => Math.round(n / 1e6);
    status(`Downloading the models, once only: ${mb(data.loaded)} of ${Math.max(130, mb(data.total))} MB`);
  }
  if (data.type === 'ready') ready = true;
  if (data.type === 'failed') status(data.text);
  if (data.type === 'indexing') status(`Reading the document: ${data.done} of ${data.total} passages`);
  if (data.id !== turn) return;
  if (data.type === 'opened') {
    status(`Ready. ${data.passages} passages can be searched.`);
    busy(false);
  }
  if (data.type === 'answer') {
    evidence = data.evidence;
    status('');
    busy(false);
    showAnswer();
  }
  if (data.type === 'problem') {
    status(data.text);
    busy(false);
  }
};

const status = (text) => ($('status').textContent = text);
function busy(on) {
  $('ask').disabled = on;
  for (const b of $('examples').children) b.disabled = on;
}

function open(name, text, questions = []) {
  pages = text.map((p) => p.replace(/\s+/g, ' ').trim());
  evidence = [];
  turn++;
  busy(true);
  $('name').textContent = name;
  $('answer').replaceChildren();
  $('evidence').replaceChildren();
  $('found').hidden = true;
  $('examples').replaceChildren(
    ...questions.map((q) => make('button', { type: 'button', textContent: q, onclick: () => ask(q) })),
  );
  showPages();
  if (ready) status('Reading the document');
  worker.postMessage({ type: 'open', id: turn, pages });
}

function ask(question) {
  $('question').value = question;
  asked = question;
  turn++;
  busy(true);
  status('Looking for evidence');
  worker.postMessage({ type: 'ask', id: turn, question });
}

/** Draws the document, marking the passage and the exact quote. */
function showPages(passage) {
  $('pages').replaceChildren(
    ...pages.map((text, i) => {
      const body = make('p');
      const at = passage?.page === i + 1 ? text.indexOf(passage.text) : -1;
      if (at < 0) body.textContent = text || 'No text on this page.';
      else {
        const from = at + (passage.quote?.from ?? 0);
        const to = at + (passage.quote?.to ?? 0);
        const end = at + passage.text.length;
        const mark = make('mark', { id: 'quote', textContent: text.slice(from, to) });
        body.append(
          text.slice(0, at),
          make('span', { className: 'passage' }, text.slice(at, from), mark, text.slice(to, end)),
          text.slice(end),
        );
      }
      return make('section', {}, make('h3', { textContent: `Page ${i + 1}` }), body);
    }),
  );
  const quote = $('quote');
  if (quote) {
    const box = $('pages');
    box.scrollTop += quote.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
  }
}

const quoteOf = (item) => item.text.slice(item.quote.from, item.quote.to).trim();

function showAnswer() {
  if (!evidence.length) return;
  const { answered, best } = decide(
    evidence.slice(0, results.depth).map((item) => item.quote && { ...item.quote, item }),
    threshold,
  );
  const item = best?.item ?? evidence[0];
  const heading = answered
    ? make('p', { className: 'given', textContent: quoteOf(item) })
    : make('p', { className: 'refused', textContent: 'The document does not seem to answer this.' });
  const detail = answered
    ? `Quoted from page ${item.page}. In tests at this strictness, ${percent(summarise(rows, threshold).rightWhenAnswering.share)} of the answers it gave were right.`
    : best
      ? `The closest text, on page ${item.page}, is “${quoteOf(item)}”, but the evidence is too weak.`
      : 'No passage came close.';
  $('answer').replaceChildren(heading, make('p', { textContent: detail }), scale(best?.margin));
  if (canWrite)
    $('answer').append(
      make('button', { type: 'button', textContent: 'Write a full answer with Claude', onclick: write }),
    );

  $('found').hidden = false;
  $('evidence').replaceChildren(
    ...evidence.map((e) => {
      const places = [
        e.keywordPlace && `keyword search place ${e.keywordPlace}`,
        e.meaningPlace && `meaning search place ${e.meaningPlace}`,
      ];
      const button = make('button', { type: 'button', onclick: () => pick(e) });
      button.setAttribute('aria-pressed', e === item);
      button.append(
        make('b', { textContent: e.quote ? quoteOf(e) : 'No quote' }),
        make('span', { textContent: `Page ${e.page}, evidence ${e.quote ? e.quote.margin.toFixed(1) : 'none'}` }),
        make('small', { textContent: places.filter(Boolean).join(', ') }),
      );
      return make('li', {}, button);
    }),
  );
  showPages(item);
}

function pick(item) {
  [...$('evidence').querySelectorAll('button')].forEach((b, i) => b.setAttribute('aria-pressed', evidence[i] === item));
  showPages(item);
}

const LOW = -15;
const HIGH = 15;
const along = (value) => `${((Math.min(HIGH, Math.max(LOW, value)) - LOW) / (HIGH - LOW)) * 100}%`;

/** Shows how strong the evidence is beside the strength needed to answer. */
function scale(margin = LOW) {
  const bar = make('div', { className: 'scale' });
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', `Evidence ${margin.toFixed(1)}. An answer needs at least ${threshold.toFixed(1)}.`);
  const fill = make('i');
  fill.style.width = along(margin);
  const need = make('b');
  need.style.left = along(threshold);
  bar.append(fill, need);
  return make(
    'div',
    {},
    bar,
    make('small', { textContent: `Evidence ${margin.toFixed(1)}, needed ${threshold.toFixed(1)}` }),
  );
}

/** Only offered by the local server, which holds the API key. */
async function write({ target }) {
  target.disabled = true;
  target.textContent = 'Writing';
  const mine = turn;
  const out = make('div', { className: 'written' });
  try {
    const reply = await fetch('api/write', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: asked, passages: evidence.map(({ page, text }) => ({ page, text })) }),
    });
    const data = await reply.json();
    if (!reply.ok) throw new Error(data.error);
    for (const part of data.parts) {
      out.append(part.text);
      for (const cite of part.cites) {
        const source = evidence.find((e) => e.text === cite.passage);
        const from = cite.passage.indexOf(cite.quote);
        const show = () =>
          pick(Object.assign(source, { quote: { ...source.quote, from, to: from + cite.quote.length } }));
        out.append(
          make('button', { type: 'button', textContent: `page ${cite.page}`, title: cite.quote, onclick: show }),
        );
      }
    }
    if (!data.parts.some((p) => p.cites.length))
      out.append(make('p', { textContent: 'This text cites no source, so do not rely on it.' }));
  } catch (error) {
    out.textContent = error.message || 'The server could not be reached.';
  }
  if (mine === turn) target.replaceWith(out);
}

// Measured accuracy
function showAccuracy() {
  const s = summarise(rows, threshold);
  const line = (name, x, note) =>
    make(
      'tr',
      {},
      make('th', { scope: 'row', textContent: name }),
      make('td', { textContent: percent(x.share) }),
      make('td', { textContent: `${x.hits} of ${x.total}` }),
      make('td', { textContent: note(x.range) }),
    );
  const span = ([a, b]) => `${percent(a)} to ${percent(b)}`;
  $('measures').replaceChildren(
    line('Right, when it chose to answer', s.rightWhenAnswering, span),
    line('Answered correctly, when an answer existed', s.rightOfAnswerable, span),
    line('Refused, when no answer existed', s.refusedWhenImpossible, span),
  );
  $('needed').textContent = threshold.toFixed(1);
}

function showSearch() {
  const names = {
    keyword: 'Keywords only',
    meaning: 'Meaning only',
    both: 'Both merged',
    ranked: 'Merged, then re-ranked',
  };
  $('search').replaceChildren(
    ...Object.entries(names).map(([key, name]) => {
      const { first, firstFive } = results.search[key];
      const total = results.questions.test;
      return make(
        'tr',
        {},
        make('th', { scope: 'row', textContent: name }),
        make('td', { textContent: percent(first / total) }),
        make('td', { textContent: percent(firstFive / total) }),
      );
    }),
  );
}

$('strict').value = threshold;
$('strict').oninput = ({ target }) => {
  threshold = Number(target.value);
  showAccuracy();
  showAnswer();
};
$('reset').onclick = () => {
  $('strict').value = results.threshold;
  $('strict').dispatchEvent(new Event('input'));
};
$('form').onsubmit = (event) => {
  event.preventDefault();
  const question = $('question').value.trim();
  if (question) ask(question);
  else status('Type a question first.');
};
$('file').onchange = async ({ target }) => {
  const [file] = target.files;
  if (!file) return;
  status('Opening the file');
  try {
    open(file.name, await readFile(file));
  } catch (error) {
    if (!(error instanceof FileProblem)) console.error(error);
    status(error instanceof FileProblem ? error.message : 'That file could not be opened.');
  }
  target.value = '';
};
$('sample').onclick = () => open(SAMPLE.name, SAMPLE.pages, SAMPLE.questions);

if (canWrite) {
  $('privacy').textContent =
    'Your document stays on this device, unless you ask Claude for a full answer. That sends the question and five passages to Anthropic.';
}
showAccuracy();
showSearch();
open(SAMPLE.name, SAMPLE.pages, SAMPLE.questions);
if (!ready) status('Loading the models');
