// Turns the chosen file into pages of text. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
const PDF = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/';
export const LIMITS = { bytes: 25e6, pages: 150 };

export class FileProblem extends Error {}

export async function readFile(file) {
  if (file.size > LIMITS.bytes) throw new FileProblem('That file is larger than 25 MB. Choose a smaller one.');
  const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  const pages = isPdf ? await readPdf(await file.arrayBuffer()) : toPages(await file.text());
  if (!pages.some((p) => p.trim())) {
    throw new FileProblem('No text was found. This may be a scan. Run text recognition (OCR) on it first.');
  }
  return pages;
}

async function readPdf(data) {
  const pdfjs = await import(PDF + 'build/pdf.min.mjs');
  // A worker cannot start from another site, so it is loaded as a local copy.
  const code = await (await fetch(PDF + 'build/pdf.worker.min.mjs')).blob();
  const address = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  pdfjs.GlobalWorkerOptions.workerSrc = address;
  try {
    const pdf = await pdfjs.getDocument({ data, cMapUrl: PDF + 'cmaps/', standardFontDataUrl: PDF + 'standard_fonts/' })
      .promise;
    if (pdf.numPages > LIMITS.pages)
      throw new FileProblem(`That PDF has ${pdf.numPages} pages. The limit is ${LIMITS.pages}.`);
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      pages.push(
        items
          .map((x) => x.str + (x.hasEOL ? '\n' : ''))
          .join('')
          .replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2'),
      );
    }
    return pages;
  } catch (error) {
    if (error instanceof FileProblem) throw error;
    if (error?.name === 'PasswordException')
      throw new FileProblem('That PDF is locked with a password. Remove it and try again.');
    throw new FileProblem('That PDF could not be read. It may be damaged.');
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** Plain text has no pages, so it is cut at blank lines into parts of about 400 words. */
export function toPages(text) {
  const pages = [''];
  for (const block of text.split(/\n\s*\n/)) {
    if (!block.trim()) continue; // a blank line at the end of the file would start an empty page
    if (pages.at(-1) && (pages.at(-1) + block).split(/\s+/).length > 400) pages.push('');
    pages[pages.length - 1] += block + '\n\n';
  }
  if (pages.length > LIMITS.pages) throw new FileProblem('That text is too long. The limit is about 60,000 words.');
  return pages.map((p) => p.trim());
}
