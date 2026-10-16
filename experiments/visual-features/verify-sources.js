import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const base = new URL('./vendor/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('sources.json', base)));
for (const entry of manifest.files) {
  const bytes = readFileSync(new URL(entry.path.split('/').at(-1), base));
  if (bytes.length !== entry.bytes || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw Error(`Source mismatch: ${entry.path}`);
}
const names = ['jsfeat.js', 'jsfeat_struct.js', 'jsfeat_cache.js', 'jsfeat_imgproc.js', 'jsfeat_fast_corners.js', 'jsfeat_optical_flow_lk.js', 'jsfeat_export.js'];
const exact = Buffer.concat(names.flatMap((name, i) => [ ...(i ? [Buffer.from('\n')] : []), readFileSync(new URL(name + '.txt', base)) ]));
if (!readFileSync(new URL('jsfeat-selected.cjs', base)).equals(exact)) throw Error('Vendored bundle differs from exact selected-source concatenation');
console.log(JSON.stringify({ files: manifest.files.length, bundleBytes: exact.length, bundleSha256: createHash('sha256').update(exact).digest('hex') }));
