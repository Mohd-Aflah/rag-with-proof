// One open document: index it, then ask it questions. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import { KeywordIndex, meaningSearch, merge, splitPage } from './rag.js';

export const READ = 5; // how many passages are read closely for each question

export class Library {
  static async open(models, pages, onProgress = () => {}) {
    const library = new Library();
    library.models = models;
    library.passages = pages.flatMap((text, i) => splitPage(text, i + 1));
    if (!library.passages.length) throw new Error('No text');
    const texts = library.passages.map((p) => p.text);
    library.keywords = new KeywordIndex(texts);
    library.vectors = await models.vectors(texts, (done) => onProgress(done, texts.length));
    return library;
  }

  /** Finds the best passages, reads them closely and returns a quote from each. */
  async ask(question) {
    const [vector] = await this.models.vectors([question]);
    const byKeyword = this.keywords.search(question);
    const byMeaning = meaningSearch(this.vectors, vector);
    const found = merge([byKeyword, byMeaning]);
    const fit = await this.models.rank(
      question,
      found.map((id) => this.passages[id].text),
    );
    const best = found
      .map((id, i) => ({ id, fit: fit[i] }))
      .sort((a, b) => b.fit - a.fit)
      .slice(0, READ);

    const evidence = [];
    for (const { id } of best) {
      const passage = this.passages[id];
      const quote = await this.models.read(question, passage.text);
      evidence.push({
        ...passage,
        keywordPlace: byKeyword.indexOf(id) + 1,
        meaningPlace: byMeaning.indexOf(id) + 1,
        quote,
      });
    }
    return { evidence };
  }
}
