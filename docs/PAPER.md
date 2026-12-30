# Quote or refuse: question answering over a document with three small models in the browser

Mohammed Aflah, 2026. Technical report, not peer reviewed.

## Abstract

A tool that answers questions about a document should show where the answer stands and should say when there is none. This report describes such a tool. It runs in the browser with three small open models, finds passages by keyword and by meaning, orders them again, and returns an exact quote or a refusal. It was measured on 600 questions of the SQuAD 2.0 development set, half of them without an answer, with 1,204 passages to search for every question. Settings were chosen on 300 other questions from other articles. When the tool answered, it was right in 82.7% of cases (95% range 77.1% to 87.2%). It answered 59.0% of the answerable questions correctly and refused 90.7% of the others. The right passage came first for 84.8% of the questions, against 77.0% with keywords alone. Merging the two searches without the new ordering was not better than keywords for the first place. The tool can also have longer answers written by a language model, with quotes that a program checks. That check was tested on planted mistakes: it left out every changed quote and figure, but no sentence whose meaning did not fit its true quote. The quality of written answers from a real model was not measured.

## Introduction

Systems that search a text and then let a language model write the answer are widely used [1]. Two questions remain for the reader. Does the document really say this? And what happens when it says nothing about the question?

The tool described here takes a strict position on both. Its normal answer is a piece of the document, marked at its place. When the evidence is weak it refuses. Everything runs on the reader's own device, so the document is not sent anywhere.

This report asks:

1. How often is such a quote right, and how often does the tool refuse when it should?
2. What does each part of the search add?
3. What does a check of quotes in written answers find, and what does it miss?

All models and all main ideas come from others. The project adds its own code for search, merging, scoring and refusal, a measurement of the whole chain at once, and a page on which the reader can move the limit for refusal.

## Related work

**Search.** BM25 scores passages by the words they share with the question, giving rare words more weight [2]. Sentence-BERT made it practical to compare texts by meaning with one vector for each text [3]. MiniLM is a way to train small and fast models of this kind [4]. Reciprocal rank fusion merges two ranked lists by position only [5]. Reading question and passage together gives a better order but costs more, so it is used on a few candidates [6]. BEIR showed that BM25 is a strong baseline when search models meet new kinds of text [7].

**Reading and refusing.** SQuAD 2.0 added questions that look answerable but are not, so that a system must know when to be silent [8]. The reader used here is a small relative of RoBERTa [9] trained on that data. Refusing when the score is low is known as selective classification [10]: fewer answers against fewer errors.

**Written answers with sources.** Gao et al. measured whether the passages cited in a generated text support its statements [11]. The check here is much weaker. It only looks whether the quoted words exist.

## Data

| Part | Size |
|---|---|
| Articles from Wikipedia | 35 |
| Passages searched for each question | 1,204 |
| Questions for choosing the settings | 300, half without an answer |
| Questions for the test | 600, half without an answer |

The data is the development set of SQuAD 2.0 [8], licence CC BY-SA 4.0. The articles are split in two halves, and the tuning and test questions come from different halves. Questions were drawn with a fixed random start. The repository holds only scores and no text of the data set.

Two things make this test easier or harder than real use. The questions were written by people who were looking at the passage, so they often share its words, which helps the keyword search. On the other hand, each question had to search the passages of all 35 articles and not only the right one.

For the check of written answers, an invented staff handbook of five pages is used. It is part of the project and gives 10 passages with 52 sentences.

## Method

1. **Split.** Pages are cut between sentences into passages of about 60 words that overlap by one sentence. In the measurement, the paragraphs of SQuAD are used as passages.
2. **Search.** BM25 with the constants 1.2 and 0.75 gives 20 passages. The model all-MiniLM-L6-v2 gives 20 more by likeness of meaning.
3. **Merge.** Each passage gets 1 / (60 + place) from each list. The 20 best sums are kept.
4. **Order again.** The model ms-marco-MiniLM-L-6-v2 reads the question beside each of the 20 passages.
5. **Quote.** The model tinyroberta-squad2 gives each word a score for starting and for ending the answer, and a score for "no answer". The best quote has at most 30 parts of words. Its evidence is its score minus the score for "no answer".
6. **Decide.** Below a limit of 7.75, the tool refuses.

The limit and the number of passages that may compete were chosen on the 300 tuning questions. Every limit from -15 to 15 in steps of 0.25 was tried with 1, 3 and 5 passages. The measure was the average of right answers among the answerable questions and refusals among the others. It was 0.833 with one passage, 0.817 with three and 0.807 with five. One passage was used from then on.

**Written answers.** This part is optional and runs through a small server on the reader's computer. With the free local model, Ministral 3 by default [12], each sentence must name a passage and copy its words. The program leaves a sentence out when the quote is not in that passage, apart from spaces, or when the sentence holds a figure that the quote does not. With Claude, a paid model, the citations of that service are used, and those whose words are not in the passage are removed.

## Experiments

**Answers.** An answer counts as right when the shared words of answer and accepted answer reach an F1 score of 0.5. F1 is the balance between "how much of the answer is wanted" and "how much of the wanted text is there". Exact matches are counted too. Ranges are 95% ranges by the method of Wilson [13]. They treat the questions as independent, although many come from the same article, so the true uncertainty is somewhat larger.

**Baselines.** The baseline for refusal is the same tool when it always answers. The baseline for search is BM25 alone.

**Quote check.** `research/check.mjs` takes each sentence of the handbook as its own quote, plants one mistake by rule, and runs the real server code as if a local model had sent it. The kinds of mistake were chosen by hand, so the counts show behaviour and not how often a model fails.

## Results

**Answers on 600 test questions, by limit for refusal**

| Limit | Right, when it answered | Right, of the answerable | Refused, of the others |
|---|---|---|---|
| Always answers | 39.8% (36.0 to 43.8) | 79.7% (74.8 to 83.8) | 0.0% (0.0 to 1.3) |
| 0 | 74.0% (68.7 to 78.8) | 71.3% (66.0 to 76.2) | 83.0% (78.3 to 86.8) |
| 5 | 79.7% (74.2 to 84.2) | 65.3% (59.8 to 70.5) | 88.0% (83.8 to 91.2) |
| **7.75, chosen before** | **82.7% (77.1 to 87.2)** | **59.0% (53.4 to 64.4)** | **90.7% (86.8 to 93.5)** |
| 10 | 85.8% (80.0 to 90.1) | 52.3% (46.7 to 57.9) | 93.3% (89.9 to 95.6) |
| 12.5 | 89.8% (83.1 to 94.1) | 35.3% (30.1 to 40.9) | 97.0% (94.4 to 98.4) |

At the chosen limit the tool gave 214 answers, and 177 were right. Of the 37 wrong ones, 28 were answers to questions without an answer and 9 were wrong quotes. An exact match was reached for 162 of the 300 answerable questions. The other rows come from the recorded scores of the same questions. They were worked out afterwards and were not used to choose anything.

**Finding the passage, 600 test questions**

| Search | In first place | Among the first five |
|---|---|---|
| Keywords only | 77.0% (73.5 to 80.2) | 92.8% (90.5 to 94.6) |
| Meaning only | 55.7% (51.7 to 59.6) | 82.3% (79.1 to 85.2) |
| Both merged | 72.3% (68.6 to 75.8) | 94.0% (91.8 to 95.6) |
| Merged, then ordered again | 84.8% (81.7 to 87.5) | 97.2% (95.5 to 98.2) |

**Check of written sentences, made-up material**

| Planted mistake | Sentences | Left out | Shown |
|---|---|---|---|
| None | 52 | 0 | 52 |
| Figure changed in the sentence | 24 | 24 | 0 |
| Figure changed in quote and sentence | 24 | 24 | 0 |
| One word of the quote changed | 52 | 52 | 0 |
| Passage number that does not exist | 52 | 52 | 0 |
| Number of a passage on another page | 52 | 52 | 0 |
| No quote | 52 | 52 | 0 |
| True quote in capital letters | 52 | 52 | 0 |
| Meaning turned round, true quote | 52 | 0 | 52 |
| Sentence about something else, true quote | 52 | 0 | 52 |

**Not measured:** written answers of any real model, documents of users, scanned files, languages other than English, and speed on different devices.

## Discussion

Refusal is what makes the tool usable. Without it, six of ten answers would be wrong on this mixture of questions. With it, about one of six is wrong. The price is high: two of five answerable questions get no right answer. A reader who can check quotes quickly may prefer a lower limit, and the page offers a slider for this. The share of right answers also depends on the mixture. With fewer unanswerable questions it would be higher.

Most of the wrong answers come from questions without an answer. These questions were written to look answerable, so this is the hard case.

The second table holds a small surprise. Search by meaning is often presented as the better method. Here it was clearly worse than keywords, and adding it did not help the first place. Among the first five, the merged list was at best slightly better, and the ranges overlap. The gain came from reading the question and passage together. The way SQuAD questions were written favours keywords, so this result should not be carried over to questions in the reader's own words.

A known failure shows the limit of quoting. Asked who approves purchases above a certain sum in the handbook, the tool quotes the department heads, who approve up to that sum. The quote exists, and the answer is wrong.

The same holds for written answers. The check makes sure that a quote exists and that figures match. It cannot see whether the sentence follows from the quote. It is also strict where it need not be: a true quote with different capital letters is refused.

## Limits

- The reader was trained on questions of the same data set from other articles. On other documents the results may be lower.
- The settings were chosen with an equal share of answerable and unanswerable questions.
- The page cuts documents in its own way, while the measurement used ready paragraphs.
- The tool cannot add up figures, compare pages or answer with yes or no.
- The number of test questions is moderate, and the ranges are several points wide.
- The parts for written answers have been run only against stand-ins, with 38 automatic tests in the whole project.

## Ethics and safe use

An answer with a quote can still be wrong. For contracts, health or money the reader should read the passage around the quote. A refusal does not prove that the document is silent.

The document and the questions stay in the browser. The models are downloaded from a public site at the first visit. Written answers from the paid service send the question and five passages to it. The local model sends nothing. The handbook, its company and its people are invented.

## Reproducing this work

The small checks need Node.js 22 or newer, no model and no network:

```
npm install --omit=dev
npm test
node research/check.mjs
```

The last command reads the recorded scores in `eval/results.json` and writes `research/results.json`, with all ranges and the counts of planted mistakes.

To repeat the main measurement, save the file dev-v2.0.json of SQuAD in a folder `data`, then run `npm install` and `npm run measure`. The README gives about 15 minutes on a laptop. The models are fixed to exact versions in `src/models.js`.

## References

1. P. Lewis, E. Perez, A. Piktus, and others. Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks. 2020. https://arxiv.org/abs/2005.11401
2. S. Robertson, H. Zaragoza. The Probabilistic Relevance Framework: BM25 and Beyond. Foundations and Trends in Information Retrieval 4(1-2), 2009. https://doi.org/10.1561/1500000019
3. N. Reimers, I. Gurevych. Sentence-BERT: Sentence Embeddings using Siamese BERT-Networks. 2019. https://arxiv.org/abs/1908.10084
4. W. Wang, F. Wei, L. Dong, H. Bao, N. Yang, M. Zhou. MiniLM: Deep Self-Attention Distillation for Task-Agnostic Compression of Pre-Trained Transformers. 2020. https://arxiv.org/abs/2002.10957
5. G. V. Cormack, C. L. A. Clarke, S. Buettcher. Reciprocal rank fusion outperforms condorcet and individual rank learning methods. ACM SIGIR Conference, 758-759, 2009. https://doi.org/10.1145/1571941.1572114
6. R. Nogueira, K. Cho. Passage Re-ranking with BERT. 2019. https://arxiv.org/abs/1901.04085
7. N. Thakur, N. Reimers, A. Rückle, A. Srivastava, I. Gurevych. BEIR: A Heterogenous Benchmark for Zero-shot Evaluation of Information Retrieval Models. 2021. https://arxiv.org/abs/2104.08663
8. P. Rajpurkar, R. Jia, P. Liang. Know What You Don't Know: Unanswerable Questions for SQuAD. 2018. https://arxiv.org/abs/1806.03822
9. Y. Liu, M. Ott, N. Goyal, and others. RoBERTa: A Robustly Optimized BERT Pretraining Approach. 2019. https://arxiv.org/abs/1907.11692
10. Y. Geifman, R. El-Yaniv. Selective Classification for Deep Neural Networks. 2017. https://arxiv.org/abs/1705.08500
11. T. Gao, H. Yen, J. Yu, D. Chen. Enabling Large Language Models to Generate Text with Citations. 2023. https://arxiv.org/abs/2305.14627
12. A. H. Liu, K. Khandelwal, S. Subramanian, and others. Ministral 3. 2026. https://arxiv.org/abs/2601.08584
13. E. B. Wilson. Probable Inference, the Law of Succession, and Statistical Inference. Journal of the American Statistical Association 22(158), 209-212, 1927. https://doi.org/10.1080/01621459.1927.10502953
