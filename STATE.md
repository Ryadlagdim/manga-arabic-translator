# The rule that outranks everything else in this file

In Ryad's words, through main, 17/12 10:26:

> the erase may cover the balloon's paper only when the read covers every line in that balloon. The test for that is the leftover-ink rule you already have - if lettering remains outside what was read, the block is refused, not partially erased. So it is not "erase the balloon because the translation is now bigger", it is "erase the balloon only when we are replacing everything in it, and refuse otherwise".

What that means in the code: the block's box is the balloon, the read is every line the on-device model found inside that balloon, and `balloonLeftoverInk` (limit 0.25) decides whether the balloon was read whole. A balloon that was read short stays in English.

## Rule added 17/12 14:45: text never crosses the balloon outline

A line of text must fit inside the balloon's paper **at the height where that line is drawn**, not inside the clip rectangle. If it does not fit: wrap it tighter, then shrink the font, then refuse the block with the reason "the translation does not fit the balloon". It never spills.

Why: page 26's right balloon had a 396 px wide rectangular box. The Arabic was laid out as four lines of 299, 292, 293 and 73 px, all inside that box, so every existing check passed - but the balloon is an ellipse, and at the height of the third line its paper was narrower than 293 px. The glyphs crossed the outline and the line was cut mid-word. A spill test against the rectangle never fires, because the spill is against the shape.

How: `paperSpan(mask, box)` reads the paper mask row by row (alpha > 250) and returns, for a line index, line count and font size, the narrowest paper width in that line's band and the paper's centre at that band. `layoutBlock` wraps each line to that width; `drawBlock` centres each line on that centre. Blocks with no mask (lettering on the artwork) keep the old fallback, since there is no shape to fit.

Measured, chapter 1, 63 pages, both builds: drawn count identical page for page (43 fully, 10 partly, 2 sound-effect only, 8 with no lettering). Font sizes with the shape fit off: min 14, p10 27, median 43, p90 64, max 118, four under 20 px. With it on: min 17, p10 31, median 39, p90 53, max 96, two under 20 px. The floor rose and the ceiling fell: it is not a shrink-to-fit. Deployed 17/12 15:04.
## Rule added 17/12 17:00: a slow page is refused, never re-read by a weaker reader

PAGE_BUDGET_MS is 25 s per page. When it fires, the page is refused: every block is marked with "the read is not reliable" and the page stays in English. The old failure path re-ran the same page through the heuristic reader (`processPage(page, { useModel: false })`), and two such failures dropped the model for the whole session. That is where phantom blocks and wrong reads came from, and why the same file gave 38 fully drawn pages in one session and 44 in another: a contended machine silently read the rest of the chapter with the weak reader.

A timeout is slow, not broken. Only a reader that throws or fails to load may drop the model; a page that runs out of time must not, and the next page still gets the model. The rule in one line: fewer balloons on a slow machine is acceptable, a different sentence is not.

Measured 17/12 on v60, chapter 1, 63 pages: clean run 44 fully drawn / 8 partly / 3 nothing / 8 no lettering, per-page median 2.45 s, p95 4.27 s, max 5.82 s. With a second model instance sweeping the same chapter at the same time: same 44/8/3/8, max 6.85 s, no page over 10 s, every page on the model path.
---

# State

Handoff note for the next agent. Facts only.

## Rule, and it outranks everything else in this file: the erase may never cover more than the translation replaces (17/12)

If the read covered four lines and the balloon has five, the fill must stop at the fourth. Whatever is left below stays on the page in English, which is honest, and the leftover-ink rule then refuses the block, which is correct. A build that deletes a line of a page is worse than every defect fixed so far put together, and it is worse than a block left in English and worse than a block that repeats itself.

This is why the erase is not grown to the balloon's whole paper: doing that on Solo Leveling page 27 deleted the balloon's fifth line, "THE BACON.", which the read never had. The fix is to grow the read - the box the reader is asked to read - and let the erase follow the read. Same footprint, better coverage.

## Current build

- Live: https://ryadlagdim.github.io/manga-arabic-translator/ - `index.html` in this repo, single file, no build step.
- Version in the page: `v57.20261217.0330` (sha256 `9e57e7d549e90e2e342bcbf6b09a6760a185d4db24eab7fa32fe4615c4d3f3c7`, commit `d1bea8a`). The string is in `index.html` (`var BUILD`), the app shows it in the header chip.
- THERE IS NO SOURCE TREE IN THIS REPO. Only `index.html` (the built bundle), `README.md`, `STATE.md`, `.nojekyll`, `worker/worker.js`. Every change is a surgical patch to `index.html` itself.
- Deploy route that works: the browser (cloud browser, config-c is signed in to GitHub) fetches the live page, applies a list of exact find/replace pairs to that text, checks the result's sha256 against the file built locally, then sets that File on the repo's Upload files page (`input[type=file]`, id `upload-manifest-files-input`) through a DataTransfer, fills `#commit-summary-input` and clicks the "Commit changes" button. A workspace file cannot be pushed into the browser, so never try to upload a locally built file directly. GitHub Pages rebuild has been fast (under a minute) but it can lag, so poll the live sha256 rather than assuming.
- `worker/worker.js` in this repo is STALE: the deployed Worker also serves `/text` (vision read of one balloon crop) which this copy does not have. The deployed Worker translates into Arabic only.

## Build history, with the hash of the deployed file

| version | sha256 (first 12) | what changed |
| --- | --- | --- |
| v57 | 9e57e7d5 | one row of lettering is one line: two line boxes that share a row are one line and the higher-confidence read wins, so a balloon stops reading "MY NAME IS MY NAME S SUNG JINWOO." and the Arabic stops repeating itself. Carries the v56 change too: the translation cache key names the engine (`v2|google|<source text>`) and a `CACHE_TAG` bump clears every stored translation at once. Stored page version 26 -> 27 so older stored pages cannot serve the doubled lines. Fresh pipeline: 82 blocks, 71 drawn, 11 kept, duplicated-line blocks 0 (was 10), duplicates 0, page 43 three lines drawn, Tower of God ep1 p5 still refused (commit `d1bea8a`) |
| v28 | 29f05b8e | previous agent's build: fill fix, subtitle fix |
| v29 | 68c58b0f | reader opens on page 1 (LTR default, was RTL so it read backwards); PDF export composites one page at a time, includes untranslated pages as source, names the file by language |
| v30 | 6bae2b6f | French output language (RTL and Arabic fonts only for Arabic) |
| v31 | 8f5981b0 | Arabic keeps its old cache keys; only French gets new ones |
| v32 | c325d482 | balloon finder: runtime tag no longer trusted once dead, 45 s model download, one retry, download paid outside the page budget, visible weak-reader bar with retry, import proxy retries once |
| v33 | 19c856ca | one failed page no longer condemns the session to the weak reader; bar clears when the finder loads |
| v34 | 166cc560 | a block is fully replaced or left in English: coverage check before the erase, never a fragment on top of English |
| v35 | 733f7efe | the detector is only marked down for failures of the finder itself, not for any message containing "model"; STATE.md rewritten |
| v36 | fe761f41 | design pass: one token set, `svh` heights, no sideways scroll at 390 px, share card |
| v38 | dcf04166 | erase coverage checked after the fill, truthful footer, last small labels |
| v39 | 001eb7f4 | erase coverage counts only a stroke surrounded by the fill, not the balloon outline or the drawing |
| v40 | b3321af8 | version chip lifted to the text floor |
| v41 | ccef5ad8 | last small labels in settings lifted to the text floor |
| v42 | 897c3d62 | erase coverage compares against the fill's own paper luminance, so light lettering on dark paper is seen |
| v43 | f2789e31 | the fit test also requires the fitted type to fit inside the clip, not only the block box. Built, never committed on its own. |
| v44 | 0d4778f1 | French option disabled and labelled, so a broken French could not be reached (commit `eae8470`, carries v43 too) |
| v45 | b5ee3b91 | a block whose box cannot be cleared is left in English; a translation the paper cuts below half is refused; finder preloads at app open; model kept in the browser; "French (soon)"; a stored French choice falls back to Arabic (commit `cb0a07b`) |
| v46 | 513b85fb | **fixes a v45 regression**: v45's guard tested whether eraseLetteringBox painted anything, but on a normal balloon the paper mask already covers the lettering so there is nothing to paint - it refused 43 of 79 blocks on Solo Leveling ch1. Replaced by a paper-coverage test (refuse when the paper covers under 30 % of the block's ink). 72 of 80 blocks drawn, 90 %, against 94 % in the v44 era (commit `8ea378d`) |
| v50 | 3e5bf08d | mixed-token reader repair: a token that mixes letters and digits becomes the common word the look-alike letters spell, only when it sits next to a real word, so "1S" reads IS and "S50" reads SO while "3D" and "B12" are left alone. Fresh reading of Solo Leveling ch1: 82 blocks, 72 drawn, 10 kept, and one drawn block still carrying a digit - the "$0" money amount on page 22, correctly left as a number. Tower of God ep1 page 5 now reads "IS HERE." and is left in English (refused, translation too small), so nothing is painted on the hand-lettered art (commit `14968e4`) |
| v50 | 3e5bf08d | mixed-token reader repair: a token that mixes letters and digits becomes the common word the look-alike letters spell, only when it sits next to a real word, so "1S" reads IS and "S50" reads SO while "3D" and "B12" are left alone. Fresh reading of Solo Leveling ch1 on v50: 82 blocks, 72 drawn (commit `14968e4`) |
| v55 | 9243d736 | a block is refused with "text in the balloon was not read" when more than 25% of the balloon's lettering ink sits outside the block's own box - measured on the balloon's paper, so a stroke of the drawing never counts, and with no reference to punctuation or a word list. Measured in-page before deploying: 88 blocks, 72 drawn, 16 kept; it refuses exactly two blocks, p34 "... THE WEAKEST el FICE WEARES HUNTER OF ALL" (mangled OCR with words missing) and p36 "THE NY" (our own digit-guard artefact). Solo Leveling p5 still draws, the splash still refuses, duplicates 0 (commit `b954282`) |
| v54 | e86f416f | a balloon whose read lines cover less than 60% of its height is read again on its own crop; from that second read only lines at 70% confidence or better are kept, and only if they line up horizontally with the text that balloon already had; a line that repeats one already read is dropped instead of added. Live fresh reading of Solo Leveling ch1: 89 blocks, 74 drawn, 15 kept (12 paper does not cover, 1 translator returned nothing, 2 translation too small), duplicates 0, engine google on all 74. Page 43 now reads its whole sentence ("IT SOMEHOW ENDED UP THIS WAY... HAHA...") where before it held two lines and dropped the third (commit `0fba0ac`) |
| v53 | 9ef504ea | one bubble is one block: two groups of lines more than half inside one another are one group, so a balloon never gets two translations stacked on it. Live fresh reading: 80 blocks, 70 drawn, 10 kept, duplicate pairs 0. Measured before deploying as 80/70/10 and reproduced live (commit `248fbc3`) |
| v51 | f720962e | translator pinned to Google only, no silent fallback: a block the primary refuses stays in English with the reason "the translator returned nothing", and the engine is recorded per block in the erase record. Two fresh readings of Solo Leveling ch1 are identical: 82 blocks, 70 drawn, 12 kept (8 paper does not cover, 3 translator returned nothing, 1 translation too small p44), engine google on all 70, pages 27, 31, 42, 52, 61 with nothing drawn. Latin in the Arabic: 1 of 70, the S of an S-rank. The pin costs the two balloons that only drew because of the fallback and buys a number that repeats (commit `5b2c8ae`) |
| v49 | c2d9face | repairs the reader's digit misreads before translation (a digit token between two words becomes the word the OCR confusions spell, 15 -> IS; a single stray digit at a line start or after a full stop is dropped; a real number is left alone) and refuses a block whose type reaches within 2 px of the paper edge on more than 5 % of its ink. Fresh-reading chapter: 65 of 80 drawn, 0 refused by the new outline guard, digit-carrying drawn blocks 12 -> 3 (commit `07fde55`) |
| v48 | da60b2f4 | sizes the type towards 0.55 of the balloon box, capped at 1.6x the fitted size, falling back to the fitted size on overflow. Measured: Solo Leveling ch1 type height 0.585 -> 0.607, its one-line bucket 0.356 -> 0.394; Tower of God ep2 0.300 -> 0.357, margins about 5 points smaller; drawn count unchanged at 72 of 80. **The lever does not work**: see the width-bound finding below (commit `6e96ed4`) |
| v47 | 3e1a0096 | keeps the exact record of what the erase whitened: per block the mask itself as a PNG, its box, the paper region's box, the paper count, source and translated text, and the blocks kept in English with their reason. Persisted with the page cache, read-only accessors `__eraseRecord` / `__eraseSummary`, nothing in the paint path reads it (commit `a11d5bd`) |

v37 was built and never committed; its change is part of v38.

## The French fragment, root cause, measured on the live page

Symptom (v42 to v44, Tower of God s1 ep1 page 1, French): the hand-lettered splash "WHAT DO YOU DESIRE?" kept its English and a fragment "REZ" was drawn inside the O.

Measured with `window.__dbgMask` / `window.__dbgDraw` on the live v44 page, block 0, box 438 x 32 = 14,016 px:

- `balloonMask` returns a paper region of 190 px, 1.4 % of the box: the flood fill from the box centre starts inside the hole of a hand-lettered letter and fills only that pocket. `mask.paper` (6,760) is the raw count of paper-coloured pixels, not the region that is kept; the canvas holds the kept region.
- `eraseLetteringBox` therefore skips the box (`eraseSkipped`), because paper is under 45 % of the text box. The English is never cleared.
- The paint went on anyway, clipped to that 190 px pocket: 106 px of the French survived the clip and landed inside the O.
- Proof it erased nothing: dark pixels inside the block's box were 3,740 before the paint and 3,795 after. After v45 the same measurement is 3,740 and 3,740.

v43's clip-aware fit test could not catch it, because the clip it tested against was that same tiny pocket.

## Fresh reading is the baseline (16/12 evening)

Two consecutive fresh readings of Solo Leveling ch1 - cache cleared and blocks reset before each - are identical block for block: 80 blocks, 65 drawn, 15 kept (6 "the paper does not cover this text", 7 "translation too small for the box", 2 "not translated"), same source strings, same pages. The reader is deterministic.

**65 of 80 is the reference number.** Every earlier figure in this file - 72 of 80, 74 of 79, the 90 % and 94 % shares - was measured by repainting blocks that came from the page cache, produced by an earlier pipeline run. Those numbers are cache-flattered and must not be quoted again.

Five of the seven "translation too small" blocks are long English sentences whose Arabic came back much shorter than the balloon, and several of their sources look truncated at the block edge ("...HIT THE J", "...I A", "em we ea COUNT ON SONG"). Truncated sources are an open suspicion, not a measured defect: count how many of the 80 blocks end mid-word or mid-sentence before claiming anything.

## Rule: a translation figure is quoted with its engine and its freshness (16/12)

No drawn-or-refused number goes in this file, or in a report, without the engine that produced the Arabic and whether the reading was fresh or cached. Without those two, the number is a sample, not a measurement.

Why: on 16/12 the same six source strings were translated three times through the primary engine (Google) and twice through the fallback (MyMemory), cache bypassed. Google returned identical Arabic every time. MyMemory returned different Arabic between its own two calls on two of the six. The app's default provider is `auto`, which means Google first and MyMemory silently behind it, so a block whose translation came from the fallback was judged by the fill test against different words on every run. That is what moved 65 of 80 to 72 of 82 between two fresh readings of the same chapter.

Decision (main, 16/12 20:56): pin the translator to Google only, no silent fallback. A block the primary refuses stays in English with the reason "the translator returned nothing", recorded like every other refusal. Record the engine in the erase record for every block, so a number can be read off the record instead of re-proven.

## Floor: 72 of 89 drawn (17/12)

The reference for Solo Leveling ch1 on v55 is **72 drawn of 89 blocks**, not 74 of 89 on v54. The two-block drop is deliberate and it is not a regression: v55 refuses two blocks where the balloon plainly still held lettering the block had not read, and one of those was our own digit-guard artefact. Two confident wrong sentences became two honest refusals.

When the paper test and the layout recover those balloons properly they come back as real translations. Until then, any figure below 72 is a regression and any figure above it needs its own explanation.

## A line of lettering is one line, whatever each read called it (17/12, v57)

The user spotted it on page 2 of Solo Leveling ch1: the balloon read `اسمي هو اسمي سونغ جينوو.` for `MY NAME IS SUNG JINWOO.` The block held three lines - `MY NAME 15`, `MY NAME S`, `SUNG JINWOO.` - so the balloon's first line of lettering had been read twice, once with the digit guard's repair and once without. The two strings differ, so the whole-line dedupe added in v54 could not see them as one line and both were translated. The source that reached Google was already wrong (`MY NAME IS MY NAME S SUNG JINWOO.`); the translation was faithful to a wrong source.

Counted across the chapter before the fix: 10 of the 67 blocks holding more than one line had a duplicated line, and 8 of those 10 were drawn, so 8 of 70 drawn balloons repeated themselves. Page 15 `سيول، كوريا الجنوبية. سيول، كوريا الجنوبية`; page 24 `يا! كيم! يا! كيم!`; page 56 lost its verb (`سنكون سنعتمد عليك`).

The rule now: two line boxes that share a row are one line, and the read with the higher confidence wins. Sharing a row means the smaller box's height overlaps by more than half and its width overlaps by more than half. The lines of one balloon sit one above the other and never share a row, so the rule cannot merge two real lines. No string comparison is involved, because two reads of the same lettering never produce the same string. The letter-skeleton second pass is not built: the chapter showed no duplicate read whose boxes fail to overlap.

Measured on the built file before deploying, fresh pipeline, CACHE_VERSION 27: 82 blocks, 71 drawn, 11 kept (6 paper does not cover, 3 text in the balloon was not read, 1 translator returned nothing, 1 translation too small), duplicated-line blocks 0 (was 10), block-level duplicates 0 (the page-55 pair is two real balloons, `ME TOO!` and `ME TOO.`), page 43 still holds its three lines and is drawn, Tower of God ep1 page 5 still refuses `IS HERE.` with nothing painted, phone-width render clean.

**Standing rule: a block that repeats itself is worse than a block left in English, because it is confidently wrong in the user's own language.** Every future measurement quotes duplicated-line blocks next to the drawn count.

## Two caches, and which number measures which (17/12, v57)

- The IndexedDB store holds whole processed pages, keyed `v<CACHE_VERSION>:u:<url>`. It survives a reload, short-circuits the pipeline, and is wiped only when `CACHE_VERSION` changes (26 -> 27 in v57, because older stored pages hold the doubled lines and would make the fix look broken on the user's own device).
- The localStorage store `manga-ar:cache:v1` holds one translation per source string. Since v57 the key is `v2|<engine>|<source text>`: `auto` resolves to `google` before the key is built, so a stored sentence names the engine that produced it, and bumping `CACHE_TAG` clears every stored translation at once.
- A run that reports zero engine calls is measuring the page store, not the translation cache. Say which one when quoting the number.

## Counting rule, learned the hard way

`window.__ovStats` accumulates across repaints of the same page, so a chapter painted twice reports twice the blocks. Every chapter number in this file must be taken with `__ovStats` reset before each page's paint, or from the v47 erase record (one entry per block per paint). The v46 report of "150 of 164" was inflated this way; the honest figure is 72 of 80.

`importFromUrl` does not replace the page list synchronously. After clicking Import, wait until `S.pages[0].id` changes, then wait for `S.pages.length` to stop changing, then stop the queue. Picking `S.pages[4]` straight after the click reads the previous chapter - that mistake cost three runs and produced one wrong claim about an "unstable mask" that was two different pages.

## Placement, measured on the live build (v47)

Method: for every block the paint whitened, read the finished overlay canvas inside that balloon's box and measure the Arabic ink - bounding box, margins, height relative to the box, ink fill. All figures are fractions of the balloon box.

| chapter | pages | drawn blocks | horizontal offset (mean / sd) | vertical offset | height / box (mean, sd, p10-p90) | margins L / R / T / B |
| --- | --- | --- | --- | --- | --- | --- |
| Solo Leveling ch1 | 63 | 72 | -0.001 / 0.015 | -0.012 / 0.025 | 0.585, 0.152, 0.336-0.747 | 9.6 / 9.9 / 19.5 / 21.9 % |
| Tower of God ep2 | 52 | 15 | -0.007 / 0.018 | -0.017 / 0.019 | 0.300, 0.137, 0.138-0.539 | 26.3 / 27.8 / 33.3 / 36.7 % |

Centring is stable across both chapters; size and margins differ by about a factor of two between them, with as much spread inside each chapter as between them. That is what the user reports as "la place n'est pas stable pour tous les chapitres". Not measured yet: line spacing, and the correlation with balloon shape. A third chapter is still needed (Solo Leveling ch2 import failed twice: 2 pages, no blocks).

## Three findings from 16/12 evening, measured on v48

**The reader misreads letters as digits, and the translator carries it through.** 12 of 72 drawn blocks on Solo Leveling ch1 carry a digit; 11 have it in the source string ("MY NAME 15 SUNG JINWOO." for "MY NAME IS SUNG JINWOO.", "4 THE NY", "7 IT MUST'VE BEEN COLD", "S50 HERE" for "SO HERE"), 1 has it only in the Arabic (page 33, translator-side insertion). The fix belongs at the reader's output: a digit-only token wedged between letters, or opening a line before a capitalised word, is not a number the page says. Not shipped.

**The balloon does not drive the type size, because the layout ignores the size scale.** One-line block, 116x59 px box, `(REDICE STUDIO) CHUGONG`: `layoutBlock` returns size 14.53, 14.63, 14.24, 14.34, 14.55 px at size scales 1.0, 1.2, 1.4, 1.6, 2.0. The fitted size is pinned by the box and ignores `sizeScale`, which is why v48's 1.6 cap bought so little. Sizing by the balloon needs a change in how `layoutBlock` chooses its size, not a scale applied afterwards.

**Outline clearance, measured properly.** Share of Arabic ink within 2 px of the paper edge, over the 72 drawn blocks: median 0.1 %, p90 0.9 %, worst 2.4 %, none above 10 %. The type does not touch the balloon outline on Solo Leveling ch1. An earlier attempt at this measured distance to the nearest non-ink pixel instead of to the paper boundary and reported 1 px for every block - a broken instrument, discarded.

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
10. Measurement trap: a chapter reopened from the on-device cache shows the translation but does not re-run the paint code, so `window.__ovStats` stays empty. Repaint explicitly (`paintOverlay(page, page.overlayCanvas, page.bitmap)`) before believing a zero.
11. A block is either fully replaced or left in English. The fitted translation must fill at least 30 % of the replaced box area and 40 % of its height, fit inside the clip, and keep at least half of its type after the clip. Checked before the irreversible fill.
12. The balloon finder is optional but its absence must be visible: a bar says the weaker reader is running and offers a retry. A page that fell back must never be reported as a clean done.
13. The erase reports whether it actually erased, and the paint stops when it did not: a box with too little paper under the text cannot be cleared, so drawing there would be a translation on top of legible English. (v45)
14. The finder starts loading at app open, quietly - a failed preload is not a session failure, the first real page gets its own attempt - and the 11 MB model is kept in the browser's IndexedDB, re-checked by size and sha256 on every load. (v45)
15. A stored output language whose option is disabled falls back to Arabic, so a saved French choice cannot reach a language that is switched off. (v45)

## Measured numbers (live site, cold, real detector on every page)

| chapter | build | pages | balloons drawn / blocks | pages with English | audit leaks |
| --- | --- | --- | --- | --- | --- |
| Solo Leveling ch1, webtoon, URL import | v28 | 63 | 76 / 80 | 3 | 4 |
| Solo Leveling ch1 | v34 | 63 | 74 / 79 | 4 | 4 |
| Solo Leveling ch1 | v39 / v42, repainted | 63 | 74 / 79 | - | 4 |
| Tower of God s1 ep1, webtoon, URL import | v33 | 8 | 4 / 11 | - | 3 |
| Tower of God s1 ep1 | v34 | 8 | 1 / 9 | - | 0 |
| Tower of God s1 ep1, French | v45 | 8 | 2 / 18 | 8 | not measured |

The v34 rule costs about 2 balloons and one page of English on Solo Leveling; it removed every leak on Tower of God. It does NOT fix the remaining Solo Leveling leaks, which come from the erase not covering the lettering, not from fragment size. The v39 and v42 coverage guarantees cost 0 blocks on Solo Leveling.

On Tower of God ep1 in French under v45, page 1 is clean: both blocks are left in English (`no paper under the text` in French, `translation too small for the box` in Arabic) and the box is untouched. Page 5 is the only page where French actually draws (2 blocks) and it has NOT been looked at yet.

Earlier builds on the same chapters: webtoon v25 6 pages with English, v27 14, v28 3; manhua v25 9, v26 10, v28 4; manga v25 28, v26 28, v28 10. The manhua and black-and-white chapters were imported from local page files that did NOT transfer to this agent, so they cannot be re-measured without the files or a URL that serves them as images.

## v63 (17/12 20:57) - reader selection: the read that covers the balloon wins

Both readers now run on every balloon and one is chosen per balloon, instead of the old loose-box switch:

    takeModel = (model lines > tesseract lines) || (guard trips on tesseract && not on the model)

Measured on the local corpus (/downloads/corpus, 63 pages of Solo Leveling ch1, fixed on disk so a page that draws in one run and not the next is the code and not the network): **46 fully drawn / 7 partly / 3 nothing / 7 no lettering**, median 2.9 s, p95 4.8 s, max 5.5 s, total 180 s. Page 26's right balloon reads زوجتي instead of طفلتي.

What was tried and rejected, with numbers, so it is not retried:
- Ink-ratio routing (loose box -> model): 41 fully drawn, and it also moved the LEFT balloon of page 26 to the model, which made that translation worse ("هذه السعادة أو الخير" for "this business for good"). The ratio found the fault; it does not get a vote on which read is right.
- Guard-only routing (tesseract unless it trips): 46, but page 26 kept a WRONG word - tesseract reads "MY WEE", a real word, so the guard never fires. A wrong word drawn is worse than a block left in English.
- Ink HEIGHT as the coverage measure: disagrees with line count in exactly the 8 cases where tesseract's boxes are loose (4 lines / 159 px vs 5 lines / 78 px). It would keep tesseract on page 26. Line count is the measure.

Known regression, recorded rather than hidden: on page 26 the coverage rule fixes the right balloon (a dropped "HAHA.." line, 4 vs 5 lines) and costs the left balloon, where tesseract's read translated better. Same page, one balloon up, one down.

Also: the guard fired on 0 of 60 tesseract reads in this chapter and once on the model, so the guard clause is inert here; coverage is what does the work.

Measurement rig, because it cost a whole evening: patching index.html in place with document.write does NOT replace the executing functions - the window globals survive and the old code keeps running. Verify with `processPage.toString().indexOf('takeModel')` before trusting any number. The working rig builds the patched HTML into a string and drives it in an iframe (srcdoc), so the running function's source can be checked.

## Why 11 balloons stay in English (diagnosed 17/12 on the 63-page corpus, v63)

Every one of these is a balloon left in English with a recorded reason, never a wrong sentence on the page. The reasons come from `window.__ovStats.byPage[page.id].english` at paint time.

Empty pages (no balloon drawn at all):
- 3 and 9: the single block on each is the word "HUFF", refused as a sound effect. That is the user's rule working, not a defect.
- 7: the single block is read as "hel 22 IRS p \" - junk, and the mask found no paper under it. Guard working on a bad read.

Partly drawn pages, the failing balloon each time:
- 27 "SO EASY." - no lettering under the text.
- 29 "MY SKILLS WEREN'T GREAT TO BEGIN WITH..." - the paper does not cover this text.
- 34 "THE WEAKEST HDNTER OE ALL MANKIND" (garble, refused) and "Le rr Does" (paper does not cover it).
- 36 "THE WEAKESTZI" and "PROBABLY THE WEAKEST OF LS ALL" - text in the balloon was not read.
- 44 "WHAT HAPPENED TO YOU?" - text in the balloon was not read.
- 49 "7. TaN" - text in the balloon was not read.
- 58 "Sore" - no lettering under the text.

Five of the nine failing balloons share "text in the balloon was not read"; the rest are paper-coverage refusals or junk reads. No single cause, so no single fix.

Also measured and rejected the same night: preprocessing the input before recognition (2.5x upscale, grayscale, contrast stretch) gives 42 fully drawn instead of 46, 2.7x the time (p95 12.1 s), and puts stray slashes and a wrong word on page 26, because at that scale tesseract starts reading the balloon outline as glyphs. Upscale alone is equally bad; preprocessing only the model drops page 26 to one of two balloons. Do not retry it.

## Open items

- A translation that came back wrong but non-empty is stored and reused, with no way to re-ask for one block. Bumping `CACHE_TAG` clears every stored translation at once; that is the only lever and it is deliberate.
- French is disabled in the UI. It has not been re-enabled, and should not be until a page where French actually draws is clean. Page 5 of Tower of God ep1 is that test.
- The remaining Solo Leveling leaks (erase coverage) are unfixed and counted by the audit.
- The audit is not language-aware: French ink is lettering-shaped, so a French run inflates the leak count. Make it language-aware, or suppress the leak count for non-Arabic runs and say so. Do not report a number that is known to be wrong.
- The black-and-white chapter from MangaDex has not been run. It is the honest test of the polarity fix (light lettering on dark paper) and it is a row of the design checklist table.
- Placement stability across chapters is the user's live complaint and is measured, not fixed (see the table above).
- The paint-on-art defect on Tower of God page 5 is still open. Paper coverage does not separate it (0.434, inside the Solo Leveling 0.35-1.00 range), and interior-versus-edge did not separate on the numbers available (uncovered ink deeper than 8 px inside the mask box: median 0.64, p90 0.78 over 79 Solo Leveling blocks); the splash's own interior figure is still missing.
- The v47 erase record exists and nothing reads it. Whether it is for restoring the original, or for avoiding a second erase on a re-read, is an open question to the user; do not give it behaviour until that is answered, and do not call it machine learning.
- The per-series glossary exists in code (`loadGlossary`/`saveGlossary`/`glossaryMark`/`glossaryUnmark`, a Names panel in Settings) but has never been verified end to end.
- PDF export is verified (v29): 63 pages, reading order, 4.9 MB, opened and inspected.
- The phone-width render check (`tools cloud_browser set-viewport --preset mobile`, 390 x 844) works and was used on v45: settings lay out correctly and the French option reads "French (soon)" and is disabled.

- Paint on the artwork, found on Tower of God ep1 page 5 in French (v45): the page is a hand-lettered splash on a blank page reading "...IS HERE." The reader misread it as "1S HERE."; the erase cleared the thin parts of the art lettering and left the thick strokes, the survivors test only counts strokes surrounded by the fill so the leftovers went uncounted, the block passed as cleared, and "1S ICI." was drawn over what was left, with part of the drawing destroyed. Arabic refuses the same block (short Arabic fails the fill test), so the defect is not language-specific, French just passes the check there. Do not go back to v38's stricter survivors test (it counted balloon outlines and refused 37 blocks on Solo Leveling); the usable signal is leftover ink that sits next to area the erase already cleared inside the block's own box, which a balloon outline never is. Measure its cost on Solo Leveling before shipping. Until then French stays disabled.

## Roadmap, in the order the user asked for

1. PDF export - done and verified (v29).
2. Output language: Arabic default, French second - built (v30/v31), fixed (v45), still disabled pending a clean French page.
3. Per-series glossary - code exists, unverified.
4. Page-level model: one call returning all balloons of a page in reading order. Not built. It needs a new endpoint on the Worker; the Cloudflare dashboard is reachable and signed in on config-h, so it can be deployed. Assessment already sent to the main agent: it should be a second pass after the detector, with the detector's balloon count as the expected answer, falling back to the per-balloon path when the count differs or the call fails.
