#!/usr/bin/env node
// Downloads every stored file in every Supabase Storage bucket into
// <out>/files/<bucket>/<path> and writes <out>/files-manifest.tsv
// (bucket, path, bytes). Used by .github/workflows/full-backup.yml before the
// suite move (KAL-577). Prints counts only: the repo's logs must not list
// customer file names.
//
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/full-backup-files.mjs <out>

import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const out = process.argv[2];
if (!url || !key || !out) {
  console.error('usage: SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… full-backup-files.mjs <out>');
  process.exit(2);
}

const headers = { apikey: key, Authorization: `Bearer ${key}` };

async function api(path, init = {}) {
  const res = await fetch(`${url}/storage/v1${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path.split('/').slice(0, 3).join('/')} -> ${res.status}`);
  return res;
}

// Storage lists one folder level at a time; entries without an id are folders.
async function* walk(bucket, prefix = '') {
  for (let offset = 0; ; offset += 1000) {
    const res = await api(`/object/list/${bucket}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
    });
    const entries = await res.json();
    for (const entry of entries) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) yield* walk(bucket, path);
      else yield { path, bytes: Number(entry.metadata?.size ?? 0) };
    }
    if (entries.length < 1000) return;
  }
}

const manifest = join(out, 'files-manifest.tsv');
await mkdir(out, { recursive: true });
await writeFile(manifest, 'bucket\tpath\tbytes\n');

const buckets = await (await api('/bucket')).json();
let files = 0;
let bytes = 0;
for (const { id: bucket } of buckets) {
  let bucketFiles = 0;
  for await (const { path, bytes: size } of walk(bucket)) {
    const res = await api(`/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`);
    const body = Buffer.from(await res.arrayBuffer());
    if (size && body.length !== size) throw new Error(`size mismatch in bucket ${bucket} (file ${bucketFiles + 1})`);
    const target = join(out, 'files', bucket, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
    await appendFile(manifest, `${bucket}\t${path}\t${body.length}\n`);
    bucketFiles += 1;
    bytes += body.length;
  }
  files += bucketFiles;
  console.log(`[full-backup] bucket ${bucket}: ${bucketFiles} files`);
}
console.log(`[full-backup] ${buckets.length} buckets, ${files} files, ${(bytes / 1e6).toFixed(1)} MB`);
