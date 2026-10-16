// Original MIT. Bundle unchanged cached WASI runtime; no package installation or numerical execution.
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const esbuild = require(require.resolve('esbuild', { paths: [path.resolve(__dirname, '../..'), '/workspace/Walkthu'] }));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const cache = '/workspace/scratch/basalt-vio-browser-external';
function prepare(destination) {
  if (typeof destination !== 'string' || !path.isAbsolute(destination)) throw Error('absolute-fresh-external-output-directory-required');
  const repo = fs.realpathSync(path.resolve(__dirname, '../..'));
  const resolved = path.resolve(destination);
  const output = path.join(fs.realpathSync(path.dirname(resolved)), path.basename(resolved));
  if (output === repo || output.startsWith(repo + path.sep)) throw Error('generated-host-must-stay-external');
  fs.mkdirSync(output); // Exclusive fresh directory: a failed bundle cannot borrow old success evidence.
  const receiptPath = path.join(output, 'preparation.json');
  const receipt = { status: 'pending', numerical_estimator_executed: false, upstream_source_modified: false };
  const save = () => fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n'); save();
  try {
    const cachedReceipt = fs.readFileSync(path.join(cache, 'source-receipt.json'));
    const committedReceipt = fs.readFileSync(path.join(__dirname, '../basalt-vio-browser/source-receipt.json'));
    if (!cachedReceipt.equals(committedReceipt)) throw Error('cached-shim-receipt-mismatch');
    const upstream = JSON.parse(cachedReceipt);
    if (upstream.pin !== 'b068ec2c22d68581c48f2592f8cca1681bf71a98') throw Error('unexpected-shim-pin');
    for (const [name, identity] of Object.entries(upstream.files)) {
      const bytes = fs.readFileSync(path.join(cache, 'source', name));
      if (bytes.length !== identity.bytes || sha(bytes) !== identity.sha256) throw Error('shim-source-mismatch:' + name);
    }
    const sources = ['host.ts', 'client.mjs', 'protocol.md', 'prepare.cjs'].map(name => path.join(__dirname, name));
    sources.push(path.join(__dirname, '../basalt-vio-browser/host.ts'),path.join(__dirname,'../basalt-vio-reactor/client.mjs'));
    receipt.sources_sha256 = Object.fromEntries(sources.map(file => [path.relative(repo, file), sha(fs.readFileSync(file))]));
    receipt.shim_receipt_sha256 = sha(cachedReceipt); receipt.esbuild_version = esbuild.version;
    save(); const started = performance.now(), bundlePath = path.join(output, 'host.js');
    esbuild.buildSync({ entryPoints: [path.join(__dirname, 'host.ts')], bundle: true, format: 'iife',
      globalName: 'WalkthuBasaltReactor', target: 'es2022', outfile: bundlePath,
      alias: { 'walkthu-wasi-shim': path.join(cache, 'source/src/index.ts') }, legalComments: 'inline' });
    receipt.bundle_wall_ms = performance.now() - started;
    if (receipt.bundle_wall_ms > 30000) throw Error('host-preparation-budget-exceeded');
    for (const [file, expected] of Object.entries(receipt.sources_sha256))
      if (sha(fs.readFileSync(path.join(repo, file))) !== expected) throw Error('source-changed-during-bundle:' + file);
    for (const [name, identity] of Object.entries(upstream.files))
      if (sha(fs.readFileSync(path.join(cache, 'source', name))) !== identity.sha256) throw Error('shim-source-changed-during-bundle:' + name);
    receipt.status = 'completed'; receipt.bundle_path = bundlePath;
    receipt.bundle_sha256 = sha(fs.readFileSync(bundlePath)); receipt.bundle_bytes = fs.statSync(bundlePath).size;
    save(); return receipt;
  } catch (error) { receipt.status = 'failed'; receipt.failure = String(error.message || error); save(); throw error; }
}
module.exports = { prepare };
if (require.main === module) {
  try { console.log(JSON.stringify(prepare(process.argv[2]))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
