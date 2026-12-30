# RAG with Proof: documentation

## Files

| File | Purpose |
|---|---|
| `src/rag.js` | Splitting, both searches, merging, picking the quote, refusing |
| `src/library.js` | One open document, from question to evidence |
| `src/models.js` | The three models, at fixed versions |
| `src/worker.js` | Runs the models away from the page |
| `src/reader.js` | Reads PDF and text files |
| `src/score.js` | Marks answers by the SQuAD rules |
| `src/app.js` | The page |
| `site/` | Menu, address and chapters of the site, and `build.mjs`, which writes the documentation pages |
| `docs/PAPER.md` | The research paper: question, method, data, results, limits and references |
| `server/server.js` | Optional local server for written answers |
| `server/writer.js` | Asks for a written answer and checks its quotes |
| `server/local.js` | Talks to the local model, checks its replies, and chooses between it and Claude |
| `standin/` | A stand-in for Ollama, used by the tests |
| `test/` | Tests |
| `eval/` | The measurement and its results |
| `research/` | Other limits for refusal from the recorded scores, and planted mistakes for the quote check (`check.mjs`), with results |

## Settings

For the local server only.

| Variable | Meaning | Default |
|---|---|---|
| `AI` | `local` or `claude`. Without it, the local model answers when Claude has no key or sign-in and Ollama is running | none |
| `LOCAL_MODEL` | Local model to use, by its name in the [Ollama library](https://ollama.com/library) | `ministral-3:3b` |
| `LOCAL_CONTEXT` | How much text the local model can hold, in tokens (parts of words). More needs more memory | `8192` |
| `ANTHROPIC_API_KEY` | Your API key, if you do not use `ant auth login` | none |
| `MODEL` | Claude model to use | `claude-opus-5-6` |
| `PORT` | Port to listen on | `3000` |

In Bash, write a setting before the command: `AI=local npm start`. In PowerShell, use `$env:AI = 'local'; npm start`.

## The local model

`server/local.js` talks to [Ollama](https://docs.ollama.com/api) at `http://127.0.0.1:11434`, on the same computer. Your question and passages are sent nowhere else.

- Ollama is given the form that the reply must have. The program checks each reply against that form again, asks once more when it does not fit, and then gives up with a message
- A reply that was cut off, or that stopped before its last line, is not shown as complete
- Text that is too long is refused, not shortened without a word. An older Ollama may not know this setting
- Models that run on Ollama's own servers are refused, because your text would leave the computer
- Stopping or closing the page ends the request to Ollama

These paths were tested only against `standin/ollama.js`, a small stand-in that holds no model. The app has not yet been run with a real Ollama, and the quality of the replies has not been measured.

## Requests

| Address | Send | Get back |
|---|---|---|
| `GET /api/ai` | nothing | `kind` (`local` or `claude`), `model`, and `problem` when something is missing |
| `POST /api/write` | `question` and up to ten `passages` | `parts` with their citations. The local model also gives `found` and `dropped` |

## Evidence score

The reading model gives every word a score for starting and for ending the answer, and one score for "no answer". The evidence is the best quote's score minus the "no answer" score. It is a raw model score, not a probability.

## Choosing the settings

The 35 test articles are split in two. On 300 questions from one half, every threshold from -15 to 15 was tried with 1, 3 and 5 competing passages. The winner had the best average of right answers and right refusals: one passage and a threshold of 7.75. The results come from 600 questions in the other half.

The measurement uses SQuAD's own paragraphs as passages. The page cuts your document into its own passages, so the setting is a good starting point and not a guarantee.

## Checked citations

Claude gets the five passages as separate documents with citations on. The local model gets them numbered, and must name a passage and copy its words for each sentence. A citation is kept only if its words really appear in the passage it names. A sentence of the local model is left out, and counted on the page, when its quote is not in the passage or when it holds a figure that the quote does not. A checked citation shows that the words exist, not that they support the claim.

## Privacy

The page downloads its models from Hugging Face and its libraries from jsDelivr. Your document and questions are processed in the browser. Only written answers from Claude, which the live demo does not offer, send text elsewhere. The free local model answers on your computer.

## Support

support@aflah.xyz

Copyright © 2026 Mohammed Aflah
