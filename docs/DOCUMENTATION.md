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
| `server/` | Optional local server for written answers |
| `eval/` | The measurement and its results |

## Evidence score

The reading model gives every word a score for starting and for ending the answer, and one score for "no answer". The evidence is the best quote's score minus the "no answer" score. It is a raw model score, not a probability.

## Choosing the settings

The 35 test articles are split in two. On 300 questions from one half, every threshold from -15 to 15 was tried with 1, 3 and 5 competing passages. The winner had the best average of right answers and right refusals: one passage and a threshold of 7.75. The results come from 600 questions in the other half.

The measurement uses SQuAD's own paragraphs as passages. The page cuts your document into its own passages, so the setting is a good starting point and not a guarantee.

## Checked citations

The local server sends Claude the five passages as separate documents with citations on. A citation is kept only if its words really appear in the passage it names. A checked citation shows that the words exist, not that they support the claim.

## Privacy

The page downloads its models from Hugging Face and its libraries from jsDelivr. Your document and questions are processed in the browser. Only the written answers, which the live demo does not offer, send text elsewhere.

## Support

support@aflah.xyz

Copyright © 2026 Mohammed Aflah
