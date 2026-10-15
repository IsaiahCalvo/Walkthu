import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import QRCode from 'qrcode';
import publisherAuth from './publisher-auth.cjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(directory, 'app.json');
const branchName = 'phone-lab';
const owner = 'isaiahcalvo';
const protectedSurveyProject = '7522d24f-7afd-4d5b-a5c0-58f2ea863c28';
const windows = process.platform === 'win32';
let expoToken;

function loadPublisherToken() {
  const file = path.join(os.homedir(), '.config', 'walkthu', 'expo-token');
  return publisherAuth.readPublisherToken(file, process.env.EXPO_TOKEN);
}

function run(command, args, capture = false) {
  const childEnvironment = { ...process.env, CI: '1' };
  delete childEnvironment.EXPO_TOKEN;
  if (command === 'npx' && args.includes('eas-cli@latest') && expoToken) childEnvironment.EXPO_TOKEN = expoToken;
  const result = spawnSync(windows && ['npm', 'npx'].includes(command) ? `${command}.cmd` : command, args, {
    cwd: directory, encoding: 'utf8', shell: windows,
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    env: childEnvironment,
  });
  if (result.error || result.status !== 0) throw new Error(`${command} ${args[0]} failed. ${capture ? result.stderr?.trim() || result.stdout?.trim() || '' : ''}`);
  return result.stdout?.trim();
}

function readConfig() {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  if (config.expo.slug !== 'walkthu-motion-check' || config.expo.owner !== owner) throw new Error('Refusing to publish an unexpected app/account configuration.');
  if (config.expo.extra?.eas?.projectId === protectedSurveyProject) throw new Error('Refusing to publish this experiment into Survey.');
  if (config.expo.ios?.runtimeVersion !== 'exposdk:57.0.0') throw new Error('The Expo Go iOS runtime must be SDK 57.');
  return config;
}

try {
  let config = readConfig();
  if (process.argv.includes('--check')) {
    console.log(JSON.stringify({ owner, app: config.expo.slug, branch: branchName, linkedToOwnProject: Boolean(config.expo.extra?.eas?.projectId), protectedSurveyProjectExcluded: true }));
    process.exit(0);
  }
  expoToken = loadPublisherToken();
  const account = run('npx', ['--yes', 'eas-cli@latest', 'whoami'], true);
  if (account !== owner) throw new Error(`Expo authentication for ${owner} is required in this execution environment. No password or token should be sent in chat.`);

  if (process.argv.includes('--initialize')) {
    run('npx', ['--yes', 'eas-cli@latest', 'project:init', '--account', owner, '--force', '--non-interactive']);
    config = readConfig();
    const id = config.expo.extra?.eas?.projectId;
    if (!id) throw new Error('No project ID returned.');
    config.expo.updates = { ...config.expo.updates, url: `https://u.expo.dev/${id}` };
    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
    console.log('Own project linked. Review and commit app.json, then run the publisher. No paid build is required.');
    process.exit(0);
  }

  const id = config.expo.extra?.eas?.projectId;
  if (!id || config.expo.updates?.url !== `https://u.expo.dev/${id}`) throw new Error('Initialize the dedicated lab project before publishing.');
  const dirty = run('git', ['status', '--porcelain'], true);
  if (dirty) throw new Error('Publish only a reviewed, committed, clean worktree.');
  const commit = run('git', ['rev-parse', 'HEAD'], true);
  run('npx', ['--yes', 'eas-cli@latest', 'update', '--branch', branchName, '--platform', 'ios', '--environment', 'preview', '--message', `motion-lab:${commit}`, '--non-interactive']);
  const branch = JSON.parse(run('npx', ['--yes', 'eas-cli@latest', 'branch:view', branchName, '--json', '--non-interactive'], true));
  if (typeof branch.id !== 'string' || branch.name !== branchName) throw new Error('Unexpected branch metadata; no QR was generated.');
  const url = `exp://u.expo.dev/${id}/branch/${branch.id}`;
  await QRCode.toFile(path.join(directory, 'phone-qr.png'), url, { width: 600, margin: 4 });
  fs.writeFileSync(path.join(directory, 'phone-link.json'), `${JSON.stringify({ url, projectId: id, branchId: branch.id, commit }, null, 2)}\n`);
  console.log(`Permanent phone link: ${url}`);
  console.log('QR: phone-qr.png. Later compatible updates use the same branch/link. Reopen the app to fetch them.');
} catch (error) {
  console.error(`PHONE PUBLISH NOT COMPLETED: ${error.message}`);
  process.exitCode = 1;
}
