# Changelog

All notable changes to this project are listed here. The form follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

The project has no numbered releases yet. Earlier changes are listed by the date of their commit, taken from `git log`.

## [Unreleased]

### Fixed

- Written answers from the local model: a sentence is left out when its quote is cut out of a larger figure. Before, the quote "500 a night" was found in "₹7,500 a night", so a sentence about ₹500 was shown with it as proof. A quote may no longer begin or end inside a figure of the passage.
- Text files: a blank line at the end of a file no longer adds an empty last page. This happened when the last part held 400 words or more.

### Added

- Tests for the search, the merging, the choice of a quote and the reading of text files at their limits.
- Tests for the marking and the likely range, and a test that holds the numbers in the README to `eval/results.json`.
- Tests for the limits of a request, for requests from another host or another site, for a cut-off answer and trouble at the model service, and for what Claude is sent.
- `CHANGELOG.md`, `CONTRIBUTING.md` and `SECURITY.md`.

## 2026-12-31

### Added

- Full answers for free with a local model, with checked quotes (`c108719`).
- A research paper about this project, linked from the documentation (`9366e87`).

### Changed

- The project has its own look and new pictures (`6d3b42a`).

## 2026-12-30

### Changed

- The site is rebuilt as a tool with its documentation inside (`0640bc2`).
- Generated documentation pages are left out of the search for repeated code (`21de4b7`).

## 2026-12-29

### Added

- RAG with Proof: quoted answers, refusals and measured accuracy (`07746e7`).
- The project's own address, with a `CNAME` file and links to it (`36f3eb3`, `83dcc42`).

### Changed

- Three checks are written more clearly, and test packages are installed without running their scripts (`e70944e`).
