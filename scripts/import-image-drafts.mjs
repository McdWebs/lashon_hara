#!/usr/bin/env node
// Sends the upgraded photos to the admin as DRAFTS (nothing in the store changes until you confirm in the admin).
//   node scripts/import-image-drafts.mjs [--api http://localhost:PORT] [--dir <upgraded folder>] [--limit N]
// File names look like "<name> - <productId> - <photo number>.png"; photo 1 = the product's first photo.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const line of readFileSync(join(root, '.env'), 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const API = opt('api', `http://localhost:${process.env.PORT || 4000}`).replace(/\/$/, '') + '/api/admin';
const DIR = opt('dir', join(homedir(), 'Desktop/lashon-hara-images-upgraded'));
const LIMIT = Number(opt('limit', 0));

async function req(path, init = {}, token) {
  const res = await fetch(API + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${data.error ?? ''}`);
  return data;
}

const { token } = await req('/login', { method: 'POST', body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }) });

let files = [];
for (const c of readdirSync(DIR)) {
  if (!statSync(join(DIR, c)).isDirectory()) continue;
  for (const f of readdirSync(join(DIR, c))) if (/\.(png|jpe?g)$/i.test(f)) files.push(join(DIR, c, f));
}
if (LIMIT) files = files.slice(0, LIMIT);
console.log(`${files.length} photos -> ${API}`);

let ok = 0, bad = 0;
for (const file of files) {
  const m = file.match(/ - (\d+) - (\d+)\.(png|jpe?g)$/i);
  if (!m) { console.log('skip (name):', file); continue; }
  try {
    const data = readFileSync(file);
    const type = /\.png$/i.test(file) ? 'image/png' : 'image/jpeg';
    const signed = await req('/product-images/sign', { method: 'POST', body: JSON.stringify({ contentType: type, size: data.length }) }, token);
    const up = await fetch(signed.uploadUrl, { method: 'PUT', headers: { 'Content-Type': type }, body: data });
    if (!up.ok) throw new Error('upload ' + up.status);
    const key = new URL(signed.url).pathname.replace(/^\//, '');
    await req('/image-drafts', { method: 'POST', body: JSON.stringify({ productId: Number(m[1]), index: Number(m[2]) - 1, url: signed.url, key }) }, token);
    ok++;
    console.log(`ok [${ok}] ${m[1]} #${m[2]}`);
  } catch (e) { bad++; console.log(`FAIL ${m[1]} #${m[2]}: ${e.message}`); }
}
console.log(`finished: ${ok} drafts, ${bad} failed`);
