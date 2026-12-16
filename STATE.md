# State

Handoff note for the next agent. Facts only.

## Current build

- Live: https://ryadlagdim.github.io/manga-arabic-translator/ - `index.html` in this repo, single file, no build step.
- Version in the page: `v35.20261216.1425` (258,752 bytes, sha256 733f7efe...). The string is in `index.html` (`var BUILD`), the app shows it in the header chip.
- THERE IS NO SOURCE TREE IN THIS REPO. Only `index.html` (the built bundle), `README.md`, `STATE.md`, `.nojekyll`, `worker/worker.js`. Every change is a surgical patch to `index.html` itself.
- Deploy route: the browser (cloud browser, config-c is signed in to GitHub) fetches the live page, applies a gzipped JSON payload of line-based edits built locally, uploads it through the repo's Upload files form, then commits. Verify the commit and the live page by sha256 against the local file. A workspace file cannot be pushed into the browser, so never try to upload a locally built file directly.
- `worker/worker.js` in this repo is STALE: the deployed Worker also serves `/text` (vision read of one balloon crop) which this copy does not have. The deployed Worker translates into Arabic only.

## Build history, with the hash of the deployed file

| version | sha256 (first 12) | what changed |
| --- | --- | --- |
| v28 | 29f05b8e | previous agent's build: fill fix, subtitle fix |
| v29 | 68c58b0f | reader opens on page 1 (LTR default, was RTL so it read backwards); PDF export composites one page at a time, includes untranslated pages as source, names the file by language |
| v30 | 6bae2b6f | French output language (RTL and Arabic fonts only for Arabic) |
| v31 | 8f5981b0 | Arabic keeps its old cache keys; only French gets new ones |
| v32 | c325d482 | balloon finder: runtime tag no longer trusted once dead, 45 s model download, one retry, download paid outside the page budget, visible weak-reader bar with retry, import proxy retries once |
| v33 | 19c856ca | one failed page no longer condemns the session to the weak reader; bar clears when the finder loads |
| v34 | 166cc560 | a block is fully replaced or left in English: coverage check before the erase, never a fragment on top of English |
| v35 | 733f7efe | the detector is only marked down for failures of the finder itself, not for any message containing "model" |

## Design decisions, argued and settled with the user

1. The local detector keeps the boxes. The model never decides geometry.
2. The model reads only balloons the local OCR could not read, and only answers about that balloon's crop.
3. Vision is only used for a balloon with no reading at all, or one whose reading was refused.
4. Agreement guard: two independent asks per balloon; the answer is used only if the two agree. Invented text is refused, never painted.
5. Narration panels, captions drawn on the artwork, and sound effects stay in English. No scrim, no plate, no patch on the drawing, ever.
6. The image proxy allowlist stays closed (an open proxy is an SSRF hole on the user's Cloudflare account). Chapters from other sites are imported as page files.
7. Never paint over artwork: the fill is the balloon's own paper colour, the Arabic is clipped to the paper, and a box that is mostly drawing is left in English instead.
8. Fill order: erase the English to its own box (dilated 3 px, paper colour, opaque), then draw the Arabic.
9. Audit: compare source against render inside the block's text box, lettering of either polarity, skipping pixels covered by Arabic ink. Never report zero from a measurement not validated against a known-bad case.
10. Measurement trap: a chapter reopened from the on-device cache shows the Arabic but does not re-run the paint code, so `window.__ovStats` stays empty. Clear the app's cache (reader menu) and re-run cold before believing a zero.
11. A block is either fully replaced or left in English. The fitted translation must fill at least 30% of the replaced box area and 40% of its height, or nothing is erased and the English stays. Checked before the irreversible fill.
12. The balloon finder is optional but its absence must be visible: a bar says the weaker reader is running and offers a retry. A page that fell back must never be reported as a clean done.

## Measured numbers (live site, cold, real detector on every page)

| chapter | build | pages | balloons drawn / blocks | pages with English | audit leaks |
| --- | --- | --- | --- | --- | --- |
| Solo Leveling ch1, webtoon, URL import | v28 | 63 | 76 / 80 | 3 | 4 |
| Solo Leveling ch1 | v34 | 63 | 74 / 79 | 4 | 4 |
| Tower of God s1 ep1, webtoon, URL import | v33 | 8 | 4 / 11 | - | 3 |
| Tower of God s1 ep1 | v34 | 8 | 1 / 9 | - | 0 |

The v34 rule costs about 2 balloons and one page of English on Solo Leveling; it removed every leak on Tower of God. It does NOT fix the remaining Solo Leveling leaks, which come from the erase not covering the lettering, not from fragment size.

Earlier builds on the same chapters: webtoon v25 6 pages with English, v27 14, v28 3; manhua v25 9, v26 10, v28 4; manga v25 28, v26 28, v28 10. The manhua and black-and-white chapters were imported from local page files that did NOT transfer to this agent, so they cannot be re-measured without the files or a URL that serves them as images.

## Open items

- French is deployed (v30/v31) but never looked at: no French page or French PDF has been rendered and inspected. RTL must not apply to French and a long French sentence must fit its bubble.
- The remaining Solo Leveling leaks (erase coverage) are unfixed and counted by the audit.
- The per-series glossary exists in code (`loadGlossary`/`saveGlossary`/`glossaryMark`/`glossaryUnmark`, a Names panel in Settings) but has never been verified end to end.
- PDF export is verified (v29): 63 pages, reading order, 4.9 MB, opened and inspected.

## Roadmap, in the order the user asked for

1. PDF export - done and verified (v29).
2. Output language: Arabic default, French second - built (v30/v31), not yet visually verified.
3. Per-series glossary - code exists, unverified.
4. Page-level model: one call returning all balloons of a page in reading order. Not built. It needs a new endpoint on the Worker; the Cloudflare dashboard is reachable and signed in on config-h, so it can be deployed. Assessment already sent to the main agent: it should be a second pass after the detector, with the detector's balloon count as the expected answer, falling back to the per-balloon path when the count differs or the call fails.
