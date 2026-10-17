// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { ORB_EXTRACTOR_PROFILE, ORB_EXTRACTOR_PROFILE_SHA256 } from './extractor-profile.mjs';
const sha = value => createHash('sha256').update(value).digest('hex');
export function verifyOrbSources() {
  const manifest = JSON.parse(readFileSync(new URL('./vendor-orb/sources.json', import.meta.url), 'utf8'));
  for (const entry of manifest.files) {
    const bytes = readFileSync(new URL(entry.path, import.meta.url));
    if (bytes.length !== entry.bytes || sha(bytes) !== entry.sha256) throw Error('orb-source-pin:' + entry.path);
  }
  const raw = readFileSync(new URL('./vendor-orb/jsfeat_orb.js.txt', import.meta.url));
  const gitBlob = createHash('sha1').update('blob ' + raw.length + '\0').update(raw).digest('hex');
  if (gitBlob !== manifest.upstream.gitBlobSha1) throw Error('orb-original-git-blob');
  const wrapper = readFileSync(new URL('./vendor-orb/orb-wrapper.mjs', import.meta.url));
  const inverse = Buffer.concat([Buffer.from(manifest.wrapper.prefix), raw, Buffer.from(manifest.wrapper.suffix)]);
  if (!wrapper.equals(inverse)) throw Error('orb-wrapper-exact-inverse');
  const profile = readFileSync(new URL('./extractor-profile.json', import.meta.url), 'utf8');
  if (sha(profile) !== ORB_EXTRACTOR_PROFILE_SHA256 || JSON.stringify(JSON.parse(profile)) !== JSON.stringify(ORB_EXTRACTOR_PROFILE)) throw Error('orb-profile-hash-and-declaration');
  const module = '// SPDX-License-Identifier: MIT\n// Declared processing profile, not runtime or hardware attestation.\n' +
    'export const ORB_EXTRACTOR_PROFILE_SHA256 = ' + JSON.stringify(ORB_EXTRACTOR_PROFILE_SHA256) + ';\n' +
    'export const ORB_EXTRACTOR_PROFILE = Object.freeze(' + profile.trimEnd() + ');\n';
  if (readFileSync(new URL('./extractor-profile.mjs', import.meta.url), 'utf8') !== module) throw Error('orb-profile-module-exact-inverse');
  return Object.freeze({ status: 'pass', filesVerified: manifest.files.length,
    originalOrbGitBlob: gitBlob, wrapperExactInverse: true, declaredProfileSha256: ORB_EXTRACTOR_PROFILE_SHA256 });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(verifyOrbSources()));
}
