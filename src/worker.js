// Runs the models away from the page, so it stays responsive. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import * as lib from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0/dist/transformers.min.js';
import { loadModels } from './models.js';
import { Library } from './library.js';

lib.env.allowLocalModels = false;
const sizes = new Map();
let library;

const ready = loadModels(lib, (p) => {
  if (p.status !== 'progress') return;
  sizes.set(p.name + p.file, [p.loaded, p.total]);
  let loaded = 0;
  let total = 0;
  for (const [a, b] of sizes.values()) {
    loaded += a;
    total += b;
  }
  postMessage({ type: 'loading', loaded, total });
});
ready.then(
  () => postMessage({ type: 'ready' }),
  () =>
    postMessage({
      type: 'failed',
      text: 'The models could not be downloaded. Check your connection, then reload the page.',
    }),
);

onmessage = async ({ data }) => {
  try {
    const models = await ready;
    if (data.type === 'open') {
      library = await Library.open(models, data.pages, (done, total) => postMessage({ type: 'indexing', done, total }));
      postMessage({ type: 'opened', id: data.id, passages: library.passages.length });
    } else if (data.type === 'ask') {
      postMessage({ type: 'answer', id: data.id, ...(await library.ask(data.question)) });
    }
  } catch (error) {
    console.error(error);
    postMessage({ type: 'problem', id: data.id, text: 'That did not work. Try again, or use a shorter document.' });
  }
};
