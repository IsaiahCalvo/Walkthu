const { spawnSync } = require('node:child_process');
process.chdir(__dirname);
const windows = process.platform === 'win32';
function run(command, args, capture = false) {
  return spawnSync(windows ? `${command}.cmd` : command, args, {
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8', shell: windows,
  });
}
function required(command, args) {
  const result = run(command, args);
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
required('npm', ['ci', '--no-audit', '--no-fund']);
console.log('Use the same Expo account here and in Expo Go on your iPhone.');
const account = run('npx', ['expo', 'whoami'], true);
if (account.status !== 0 || !account.stdout?.trim() || account.stdout.includes('Not logged in')) {
  required('npx', ['expo', 'login']);
}
required('npm', ['start']);
