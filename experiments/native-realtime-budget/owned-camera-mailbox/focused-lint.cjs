// SPDX-License-Identifier: MIT
// Fail closed when even one requested source is ignored by the actual configuration.
const path = require('node:path');
async function main() {
  const [root, ...files] = process.argv.slice(2);
  if (!root || files.length !== 10 || new Set(files).size !== files.length) throw Error('focused-lint-targets');
  const { ESLint } = require(path.join(root, 'node_modules/eslint'));
  const eslint = new ESLint({ cwd: root, overrideConfigFile: path.join(root, 'apps/web/eslint.config.mjs') });
  const admission = await Promise.all(files.map(async file => ({ file, ignored: await eslint.isPathIgnored(file) })));
  console.log(JSON.stringify({ kind: 'actual-eslint-target-admission', admission }));
  if (admission.some(row => row.ignored)) throw Error('focused-lint-target-ignored');
  const results = await eslint.lintFiles(files);
  if (results.length !== files.length || files.some(file => !results.some(row => row.filePath === path.resolve(file)))) throw Error('focused-lint-target-missing');
  console.log(await (await eslint.loadFormatter('stylish')).format(results));
  const summary = { files: results.length, errors: results.reduce((n, row) => n + row.errorCount, 0), warnings: results.reduce((n, row) => n + row.warningCount, 0) };
  console.log(JSON.stringify({ kind: 'actual-eslint-summary', ...summary }));
  process.exitCode = summary.errors ? 1 : 0;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
