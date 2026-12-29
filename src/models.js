// The three small open models. Works with Transformers.js in a browser or in Node.
// Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import { bestQuote } from './rag.js';

export const NAMES = {
  meaning: 'Xenova/all-MiniLM-L6-v2',
  ranker: 'Xenova/ms-marco-MiniLM-L-6-v2',
  reader: 'onnx-community/tinyroberta-squad2-ONNX',
};

/** Exact model versions, so the page always matches the measured results. */
const VERSIONS = {
  meaning: '751bff37182d3f1213fa05d7196b954e230abad9',
  ranker: 'a09144355adeed5f58c8ed011d209bf8ee5a1fec',
  reader: '7c9f69b7e6228375169a4553bcfa6639152e3a69',
};

export async function loadModels(lib, onProgress = () => {}) {
  const options = (name) => ({ dtype: 'q8', progress_callback: onProgress, revision: VERSIONS[name] });
  const [embed, rankWords, rankModel, readWords, readModel] = await Promise.all([
    lib.pipeline('feature-extraction', NAMES.meaning, options('meaning')),
    lib.AutoTokenizer.from_pretrained(NAMES.ranker, options('ranker')),
    lib.AutoModelForSequenceClassification.from_pretrained(NAMES.ranker, options('ranker')),
    lib.AutoTokenizer.from_pretrained(NAMES.reader, options('reader')),
    lib.AutoModelForQuestionAnswering.from_pretrained(NAMES.reader, options('reader')),
  ]);

  return {
    /** One vector of length 1 for each text. */
    async vectors(texts, onDone = () => {}) {
      const out = [];
      for (let i = 0; i < texts.length; i += 16) {
        const batch = await embed(texts.slice(i, i + 16), { pooling: 'mean', normalize: true });
        for (let j = 0; j < batch.dims[0]; j++) {
          out.push(batch.data.slice(j * batch.dims[1], (j + 1) * batch.dims[1]));
        }
        free({ batch });
        onDone(out.length);
      }
      return out;
    },

    /** How well each passage fits the question. Higher is better. */
    async rank(question, passages) {
      const scores = [];
      for (const passage of passages) {
        const input = rankWords(question, { text_pair: passage, truncation: true });
        const output = await rankModel(input);
        scores.push(output.logits.data[0]);
        free(input, output);
      }
      return scores;
    },

    /** The best quote in one passage, with its position and its margin over "no answer". */
    async read(question, passage) {
      const input = readWords(question, { text_pair: passage, truncation: true });
      const output = await readModel(input);
      const ids = Array.from(input.input_ids.data, Number);
      const quote = bestQuote(output.start_logits.data, output.end_logits.data, locate(readWords, ids, passage));
      free(input, output);
      if (!quote) return quote;
      const from = passage.slice(quote.from).search(/\S/);
      return { ...quote, from: quote.from + Math.max(from, 0) };
    },
  };
}

/** Gives a model's memory back at once instead of waiting for the browser to do it. */
function free(...groups) {
  for (const tensor of groups.flatMap(Object.values)) tensor.dispose?.();
}

/** Finds where each token of the passage sits in the original text. */
function locate(tokenizer, ids, passage) {
  const offsets = ids.map(() => null);
  const end = tokenizer.sep_token_id;
  let i = ids.indexOf(end) + 1;
  while (ids[i] === end) i++;
  let at = 0;
  for (; i < ids.length && ids[i] !== end; i++) {
    const piece = tokenizer.decode([ids[i]], { clean_up_tokenization_spaces: false }).trim();
    if (!piece || piece.includes('\uFFFD')) continue; // part of a character: joined to its neighbours below
    const found = passage.indexOf(piece, at);
    if (found < 0 || found > at + 12) continue;
    offsets[i] = [found, found + piece.length];
    at = found + piece.length;
  }
  for (let k = 1; k < offsets.length - 1; k++) {
    if (!offsets[k] && offsets[k - 1] && ids[k] !== end) offsets[k] = [offsets[k - 1][1], offsets[k - 1][1]];
  }
  return offsets;
}
