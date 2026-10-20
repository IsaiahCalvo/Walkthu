/** Exact owned output bridge guards. No application or dependency writes. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function ordinaryDirectory(value) {
  assert.equal(path.resolve(value), value);
  const stat = fs.lstatSync(value);
  assert(stat.isDirectory() && !stat.isSymbolicLink(), value);
  assert.equal(fs.realpathSync(value), value);
  return { dev: stat.dev, ino: stat.ino, mode: stat.mode };
}

function exactLink(value, target) {
  const stat = fs.lstatSync(value);
  assert(stat.isSymbolicLink(), value);
  assert.equal(fs.readlinkSync(value), target);
  assert.equal(fs.realpathSync(value), target);
  return {
    dev: stat.dev, ino: stat.ino, mode: stat.mode, size: stat.size,
    mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs, nlink: stat.nlink,
    raw: fs.readlinkSync(value), resolved: fs.realpathSync(value),
  };
}

export function captureBridge({ sourceRoot, namespace, logicalLink }) {
  const source = ordinaryDirectory(sourceRoot);
  const installedPath = path.join(sourceRoot, 'node_modules');
  const installed = ordinaryDirectory(installedPath);
  const ownedNamespace = ordinaryDirectory(namespace);
  const nextPath = path.join(namespace, 'next');
  const next = ordinaryDirectory(nextPath);
  assert.deepEqual(fs.readdirSync(namespace).sort(), ['next', 'node_modules']);
  const bridgePath = path.join(namespace, 'node_modules');
  const bridge = exactLink(bridgePath, installedPath);
  const logical = exactLink(logicalLink, nextPath);
  return {
    schema: 'walkthu-owned-next-output-bridge/v1',
    sourceRoot, namespace, logicalLink, source, installedPath, installed,
    ownedNamespace, nextPath, next, bridgePath, bridge, logical,
  };
}

export function verifyBridge(expected) {
  assert.equal(expected.schema, 'walkthu-owned-next-output-bridge/v1');
  assert.deepEqual(captureBridge(expected), expected);
  return true;
}

/** Only this child output is counted. Sibling bridge and leaf links are not followed. */
export function measureNext(nextPath) {
  ordinaryDirectory(nextPath);
  let allocatedBytes = 0;
  let regularBytes = 0;
  let regularFiles = 0;
  let symlinksNotFollowed = 0;
  const pending = [nextPath];
  while (pending.length) {
    const directory = pending.pop();
    for (const name of fs.readdirSync(directory)) {
      const value = path.join(directory, name);
      const stat = fs.lstatSync(value);
      if (stat.isSymbolicLink()) {
        allocatedBytes += stat.blocks * 512;
        symlinksNotFollowed += 1;
      } else if (stat.isDirectory()) {
        allocatedBytes += stat.blocks * 512;
        pending.push(value);
      } else {
        assert(stat.isFile(), value);
        allocatedBytes += stat.blocks * 512;
        regularBytes += stat.size;
        regularFiles += 1;
      }
    }
  }
  return { allocatedBytes, regularBytes, regularFiles, symlinksNotFollowed };
}
