#!/usr/bin/env node
// Bulk-upgrade product photos with Gemini.
//   node scripts/upgrade-images.mjs "Rings" --limit 5      (pilot)
//   node scripts/upgrade-images.mjs all                    (everything)
// Options: --concurrency 4  --in <dir>  --out <dir>  --force
// Step 1: a Gemini vision model describes the product (and says if it carries the slogan).
// Step 2: the image model recreates it as a studio ad photo using the shared template below.
// Originals are never touched; results go to the output folder; finished files are skipped on re-run.
import { readFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, extname, basename, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const line of readFileSync(join(root, '.env'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) throw new Error('GEMINI_API_KEY missing (.env)');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const target = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) || 'all';
const LIMIT = Number(opt('limit', 0));
const CONC = Number(opt('concurrency', 4));
const IN = opt('in', join(homedir(), 'Desktop/lashon-hara-images'));
const OUT = opt('out', join(homedir(), 'Desktop/lashon-hara-images-upgraded'));
const FORCE = args.includes('--force');
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image';
const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-3.5-flash';
const API = 'https://generativelanguage.googleapis.com/v1beta/models';

const SPELLING = `Spelling rule: wherever the slogan "לא מדבר אליי!" appears, the word אליי is alef-lamed-yod-yod (א ל י י) with exactly TWO yods, followed by exactly ONE exclamation mark. Do not turn a yod into an exclamation mark and do not add a second exclamation mark. Do not translate or alter any other text.`;

const buildPrompt = (product, hasSlogan) => `Use the attached photo as the reference for the product. Recreate it as a high-end professional advertising photograph, shot on a styled studio set. Keep the product's shape, colors, materials and the print/engraving design identical to the reference: same fonts, colors, layout, size and position. Do not redraw, restyle or invent any part of the design.
${hasSlogan ? SPELLING + '\n' : 'Do not translate or alter any text on the product.\n'}Show only the product: no people, no hands, no props, no other objects.

Scene: the product placed on a polished light-gray stone surface with a very soft reflection beneath it. Behind it, a smooth silver-to-white seamless backdrop with a gentle gradient glow.
Lighting: professional three-light studio setup. Large soft key light from the upper left, subtle fill from the right, and a crisp rim light along the top edges that separates the product from the background. Realistic soft shadows, visible material texture, true-to-life colors, no color cast.
Camera: 85mm lens look, f/4 to f/5.6, slight low-to-mid angle (about 20 degrees above the surface), the product sharp with any print fully readable, subtle depth of field in the background. Cinematic, clean, premium catalog look, like a commercial campaign shot.
Composition: the product is the clear hero, slightly off-center using the rule of thirds, filling about 65% of the frame. Vertical 4:5 aspect ratio, ultra-detailed, photorealistic.
Do not add: text, watermarks, logos other than the original print, or any extra writing. Do not change the product's colors, shape or print.
${hasSlogan ? 'Final check: the slogan has two yods and one exclamation mark, and the print matches the reference.\n' : 'Final check: the product matches the reference exactly.\n'}Product: ${product} Use only one item, not a collage.`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(model, body, tries = 7) {
  for (let t = 1; ; t++) {
    const res = await fetch(`${API}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    const txt = await res.text();
    if (t >= tries || ![429, 500, 503].includes(res.status)) throw new Error(`${res.status} ${txt.slice(0, 300)}`);
    await sleep(4000 * t);
  }
}

const mime = (f) => ({ '.png': 'image/png', '.webp': 'image/webp' }[extname(f).toLowerCase()] || 'image/jpeg');

async function describe(b64, type) {
  const r = await call(TEXT_MODEL, {
    contents: [{ parts: [
      { inline_data: { mime_type: type, data: b64 } },
      { text: 'This is a product photo from a Hebrew online store ("לשון הרע לא מדבר אליי" campaign). Return JSON: {"product": one or two English sentences describing exactly the product for a photographer (type, colors, materials, finish, and what is printed/engraved and where; if a face/graphic/Hebrew label is on it, describe it and quote the Hebrew exactly), "has_slogan": true only if the Hebrew slogan "לא מדבר אליי" is visible on the product}' },
    ] }],
    generationConfig: { responseMimeType: 'application/json' },
  });
  return JSON.parse(r.candidates[0].content.parts[0].text);
}

async function upgrade(file, outFile) {
  const type = mime(file);
  const b64 = readFileSync(file).toString('base64');
  const d = await describe(b64, type);
  const r = await call(IMAGE_MODEL, {
    contents: [{ parts: [
      { text: buildPrompt(d.product, !!d.has_slogan) },
      { inline_data: { mime_type: type, data: b64 } },
    ] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:5' } },
  });
  const part = r.candidates?.[0]?.content?.parts?.find((p) => (p.inlineData || p.inline_data));
  if (!part) throw new Error('no image returned: ' + JSON.stringify(r).slice(0, 300));
  const data = (part.inlineData || part.inline_data).data;
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, Buffer.from(data, 'base64'));
  if (args.includes('--notes')) writeFileSync(outFile.replace(/\.[^.]+$/, '.txt'), `${d.product}\nslogan: ${d.has_slogan}\n`);
}

const cats = readdirSync(IN).filter((c) => statSync(join(IN, c)).isDirectory() && (target === 'all' || c === target));
if (!cats.length) throw new Error(`No category "${target}" in ${IN}`);
let jobs = [];
for (const c of cats) {
  let files = readdirSync(join(IN, c)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
  if (LIMIT) files = files.slice(0, LIMIT);
  for (const f of files) {
    const out = join(OUT, c, basename(f, extname(f)) + '.jpg');
    if (FORCE || !existsSync(out)) jobs.push({ f: join(IN, c, f), out });
  }
}
console.log(`${jobs.length} images to do, ${CONC} at a time. Output: ${OUT}`);
let done = 0, failed = 0;
await Promise.all(Array.from({ length: CONC }, async () => {
  while (jobs.length) {
    const j = jobs.shift();
    try { await upgrade(j.f, j.out); done++; console.log(`ok   [${done}] ${basename(j.out)}`); }
    catch (e) { failed++; console.log(`FAIL ${basename(j.f)}: ${e.message}`); }
  }
}));
console.log(`finished: ${done} ok, ${failed} failed`);
