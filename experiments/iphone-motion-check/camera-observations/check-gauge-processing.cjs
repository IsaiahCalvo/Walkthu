'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

/** Build-time source declaration only: this does not attest native execution. */
function checkGaugeProcessing(frontend) {
  const manifest = require('./live-gauge-processing.json');
  const rows = manifest.sources.map(row => {
    const file = row.root === 'frontend' ? path.join(frontend, row.path) : path.join(__dirname, row.path);
    const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (hash !== row.sha256) throw Error(`Camera gauge declared source changed: ${row.root}/${row.path}`);
    return row;
  });
  const hash = crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  if (hash !== manifest.processingImplementationSha256) throw Error('Camera gauge source declaration mismatch');
  return hash;
}
module.exports = { checkGaugeProcessing };
