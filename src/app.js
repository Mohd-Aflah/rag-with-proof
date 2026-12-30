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

/** Who writes full answers on this computer: a free local model or Claude. */
let ai = { kind: 'none' };
async function meet() {
  try {
    ai = await (await fetch('api/ai')).json();
  } catch {
    ai = { kind: 'none', problem: 'The app is not responding. Check that it is still running.' };
  }
  $('privacy').textContent =
    ai.kind === 'local'
      ? `Your document stays on this device. A free model on this computer (${ai.model}) writes the full answers. Small models make more mistakes.${ai.problem ? ` ${ai.problem}` : ''}`
      : ai.kind === 'claude' && !ai.problem
        ? 'Your document stays on this device, unless you ask Claude for a full answer. That sends the question and five passages to Anthropic, which is paid.'
        : `Your document stays on this device. ${ai.problem}`;
}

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
  $('go').disabled = on;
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
  $('found').hidden = $('result').hidden = true;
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
      make('button', { type: 'button', textContent: ai.kind === 'claude' ? 'Write a full answer with Claude' : 'Write a full answer', onclick: write }),
    );

  $('found').hidden = $('result').hidden = false;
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

/** Only offered by the server on your own computer, which reaches the local model or Claude. */
async function write({ target }) {
  target.disabled = true;
  target.textContent = ai.kind === 'local' ? 'Writing on this computer, which can take some minutes' : 'Writing';
  const mine = turn;
  const out = make('div', { className: 'written' });
  try {
    await meet();
    if (ai.problem) throw new Error(ai.problem);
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
    if (data.dropped)
      out.append(
        make('p', { textContent: `Sentences left out because their quote or figures were not in the document: ${data.dropped}.` }),
      );
    if (data.found !== false && !data.parts.some((p) => p.cites.length))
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
  $('needed').textContent = threshold.toFixed(2);
  drawChart(s);
}

const steps = Array.from({ length: 121 }, (_, i) => LOW + i / 4);
const curve = steps.map((t) => summarise(rows, t));

/** The three shares at every strictness, with a line at the chosen one. */
function drawChart(now) {
  const svg = $('chart');
  const { width, height } = svg.getBoundingClientRect();
  if (!width) return; // the view is hidden
  const wide = width > 640;
  const right = wide ? 268 : 12;
  const [x0, x1, y0, y1] = [44, width - right, height - 44, 14];
  const x = (t) => x0 + ((t - LOW) / (HIGH - LOW)) * (x1 - x0);
  const y = (share) => y0 + share * (y1 - y0);
  const tag = (name, props, text = '') => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
    node.textContent = text;
    return node;
  };
  const lines = [
    ['Right, when it answered', 'rightWhenAnswering', 'one'],
    ['Refused, when no answer existed', 'refusedWhenImpossible', 'two'],
    ['Answered correctly, when one existed', 'rightOfAnswerable', 'three'],
  ];
  const nodes = [];
  for (const share of [0, 0.25, 0.5, 0.75, 1])
    nodes.push(
      tag('line', { class: 'grid', x1: x0, x2: x1, y1: y(share), y2: y(share) }),
      tag('text', { x: x0 - 8, y: y(share) + 4, 'text-anchor': 'end' }, percent(share)),
    );
  for (const t of [-15, -10, -5, 0, 5, 10, 15])
    nodes.push(tag('text', { x: x(t), y: y0 + 20, 'text-anchor': 'middle' }, String(t)));
  nodes.push(tag('text', { x: x0, y: height - 4 }, 'Evidence needed before it answers'));
  nodes.push(tag('line', { class: 'now', x1: x(threshold), x2: x(threshold), y1: y0, y2: y1 }));
  // Names stand at the ends of their lines, pushed apart when the ends are close.
  let last = -99;
  const ends = lines
    .map(([name, key, kind]) => ({ name, kind, at: y(curve.at(-1)[key].share) }))
    .sort((a, b) => a.at - b.at)
    .map((end) => ({ ...end, at: (last = Math.max(end.at, last + 20)) }));
  for (const [, key, kind] of lines) {
    const points = steps.map((t, i) => (curve[i][key].total ? `${x(t).toFixed(1)} ${y(curve[i][key].share).toFixed(1)}` : ''));
    nodes.push(tag('path', { class: kind, d: `M${points.filter(Boolean).join('L')}` }));
    nodes.push(tag('circle', { cx: x(threshold), cy: y(now[key].share), r: 4.5 }));
  }
  if (wide) for (const end of ends) nodes.push(tag('text', { class: 'name', x: x1 + 10, y: end.at + 4 }, end.name));
  svg.replaceChildren(...nodes);
  $('legend').replaceChildren(
    ...lines.map(([name, , kind]) => {
      const key = tag('svg', { width: 28, height: 10, class: 'key' });
      key.append(tag('path', { class: kind, d: 'M1 5H27' }));
      return make('li', {}, key, name);
    }),
  );
  $('legend').hidden = wide;
}
addEventListener('resize', () => showAccuracy());

function bar(share) {
  const line = make('i');
  line.style.width = `${share * 65}%`;
  return make('td', {}, line, percent(share));
}

function showSearch() {
  const names = {
    keyword: 'Keywords only',
    meaning: 'Meaning only',
    both: 'Both merged',
    ranked: 'Merged, then re-ranked',
  };
  $('methods').replaceChildren(
    ...Object.entries(names).map(([key, name]) => {
      const { first, firstFive } = results.search[key];
      const total = results.questions.test;
      return make(
        'tr',
        {},
        make('th', { scope: 'row', textContent: name }),
        bar(first / total),
        bar(firstFive / total),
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

if (canWrite) await meet();
showAccuracy();
showSearch();
open(SAMPLE.name, SAMPLE.pages, SAMPLE.questions);
if (!ready) status('Loading the models');
