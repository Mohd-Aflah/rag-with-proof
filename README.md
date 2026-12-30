# RAG with Proof

Ask a document a question and get the exact words that answer it, marked on the page they came from. When the evidence is weak, it says so instead of guessing. How often it is right is measured on a public test and shown on the page.

![An answer, marked in the document](docs/pictures/answer.png)

**Live:** https://rag.aflah.xyz/ · **Documentation:** https://rag.aflah.xyz/documentation/ · **Paper:** [docs/PAPER.md](docs/PAPER.md)

| What a stricter setting costs, from 600 questions | Four search methods compared, dark theme | Documentation in the site |
|---|---|---|
| ![What a stricter setting costs, from 600 questions](docs/pictures/accuracy.png) | ![Four search methods compared, dark theme](docs/pictures/search-dark.png) | ![Documentation in the site](docs/pictures/documentation.png) |

## Features

- Opens PDF and text files, which never leave your device
- Searches by keyword and by meaning, merges both lists, then re-ranks them
- Marks the exact quote in the document
- Refuses when the evidence is weak, with a slider that shows what stricter or looser settings cost
- Lists the passages it read and how each was found
- Optional written answers from a free model on your own computer, or from Claude, which is paid. Citations are checked against the document

## Run it

The [live demo](https://rag.aflah.xyz/) needs nothing installed. The first visit downloads about 130 MB of models, which the browser then keeps.

To run it yourself without written answers:

```bash
npx serve .
```

### Written answers

The free way writes full answers with a language model on your own computer. It needs no account and no payment. Install [Node.js 20 or newer](https://nodejs.org) and [Ollama](https://ollama.com), then:

```bash
ollama pull ministral-3:3b
npm install --omit=dev
npm start
```

Then open http://localhost:3000. The page says which AI answers.

[Ministral 3 3B](https://ollama.com/library/ministral-3:3b) is a 3.0 GB download under the Apache 2.0 licence and needs Ollama 0.13.1 or newer. It was chosen as small enough for a laptop with 8 GB of memory, but that has not been tried. Small models are weaker than Claude. How good this one is here has not been measured.

### With Claude, which is paid

You need access to the Claude API.

```bash
npm install --omit=dev
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm start
```

Once a key or sign-in is found, Claude answers and your account is billed. Start the app with `AI=local` to keep to the free model.

### Results

Measured on 600 questions from the SQuAD 2.0 development set. Half have no answer in the text. Every question had to search all 1,204 passages, not only the right article.

| Measure | Result | Likely range (95%) |
|---|---|---|
| Right, when it chose to answer | 83% (177 of 214) | 77% to 87% |
| Answered correctly, when an answer existed | 59% (177 of 300) | 53% to 64% |
| Refused, when no answer existed | 91% (272 of 300) | 87% to 93% |

An answer counts as right when at least half its words match an accepted answer (word F1 of 0.5 or more). 54% of the answerable questions got an exact match.

| Finding the right passage | First | In first 5 |
|---|---|---|
| Keywords only | 77% | 93% |
| Meaning only | 56% | 82% |
| Both merged | 72% | 94% |
| Merged, then re-ranked | **85%** | **97%** |

The strictness and the number of passages allowed to answer were chosen on 300 other questions, from different articles.

## Test it

```bash
npm install --omit=dev
npm test
```

The tests need no API key and no model. They run the real server against stand-ins for Ollama and for the Claude API, so they do not measure how good the written answers are.

To repeat the accuracy measurement, save [dev-v2.0.json](https://rajpurkar.github.io/SQuAD-explorer/) in a `data` folder, then run `npm install` and `npm run measure`. It takes about 15 minutes on a laptop.

## How it works

![Architecture of RAG with Proof](docs/architecture.svg)

1. **Split.** Pages are cut between sentences into overlapping passages of about 60 words.
2. **Search.** BM25 finds matching words and a small embedding model finds similar meaning. The two lists are merged by rank.
3. **Re-rank.** A cross-encoder reads the question beside each of the 20 best passages.
4. **Quote.** A reading model picks the exact words, and scores them against "there is no answer here". That margin is the evidence score.
5. **Decide.** Below the threshold, it refuses.

The search, merging, scoring and refusal code is written from scratch in `src/rag.js`.

## Limits

- It misses 4 in 10 answerable questions at the default setting. It is tuned to refuse rather than guess
- The answer is always a quote, so it cannot add up figures, compare pages or answer yes or no
- It can misread a rule. Asked who approves purchases over ₹2,00,000 in the sample, it quotes the department heads, who approve up to that amount. The right answer is the finance director
- The reading model was trained on SQuAD questions from other articles, so your own documents may score lower than this test
- English only. PDFs up to 25 MB and 150 pages, and scans need text recognition first
- Written answers have not been measured. They were tried only with stand-ins, not with a real local model or a real API key
- Small local models are weaker than Claude, need a few GB of memory and can take minutes for one answer
- Written answers from Claude send the question and five passages to Anthropic's API
- The default Claude model, Claude Opus 5.6, needs 30-day data retention on the API account
- The local server is for one person on one computer. It has no login

## Documentation

| Page | What it answers |
|---|---|
| [Overview](https://rag.aflah.xyz/documentation/overview/) | What it does, and the five steps from a question to a marked quote. |
| [Run it](https://rag.aflah.xyz/documentation/run/) | Use it in the browser, or on your own computer with written answers. The measured results are here too. |
| [Method](https://rag.aflah.xyz/documentation/method/) | How the evidence score works and how the settings were chosen without looking at the test questions. |
| [Code and tests](https://rag.aflah.xyz/documentation/code/) | Where everything is, how to test it and how to repeat the measurement. |
| [Privacy and limits](https://rag.aflah.xyz/documentation/limits/) | What leaves your device, and what the tool cannot do. |
| [Research paper](https://rag.aflah.xyz/documentation/paper/) | Question, method, data, results, failures and references. |

The pages are built from this file and [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md) by `node site/build.mjs`, and the tests fail when they are out of date.

## Credits

- Typeface [Public Sans](https://github.com/uswds/public-sans), SIL Open Font Licence, and icons from [Phosphor](https://phosphoricons.com), MIT
- Embeddings: [all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2), Apache 2.0
- Re-ranker: [ms-marco-MiniLM-L-6-v2](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2), Apache 2.0
- Reader: [tinyroberta-squad2](https://huggingface.co/deepset/tinyroberta-squad2) by deepset, CC BY 4.0
- Free local model: [Ollama](https://github.com/ollama/ollama), MIT Licence, with [Ministral 3 3B](https://ollama.com/library/ministral-3:3b) by Mistral AI, Apache 2.0. Neither is included here
- Test data: [SQuAD 2.0](https://rajpurkar.github.io/SQuAD-explorer/), Rajpurkar et al. 2018, CC BY-SA 4.0. Only scores are stored here, not its text
- [Transformers.js](https://github.com/huggingface/transformers.js) and [PDF.js](https://github.com/mozilla/pdf.js), Apache 2.0, and the [Anthropic SDK](https://github.com/anthropics/anthropic-sdk-typescript), MIT
- The sample handbook and its company are invented

## Support

Questions or bugs: [support@aflah.xyz](mailto:support@aflah.xyz)

## Licence and copyright

Copyright © 2026 Mohammed Aflah ([aflah.xyz](https://aflah.xyz)). Released under the [MIT Licence](LICENSE). Third-party parts keep their own licences.
