#!/usr/bin/env node
// Pulls this app's icons from the suite's one icon source (KAL-915).
//
// The drawings and colours live in the Survey repo, brand/icons/icons.mjs. Its
// build publishes a set per app at https://kalvoe.com/kal-voe/brand/icons/<app>/
// with an index.json of file hashes. This script copies that set into this repo
// before each build, so a new icon reaches this app on its next deploy.
//
// If the hosted set can't be reached (offline, or a hash doesn't match), the
// copies already in the repo stay as they are and the build goes on.
//   node scripts/sync-brand-icons.mjs            pull from the hosted set
//   node scripts/sync-brand-icons.mjs --from DIR pull from a local copy of the set
//   node scripts/sync-brand-icons.mjs --strict   fail instead of keeping old copies
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = 'walkthru';
const BASE = process.env.KAL_VOE_ICONS_URL || `https://kalvoe.com/kal-voe/brand/icons/${APP}/`;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Hosted file -> where it goes in this repo.
const TARGETS = {
  "favicon.svg": [
    "apps/web/public/favicon.svg",
    "apps/web/src/app/icon.svg"
  ],
  "favicon.ico": [
    "apps/web/public/favicon.ico",
    "apps/web/src/app/favicon.ico"
  ],
  "apple-touch-icon.png": [
    "apps/web/public/apple-touch-icon.png",
    "apps/web/src/app/apple-icon.png"
  ],
  "icon-192.png": "apps/web/public/icon-192.png",
  "icon-512.png": "apps/web/public/icon-512.png",
  "maskable-512.png": "apps/web/public/icon-maskable-512.png",
  "store-1024.png": "apps/mobile/assets/app-icon-1024.png",
  "adaptive-foreground-1024.png": "apps/mobile/assets/app-icon-foreground.png",
  "adaptive-monochrome-1024.png": "apps/mobile/assets/app-icon-monochrome.png"
};

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const fromIdx = args.indexOf('--from');
const fromDir = fromIdx >= 0 ? path.resolve(args[fromIdx + 1]) : null;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

async function get(name) {
  if (fromDir) return fs.readFileSync(path.join(fromDir, name));
  const res = await fetch(new URL(name, BASE), { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  const index = JSON.parse((await get('index.json')).toString('utf8'));
  if (index.app !== APP) throw new Error(`index.json is for ${index.app}, not ${APP}`);
  const files = new Map();
  for (const name of Object.keys(TARGETS)) {
    if (!index.files[name]) throw new Error(`the hosted set has no ${name}`);
    const buf = await get(name);
    if (sha(buf) !== index.files[name]) throw new Error(`${name} does not match its hash`);
    files.set(name, buf);
  }
  let changed = 0;
  for (const [name, dests] of Object.entries(TARGETS)) {
    for (const dest of [dests].flat()) {
      const abs = path.join(ROOT, dest);
      if (fs.existsSync(abs) && fs.readFileSync(abs).equals(files.get(name))) continue;
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, files.get(name));
      console.log(`brand icons: updated ${dest}`);
      changed++;
    }
  }
  console.log(`brand icons: ${changed ? `${changed} files updated` : 'already current'} (source ${index.sourceSha256.slice(0, 12)})`);
}

main().catch((err) => {
  console.warn(`brand icons: kept the copies in the repo (${err.message})`);
  if (strict) process.exit(1);
});
