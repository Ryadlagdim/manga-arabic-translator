# Manga Arabic Translator

**Live app: https://ryadlagdim.github.io/manga-arabic-translator/**

Manga and manhua pages go in with English lettering, come out with Arabic set inside the same bubbles. Everything runs in the browser: nothing is uploaded, and only the detected text leaves the device, to be translated.

Screenshots live on the site itself, which is the honest place to see it: open the live link, tap **Try a sample page**, then **Translate pages**.

## What it does

- Takes a whole chapter at once: drag in image files, or paste a WEBTOON episode link and let it pull the panels.
- Reads the text in each bubble locally with Tesseract, erases it, translates it, and draws the Arabic back in the same place, right to left.
- Reads and translates page by page as you scroll, in order, one page at a time.
- Keeps a window of pages in the DOM and reserves each page's height from its real pixel size, so a 63-panel chapter opens at once and the strip never jumps.
- Caches every finished page on the device (IndexedDB), so a second read is instant and an unchanged page is never read twice.
- Remembers the chapter and the page where you stopped.
- Keeps fixed Arabic spellings for names per series, so a character reads the same in every chapter.
- Exports the translated chapter as images (a ZIP) or as one PDF, in reading order.
- Dark, light or follow-system theme; the chrome hides when you tap the art and the choice is remembered.

## The pipeline

1. **Import.** Files, or a WEBTOON chapter. A chapter's panel list is read from the episode HTML and the images are streamed in through a Cloudflare Worker, because WEBTOON refuses to serve a panel without a webtoons.com `Referer` header, which a browser cannot set.
2. **Text detection.** Tesseract.js runs in a worker on a canvas of the page, upscaled for small lettering and capped at 2.4 megapixels per pass. When the plain pass looks thin, extra passes look for hand-lettered display text, and a component hunt scores cells of the page for lettering ink. An optional ONNX comic-text-detector model (RT-DETR-v2, Apache-2.0) can propose boxes first; it gets 6 seconds and is switched off for the session if it does not answer, so no page waits on it twice.
3. **Erase.** Detected lines are grouped into blocks and painted out of the bubble with the surrounding paper colour.
4. **Translate.** The blocks go to a free translation endpoint, Google first, MyMemory as the fallback, or Gemini with your own key. Names from the glossary are swapped for tokens before the request and put back afterwards, so the translator cannot mangle them.
5. **Typeset.** The Arabic is set inside each bubble's box, right to left, shrinking to fit or spilling over, in Cairo or Noto Naskh.

Every page has a 25-second budget. If a page has not produced a translation by then, the model path is dropped for that page, the heuristic path runs instead, and the model stays off for the rest of the session.

## Free tiers it depends on

- **GitHub Pages** for hosting: free for public repositories, 1 GB site size, 100 GB/month soft bandwidth, builds limited to 10 per hour. This site is one HTML file of about 150 KB.
- **Cloudflare Workers (free plan)** for the image proxy: 100,000 requests a day, no card required. One request per panel, so a 63-panel chapter is 63 requests.
- **jsDelivr** for Tesseract.js, its wasm core and the trained data, and for the Arabic web fonts. Free for open-source packages, cached by the browser after the first page.
- **Google Translate's free web endpoint** for translation, with **MyMemory** as the fallback (limited anonymous quota). No key, no card.
- **Workers AI (optional, free allocation)** is on the roadmap for the translation step: 10,000 Neurons a day on the Workers Free plan with no billing method. At roughly 5 to 9 Neurons a page for a small instruct model, that is in the order of a thousand pages a day. The site does not use it yet; the current engine is the default.

## Run it locally

The site is a static page, but it loads ES modules, so serve the folder instead of opening the file:

```
git clone https://github.com/Ryadlagdim/manga-arabic-translator
cd manga-arabic-translator
python3 -m http.server 8080
# open http://localhost:8080
```

To rebuild the single-file build that is actually deployed:

```
node tools/build-single-file.mjs      # writes dist/manga-arabic-translator.html
```

That file is a self-contained copy of `index.html`, `app.css` and every module in `js/`, in order. **A new module has to be added to `MODULES` in the build script**, or the bundle ships with calls to functions that do not exist.

## Deploy it

The deployed artefact is `dist/manga-arabic-translator.html` committed as `index.html` at the root of the `main` branch. GitHub Pages serves that branch directly, so a deploy is: build, replace `index.html`, commit, then confirm the live file's byte size matches the repo.

The image proxy is a separate Cloudflare Worker, `worker/worker.js`, deployed from the Cloudflare dashboard (Workers & Pages, create a Worker, paste the file, deploy). Its URL goes in the site's Settings under **Image proxy**.

## Limitations, honestly

- **Hand-lettered display text is still missed sometimes.** Outlined, angled sound effects and title lettering are the hardest case; the component hunt helps but does not catch everything.
- **The ML detector has not been measured here.** The 11 MB ONNX model downloads and verifies in 0.9 s from a normal connection, but it never completed in the test browser, so every measurement so far comes from the heuristic path. It is left in, behind its 6-second budget.
- **Free translation endpoints are literal.** Dialogue is translated line by line, so tone and pronouns can come out flat; Workers AI with page context is the intended fix and is not wired yet.
- **Arabic shaping depends on the font.** Cairo and Noto Naskh are bundled from a CDN; if that CDN is blocked the browser's own Arabic font takes over and the fit inside a bubble can be slightly off.
- **No OCR for Japanese or Chinese lettering quality yet.** Both can be selected as source languages, but the extra language data is bigger and the results are unproven.
- **The image proxy only allows WEBTOON hosts.** Other sites work only if they serve their images to a browser directly.
- **Nothing is uploaded, but the detected text is.** That is the whole privacy story: the pixels stay on the device, the words go to a translator.

## Layout

```
index.html                 markup (the deployed file is dist/manga-arabic-translator.html)
app.css                    all styles, dark and light
js/main.js                 app state, reader, queue, UI wiring
js/ocr.js                  Tesseract worker pool, passes, grouping
js/detect.js               ONNX detector and the component hunt
js/inpaint.js              erasing lettering, paper colour
js/render.js               Arabic typesetting inside the bubble
js/translate.js            Google, MyMemory, Gemini
js/glossary.js             fixed spellings per series
js/pdf.js                  chapter to PDF, no library
js/store.js                IndexedDB page cache
js/zip.js, js/util.js      small helpers
worker/worker.js           Cloudflare Worker: WEBTOON image proxy
tools/build-single-file.mjs the build
```

## Licence

MIT for this code. The detection model it can load is Apache-2.0; Tesseract is Apache-2.0.
