/** Small CLI for the exact same bridge guards exercised by authored controls. */
import fs from 'node:fs';
import { captureBridge, verifyBridge, measureNext } from './output-bridge-guards.mjs';

const [mode, ...args] = process.argv.slice(2);
if (mode === 'capture' && args.length === 3) {
  const [sourceRoot, namespace, logicalLink] = args;
  console.log(JSON.stringify(captureBridge({ sourceRoot, namespace, logicalLink })));
} else if (mode === 'verify' && args.length === 1) {
  const proof = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  verifyBridge(proof);
  console.log(JSON.stringify({ held: true, next: measureNext(proof.nextPath) }));
} else {
  throw new Error('Expected capture ROOT NAMESPACE LOGICAL_LINK or verify PROOF');
}
