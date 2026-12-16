# State

Handoff note for the next agent. Facts only.

## Current build

- Live: https://ryadlagdim.github.io/manga-arabic-translator/ - `index.html` in this repo, single file, no build step at runtime.
- Version in the page: `v28.20261216.1126` (247,851 bytes, sha256 29f05b8e...). The version string is in `index.html` (`var BUILD`), the app shows it in the header chip.
- Source lives in the workspace repo `manga-arabic-translator/` (`index.html`, `app.css`, `js/*.js`, `tools/build-single-file.mjs`, `worker/worker.js`). Build with `node tools/build-single-file.mjs`, syntax check the bundle with `node --check`, deploy the built `dist/manga-arabic-translator.html` as `index.html`.
- Worker `manga-img-proxy` on Cloudflare, account `3e06b1635a181746f1dffaddeeebb864`, AI binding `AI`, serves the image proxy (allowlist of three webtoon CDN hosts only) and the vision/translation endpoints.

## Design decisions, argued and settled with the user

1. The local detector keeps the boxes. The model never decides geometry.
2. The model reads only balloons the local OCR could not read, and only answers about that balloon's crop.
3. Vision is only used for a balloon with no reading at all, or one whose reading was refused.
4. Agreement guard: two independent asks per balloon; the answer is used only if the two agree. Invented text (romaji, "This is a speech balloon") is refused, never painted.
5. Narration panels, captions drawn on the artwork, and sound effects stay in English. No scrim, no plate, no patch on the drawing, ever. Only a balloon's or caption box's own paper is painted.
6. The image proxy allowlist stays closed (an open proxy is an SSRF hole on the user's Cloudflare account). Chapters from other sites are imported as page files.
7. Never paint over artwork: the fill is the balloon's own paper colour, the Arabic is clipped to the paper, and a box that is mostly drawing is left in English instead.
8. Fill order: erase the English to its own box (dilated 3 px, paper colour, opaque), then draw the Arabic.
9. Audit: compare source against render inside the block's text box, lettering of either polarity (dark on light and light on dark), skipping pixels covered by Arabic ink. A check that cannot see the defect is worse than no check; never report zero from a measurement not validated against a known-bad case.
10. Measurement trap: when a chapter is reopened from the on-device cache the reader shows the Arabic but does not re-run the paint code, so `window.__ovStats` stays empty. Clear the app's own cache (reader menu) and re-run cold before believing a zero.

## Measured numbers (v28, live site, cold, 1280px unless noted)

| chapter | source | pages | balloons drawn / blocks | pages with English | audit leaks | time |
| --- | --- | --- | --- | --- | --- | --- |
| Solo Leveling ch1 | webtoon, colour, URL import | 63 | 76 / 80 | 3 | 4 | ~3.3 s/page |
| Tales of Demons and Gods ch1 | manhua, colour, page files | 26 | 37 / 56 | 4 | 10 | ~1.5 s/page |
| The Eminence in Shadow ch1 | manga, black and white, page files | 37 | 184 / 203 | 10 | 28 | ~9 s/page |

Earlier builds on the same chapters, for comparison: webtoon v25 6 pages with English, v27 14; manhua v25 9, v26 10; manga v25 28, v26 28.

What is still left in English is mostly narration and credits drawn on the artwork, which is by decision, plus balloons refused by the paper test.

## Open items

- One balloon on webtoon page 61 showed 15.7% of its Arabic glyph pixels over dark source pixels on one page (worst of three pages sampled); needs a per-balloon ink-bbox vs paper-box measurement to confirm whether glyphs cross the paper edge.
- Repo root is clean (index.html, README.md, .nojekyll, worker/, STATE.md).

## Roadmap, in the order the user asked for

1. PDF export of a translated chapter, reading order, full resolution. Code exists (`js/pdf.js` `buildPdf`, `exportPdf` in `js/main.js`, reader menu item): it composites source + overlay at full page pixels, embeds JPEGs as DCTDecode, and halves the MediaBox only for display size. Not yet verified end to end on the live site, and the page order used (`readerList()`) follows the reader's RTL toggle - check that a webtoon exports top-to-bottom before shipping.
2. Output language: Arabic default, French as a choice. Arabic must keep the RTL layout and Arabic font; French must not.
3. Per-series glossary: names and terms fed into the translation call so a character keeps one spelling across chapters.
4. Page-level model: one call returning all balloons of a page in reading order with their text, replacing per-balloon reads. Rejected earlier because the boxes were unusable and the line count unstable; revisit with a strict output contract and the glossary.
