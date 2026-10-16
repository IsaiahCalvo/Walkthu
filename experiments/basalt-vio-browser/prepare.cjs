// Original MIT. No package installation or upstream source modification.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const esbuild = require('esbuild');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const upstream = '/workspace/scratch/basalt-vio-browser-external';
const dest = path.join(upstream, 'host.js');
const receipt = JSON.parse(fs.readFileSync(path.join(upstream, 'source-receipt.json')));
for (const [name, identity] of Object.entries(receipt.files)) {
  const bytes = fs.readFileSync(path.join(upstream, 'source', name));
  if (bytes.length !== identity.bytes || sha(bytes) !== identity.sha256) throw Error('shim-source-mismatch:' + name);
}
const started = performance.now();
esbuild.buildSync({ entryPoints: [path.join(__dirname, 'host.ts')], bundle: true, format: 'iife',
  globalName: 'WalkthuBasaltHost', target: 'es2022', outfile: dest,
  alias: { 'walkthu-wasi-shim': path.join(upstream, 'source/src/index.ts') }, legalComments: 'inline' });
const elapsed = performance.now() - started;
if (elapsed > 120000) throw Error('preparation-budget-exceeded');
const result = { host_source_sha256: sha(fs.readFileSync(path.join(__dirname, 'host.ts'))),
  protocol_sha256: sha(fs.readFileSync(path.join(__dirname, 'protocol.md'))),
  shim_receipt_sha256: sha(fs.readFileSync(path.join(upstream, 'source-receipt.json'))),
  bundle_sha256: sha(fs.readFileSync(dest)), bundle_bytes: fs.statSync(dest).size,
  esbuild_version: esbuild.version, bundle_wall_ms: elapsed, upstream_source_modified: false };
fs.writeFileSync(path.join(upstream, 'preparation.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
