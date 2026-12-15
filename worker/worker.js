// manga-img-proxy — a five-line idea in one file.
//
// WEBTOON serves its panels from webtoon-phinf.pstatic.net, which refuses any
// request without a webtoons.com Referer. A browser cannot set that header, and
// no public image proxy sends it, so the page cannot read the pixels. This
// Worker fetches the panel with the header and hands the bytes back with
// permissive CORS, which is all the translator needs.
//
// The same Worker also translates: POST /translate with {lines, context}.
//
// Deploy: dash.cloudflare.com → Workers & Pages → Create → Worker → paste this
// file → Save and Deploy. The URL is https://<worker-name>.<account>.workers.dev
// Use it as: https://<worker>.workers.dev/?url=<encoded panel url>

const ALLOWED_HOSTS = [
  'webtoon-phinf.pstatic.net',
  'webtoons-static.pstatic.net',
  'swebtoon-phinf.pstatic.net',
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Max-Age': '86400',
};

const fail = (message, status) =>
  new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });


/* ------------------------------------------------------------- translation */

const MODEL = '@cf/meta/llama-3.1-8b-instruct-fp8-fast';

async function digest(text) {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function buildPrompt(lines, context) {
  return [
    'You translate manga dialogue from English into Modern Standard Arabic.',
    'The lines all come from one page, in reading order, so keep them connected as dialogue: pronouns and tone should carry across lines.',
    'Keep character names as they are written, keep the register of speech (shouting stays shouting), and never explain or transliterate.',
    context ? `Page context: ${context}` : '',
    `Return ONLY a JSON array of ${lines.length} strings: the Arabic for each input line, in the same order.`,
    `Input: ${JSON.stringify(lines)}`,
  ].filter(Boolean).join('\n');
}

function parseArray(text, count) {
  const raw = String(text || '');
  const start = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  if (start !== -1 && end > start) {
    try {
      const arr = JSON.parse(raw.slice(start, end + 1));
      if (Array.isArray(arr)) return arr.map((x) => String(x || ''));
    } catch { /* fall through */ }
  }
  const lines = raw.split('\n').map((s) => s.replace(/^\s*[-*\d.]+\s*/, '').trim()).filter(Boolean);
  return lines.length === count ? lines : null;
}

async function translate(body, env) {
  const lines = Array.isArray(body.lines) ? body.lines.slice(0, 40).map((s) => String(s).slice(0, 400)) : [];
  const context = String(body.context || '').slice(0, 700);
  if (!lines.length) return fail('no lines', 400);
  if (!env || !env.AI) return fail('no AI binding on this Worker', 501);

  const kv = env.TRANSLATIONS || null;
  const out = new Array(lines.length).fill('');
  const missing = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!kv) { missing.push(i); continue; }
    try {
      const hit = await kv.get(`ar:${await digest(lines[i])}`);
      if (hit) out[i] = hit; else missing.push(i);
    } catch { missing.push(i); }
  }
  let cached = lines.length - missing.length;

  if (missing.length) {
    const input = missing.map((i) => lines[i]);
    let reply;
    try {
      reply = await env.AI.run(MODEL, { prompt: buildPrompt(input, context), max_tokens: 1024 });
    } catch (e) {
      const message = String((e && e.message) || e);
      // the free allocation resets at 00:00 UTC; the site falls back on this
      if (/quota|rate|429|neurons/i.test(message)) return fail('quota', 429);
      return fail(`ai failed: ${message.slice(0, 120)}`, 502);
    }
    const text = reply && (reply.response || reply.result || '');
    const arr = parseArray(text, input.length);
    if (!arr) return fail('model did not answer with a list', 502);
    for (let k = 0; k < missing.length; k += 1) {
      const i = missing[k];
      const value = (arr[k] || '').trim();
      out[i] = value;
      if (kv && value) { try { await kv.put(`ar:${await digest(lines[i])}`, value, { expirationTtl: 60 * 60 * 24 * 30 }); } catch { /* cache is a bonus */ } }
    }
  }

  return new Response(JSON.stringify({ translations: out, cached, model: MODEL }), {
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const path = new URL(request.url).pathname;
    if (path === '/translate') {
      if (request.method !== 'POST') return fail('POST only', 405);
      let body;
      try { body = await request.json(); } catch { return fail('bad json', 400); }
      return translate(body, env);
    }
    if (request.method !== 'GET') return fail('method not allowed', 405);

    const target = new URL(request.url).searchParams.get('url');
    if (!target) return fail('missing ?url=', 400);

    let parsed;
    try {
      parsed = new URL(target);
    } catch {
      return fail('bad url', 400);
    }
    if (parsed.protocol !== 'https:') return fail('https only', 400);
    if (!ALLOWED_HOSTS.includes(parsed.hostname)) return fail(`host not allowed: ${parsed.hostname}`, 403);

    const upstream = await fetch(parsed.toString(), {
      headers: {
        Referer: 'https://www.webtoons.com/',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      cf: { cacheTtl: 86400, cacheEverything: true },
    });

    if (!upstream.ok) return fail(`upstream ${upstream.status}`, 502);

    const type = upstream.headers.get('content-type') || '';
    if (!type.startsWith('image/')) return fail(`upstream sent ${type || 'no type'}`, 415);

    return new Response(upstream.body, {
      headers: {
        ...CORS,
        'Content-Type': type,
        'Cache-Control': 'public, max-age=86400',
      },
    });
  },
};
