const fs = require('node:fs');

function readPublisherToken(file, environmentToken) {
  if (environmentToken?.trim()) return environmentToken.trim();
  if (!fs.existsSync(file)) return undefined;
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0) {
    throw new Error('Publisher credential must be a private regular file (mode 0600).');
  }
  return fs.readFileSync(file, 'utf8').trim() || undefined;
}

module.exports = { readPublisherToken };
