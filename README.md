# Manga Arabic Translator

A single-page web app that takes manga, manhua or webtoon pages, finds the English text in the speech balloons, erases it, translates it to Arabic and draws the Arabic back in the same place, right to left. It runs entirely in the browser, needs no install, and can be opened straight from GitHub Pages: <https://ryadlagdim.github.io/manga-arabic-translator/>.

## What it does

You import a chapter by pasting its URL, or drop a folder of page images. The app reads each page, keeps a list of the text boxes it found, lets you correct that list in an editor, then repaints each page with Arabic lettering in place of the English. Pages are translated as you read them, results are cached on the device, and a finished chapter can be exported as images or as a PDF.

## The pipeline

1. **Page import.** A chapter URL is fetched through a reader proxy, its page image addresses are pulled out of the HTML, and the pages are mounted in a reader. Dropped files are read directly. Each page keeps its own bitmap, boxes and result.
2. **Balloon detection.** The page is binarised at a high threshold and cut into connected bright components. Filters keep the ones shaped like a speech balloon; each survivor becomes a box that will be read on its own (see below).
3. **Text reading.** Tesseract reads the page in horizontal bands and reads every balloon crop separately. The result is a list of text lines with boxes.
4. **Grouping.** Lines are grouped into bubbles. A balloon that was read on its own is already one bubble and is never merged with a neighbour.
5. **Erase.** Each bubble's mask is rebuilt by flood fill from its own interior: light pixels connected to the bubble are cleared, dark glyph strokes are cleared only inside the bubble, and the fill takes the local paper colour. The mask does not leave the bubble.
6. **Translation.** The bubbles of a page go to a translation engine in one request, with the page's other lines as context, and with names swapped for fixed tokens first (see the glossary).
7. **Re-render.** Arabic is drawn inside each bubble, right to left, shrunk or wrapped to fit, in a chosen Arabic font. A page whose translation came back as junk keeps its original lettering instead.

## Balloon detection

A plain OCR pass over comic art reads very little, because Tesseract's layout analysis is built for documents: on a typical webtoon panel it returns four or five lines, and most of them are artwork noise. A white-balloon detector is a better first move, because dialogue in this material almost always sits in a near-white region closed by a dark outline.

The detector works on a downscaled copy of the page:

- near-white pixels (high luminance, low colour spread) are marked;
- the mask is eroded by one pixel, which breaks the hairline bridges antialiasing draws between a balloon and a white page margin, so a balloon stays its own shape;
- bright regions are cut into eight-connected components;
- a component is kept when its size, its fill ratio, its shape and the dark ring around its box all fit, and when it has lettering inside;
- a component smaller than 80 px on its short side is dropped. At that size it is a highlight, an eye or a speck of background, and reading it produces garbage.

Every filter has a counter, so a run can be read back: how many bright shapes the page had, and which filter dropped the rest. The counters are kept on `window.__mat`.

## Text reading

Two kinds of pass run over a page.

**Bands.** A webtoon page is a tall strip. Reading it as one image shrinks the lettering until small balloons disappear, so the page is read in horizontal bands, each scaled so the lettering stays legible. Each band is read twice: once with the layout mode (`psm 3`), which is precise but only looks where a document would have text, and once with the sparse mode (`psm 11`), which finds text anywhere but drags in artwork noise, so its lines are held to a higher confidence and a longer minimum length. The union of the two is what a band contains.

**Balloons.** Each detected balloon is read on its own, at a scale computed from its size so the lettering lands near 40 to 60 px tall, in grayscale. Four attempts follow, and the first that returns text wins:

- `psm 6` on the crop: the workhorse, it wins most balloons;
- `psm 11` on the same crop, for lettering the single-block mode misses;
- `psm 6` on the inverted crop, for white lettering on a dark balloon;
- `psm 6` on a contrast-stretched, slightly blurred crop, which rescues small lettering that antialiasing has softened.

A balloon still empty after those gets two last tries on a tight crop, 20% in from each side, so a thick outline and a tail cannot dominate the frame: once plain, once binarised at an Otsu threshold. A balloon that reads empty at every attempt is logged with its size, so the failures can be listed instead of guessed at.

## Translation

The default engine is a free public translation endpoint; a Google Cloud Translation key can be entered in settings instead, and a Cloudflare Worker in this repository can serve translation through Workers AI.

A page's bubbles are translated in one request, in reading order, with the rest of the page passed as context so the lines read as a conversation. Names are replaced with tokens before the request and put back afterwards, using the glossary.

**Junk rejection.** A translated line that comes back still in Latin script, or empty, is treated as junk. The page's junk lines are retried once with the alternative engine; a line that stays junk keeps its original English rather than being drawn as broken Arabic. A page whose every line is junk is marked as original and keeps its art untouched.

**Glossary.** Names, titles and invented words can be given a fixed Arabic spelling. The app stores them per series, swaps them for tokens before translation and restores the fixed spelling afterwards, so a name cannot come back spelled three different ways in the same chapter. A default transliteration is offered for new names.

## The reading experience

Pages are shown as one continuous vertical strip, with no gap, border, margin, rounding or shadow between them: heights are reserved from each image's real shape and pages butt exactly.

Pages are translated as you reach them. Priority belongs to the boxes in the region actually on screen: the visible slice is taken from the real viewport (`visualViewport` when the browser has it, otherwise the window height), recomputed on scroll, resize, orientation change and pinch-zoom, and the work queue is ordered by each box's distance from the centre of that slice, in reading order. Boxes on screen come before every box off screen, whatever page they are on. Work for pages you have scrolled away from is dropped from the queue.

While a page is being translated, a two-pixel hairline runs along its bottom edge, on the boundary between pages rather than on the artwork; it flashes green for a moment when the page is done. The bottom bar shows the counter and which page is being worked on. A page that fails gets one quiet retry chip.

The reader also has fit-width and fit-height modes, zoom, left-to-right or right-to-left order, a light, dark or system theme, hidden chrome on tap, and resume: it remembers where you stopped in a chapter. Previous and next chapter buttons work when the chapter URL carries an episode number.

## Export

A finished chapter can be exported as a zip of images, or as a PDF with one page per image. Both use the translated results, and fall back to the original page for anything not translated yet.

## The Cloudflare Worker

`worker/worker.js` is a small Cloudflare Worker with two jobs: proxying page images that refuse to be loaded from another origin, and (optionally) translating through Workers AI.

Free tiers, as of December 2026: GitHub Pages hosts the app at no cost; Cloudflare Workers Free allows 100 000 requests a day; Workers AI on the free plan gives 10 000 Neurons a day, with no billing method attached, resetting at 00:00 UTC. With `@cf/meta/llama-3.1-8b-instruct-fp8-fast` a page costs roughly 5 to 11 Neurons, so a day's free allowance is about 900 to 1 850 pages. Above that the price is $0.011 per 1 000 Neurons. The translation endpoint is written but not deployed by default; the site works without it.

## Responsive behaviour

The layout is built for a phone first: one compact top bar, the reader controls within thumb reach, a single overflow menu, and tap-to-hide chrome. The strip is width-driven, so the same page fills a 390 px phone screen and a desktop window without cropping. The viewport priority follows the real visible area, so a portrait phone and a wide window both translate what is actually on screen.

## Limitations

- Drawn lettering (sound effects, shouts, titles) is mostly not read, and the detector deliberately ignores shapes too small to hold dialogue, so a few real small balloons are skipped.
- A balloon whose lettering is very small or low contrast can read empty; those are logged rather than guessed.
- Reading and translating a page takes a few seconds, so a long chapter fills in as you scroll rather than all at once.
- Translations are machine output and can be awkward, especially for slang; the glossary fixes names, not style.
- Grouping relies on the balloon read being one bubble: two balloons that touch can be read as one.
- No OCR or translation model is bundled; the first page of a session downloads a few megabytes of OCR data from a CDN.

## Run it locally

Any static file server works, for example:

```
python3 -m http.server 8000
```

then open <http://localhost:8000/>. No build step is needed to run the app; `index.html` loads the modules in `js/` directly.

To produce the single-file build used on GitHub Pages:

```
node tools/build-single-file.mjs
```

which writes `dist/manga-arabic-translator.html`, a self-contained page with the modules inlined.

## Deploy

The site is served by GitHub Pages from the root of the `main` branch. Commit `index.html`, `app.css`, `js/`, `tools/` and `dist/`, keep the `.nojekyll` file in place (without it Pages runs Jekyll and serves a theme page instead of the app), and Pages publishes within about a minute.

The Worker is deployed separately with Wrangler, or by pasting `worker/worker.js` into the Cloudflare dashboard editor.

## Settings

The settings panel holds the OCR language, the translation engine and its key, the image proxy address, the Arabic font, the layout mode (shrink or wrap) and the theme. Settings are saved in the browser. The glossary panel manages names and their fixed Arabic spellings. The reader menu holds zoom, order, chapter navigation, exports, theme, glossary and "Clear cache and reload", which wipes the stored translations and reloads.

## Known limits

- Text that is not on bright neutral paper is left in English on purpose. A balloon that is coloured, or lettering drawn straight onto the artwork, has no paper to paint on, so nothing is painted there: the drawing is never covered. In a 63-page chapter that is about three blocks in a hundred.
- If the Arabic cannot be drawn inside the balloon's paper, the balloon stays in English. Nothing is filled without text, so a bubble is never left blank.
- Free translation endpoints refuse a word now and then. A refused block is retried through a second engine, then clause by clause, then word by word, and only then left in English. Roughly two blocks in a hundred end that way in a long chapter.
- Arabic is drawn in the space the English occupied, so a translation much longer than its original gets a smaller font rather than more room.

## Credits and licences

- Text recognition: [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0) with trained data served from jsDelivr.
- Translation: a free public translation endpoint by default, Google Cloud Translation if a key is given, or Cloudflare Workers AI with `@cf/meta/llama-3.1-8b-instruct-fp8-fast` (Meta Llama 3.1 licence).
- Fonts: Cairo and Noto Naskh Arabic (SIL Open Font License).
- Hosting: GitHub Pages; optional Worker: Cloudflare Workers.
- The app itself is released under the Apache-2.0 licence.
