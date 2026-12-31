# Contributing

Thank you for helping. This page lists the commands that are used to work on this project.

## Set up

You need [Node.js 20 or newer](https://nodejs.org). The tests on GitHub run on Node.js 22.

```bash
npm ci --ignore-scripts
```

This installs the exact packages in `package-lock.json`. `npm install` works too.

## Test

```bash
npm test
```

The tests use stand-ins for Ollama and for the Claude API. They need no model, no API key and no internet. A new test must keep to that: never call a real model.

## Documentation pages

The pages in `documentation/` are built from `README.md` and `docs/`. After a change to those files, build the pages again and commit them:

```bash
npm run site
```

To see whether the pages are up to date without writing anything:

```bash
npm run site -- --check
```

GitHub runs this check and the tests on every push and pull request.

## The measurements

```bash
node research/check.mjs
```

This works out other limits for refusal from the rows in `eval/results.json`, plants mistakes in written answers, and writes `research/results.json`. It needs no model and no internet. Run it after a change to `server/writer.js`, `src/score.js` or `src/rag.js`. If the file changes, the numbers in `docs/PAPER.md` must change with it.

The accuracy measurement itself needs the SQuAD data and the three models. The README says how to repeat it under "Test it". A test fails when the numbers in the README no longer match `eval/results.json`.

## Style

- There is no lint command and no formatter setting. Write as the code around your change does: single quotes, semicolons and two spaces.
- Plain words and short sentences, in the code comments and in the documentation.
- The live site is made of `index.html`, `src/`, `kit/`, `documentation/` and `eval/results.json`. Take extra care with them.

## Pull requests

- Keep one change to one pull request.
- For a defect, add a test that fails without your change.
- Add a line to `CHANGELOG.md` under "Unreleased".

For a security problem, do not open a public issue. See [SECURITY.md](SECURITY.md).
