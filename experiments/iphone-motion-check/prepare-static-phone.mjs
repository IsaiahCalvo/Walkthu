import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

const root = path.dirname(fileURLToPath(import.meta.url));
const origin = new URL(process.argv[2] || 'https://walkthu-phone-lab.vercel.app');
if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) {
  throw new Error('Provide an HTTPS origin without credentials, query, or path.');
}
const exported = path.join(root, 'dist-phone');
const output = path.join(root, 'phone-site');
const metadata = JSON.parse(await readFile(path.join(exported, 'metadata.json'), 'utf8'));
const ios = metadata.fileMetadata?.ios;
if (!ios?.bundle?.endsWith('.js')) {
  throw new Error('Export iOS with --no-bytecode: Expo Go rejects self-hosted Hermes bytecode.');
}
if (ios.assets.length) throw new Error('This small sensor lab expects no bundled assets. Add verified asset hosting before publishing assets.');
const exportedBundle = await readFile(path.join(exported, ios.bundle));
// Metro can remove source comments. Keep the selected frontend's required notices
// inside the distributed JS rather than depending on a later network request.
const noticeFiles = [
  path.join(root, 'camera-observations/LICENSE'),
  path.join(root, '../visual-features/vendor/JSFEAT-LICENSE'),
  path.join(root, '../visual-features/vendor/OPENCV-2.4.13.7-LICENSE'),
  path.join(root, '../visual-features/vendor/OPENCV-LK-NOTICE.txt'),
  path.join(root, '../visual-descriptor-recovery/vendor-orb/OPENCV-ORB-NOTICE.txt'),
  path.join(root, 'camera-observations/gauge-worker/vendor-notices/REACT-NATIVE-WEBVIEW-MIT-LICENSE'),
];
const notices = await Promise.all(noticeFiles.map(file => readFile(file, 'utf8')));
const noticePrefix = notices.map(text => text.split(/\r?\n|\u2028|\u2029/).map(line => `// ${line}`).join('\n')).join('\n//\n') + '\n';
const bundle = Buffer.concat([Buffer.from(noticePrefix, 'utf8'), exportedBundle]);
const digest = createHash('sha256').update(bundle).digest('hex');
const bundleName = `${digest}.js`;
const link = `exps://${origin.host}/manifest.json`;
const manifest = {
  id: randomUUID(), createdAt: new Date().toISOString(), runtimeVersion: 'exposdk:57.0.0',
  launchAsset: { key: digest, hash: createHash('sha256').update(bundle).digest('base64url'), contentType: 'application/javascript', url: `${origin.origin}/bundles/${bundleName}` },
  assets: [], metadata: {},
  extra: {
    scopeKey: '@anonymous/walkthu-motion-check-selfhosted',
    expoClient: { name: 'Walkthu Walking Test', slug: 'walkthu-motion-check-selfhosted', version: '0.5.0', sdkVersion: '57.0.0', orientation: 'portrait' },
    expoGo: {},
  },
};
await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, 'bundles'), { recursive: true });
await writeFile(path.join(output, 'bundles', bundleName), bundle);
await writeFile(path.join(output, 'manifest.json'), JSON.stringify(manifest));
await QRCode.toFile(path.join(output, 'phone-qr.png'), link, { width: 480, margin: 3 });
await writeFile(path.join(root, 'phone-link.json'), JSON.stringify({ url: link, website: origin.origin, updateId: manifest.id, bundleSha256: digest }, null, 2));
await writeFile(path.join(output, 'vercel.json'), JSON.stringify({
  version: 2, framework: null,
  headers: [
    { source: '/manifest.json', headers: [
      { key: 'expo-protocol-version', value: '0' },
      { key: 'expo-sfv-version', value: '0' },
      { key: 'Content-Type', value: 'application/expo+json' },
      { key: 'Cache-Control', value: 'no-store, max-age=0' },
    ] },
    { source: '/bundles/(.*)', headers: [
      { key: 'Content-Type', value: 'application/javascript' },
      { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
    ] },
  ],
}, null, 2));
await writeFile(path.join(output, 'index.html'), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Walkthu phone test</title>
<style>body{font:18px/1.5 system-ui,sans-serif;max-width:600px;margin:50px auto;padding:0 22px;color:#173047;background:#f5f8fa}a{display:inline-block;padding:14px 22px;background:#126f70;color:white;border-radius:10px;text-decoration:none}img{display:block;width:260px;max-width:100%;margin:20px 0}small{color:#506477}</style>
<h1>Walkthu phone test</h1><p>Open this free sensor experiment in Expo Go on your iPhone.</p>
<a href="${link}">Open in Expo Go</a><img src="/phone-qr.png" alt="Scan to open the Walkthu sensor experiment in Expo Go">
<p>Press Play and allow requested phone permissions. Mark left/right turns, Pause when you stop walking, then Play to continue. Mark Back at start, press Stop, then Send test.</p>
<p>This is a three-minute sensor check. It does not yet show your position on a floor plan. Send test delivers motion and permitted location to your private research inbox. Unsent stopped tests are saved on your phone for retry.</p>
<p>The camera check is optional. It processes images on your phone and sends only quality/status summaries, without images or a position estimate.</p>
<small>Requires Expo Go with SDK 57 support. Reopen the same experience for compatible updates. No TestFlight or paid developer membership.</small></html>`);
console.log(JSON.stringify({ output, link, updateId: manifest.id, bundleBytes: bundle.length, bundleSha256: digest,
  exportedBundleSha256: createHash('sha256').update(exportedBundle).digest('hex'), noticePrefixBytes: Buffer.byteLength(noticePrefix) }));
