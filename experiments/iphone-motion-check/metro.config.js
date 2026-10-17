const path = require('node:path');
const fs = require('node:fs');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// Isolated cloud exports can select the canonical reviewed frontend without copying vendor code.
const frontend = process.env.WALKTHU_VISUAL_FEATURES_PATH || path.resolve(__dirname, '../visual-features');
require('./camera-observations/check-gauge-processing.cjs').checkGaugeProcessing(frontend);
require('./camera-observations/gauge-worker/source-check.cjs').checkWorkerSource();
config.watchFolders = [...(config.watchFolders || []), frontend,
  path.resolve(__dirname, '..'), path.resolve(__dirname, '../../apps/mobile/src/indoor/live-gauge')];
// Metro must be able to read a symlink's target during isolated cloud exports.
// This adds visibility only; package versions and dependency files stay untouched.
const dependencies = path.join(__dirname, 'node_modules');
if (fs.existsSync(dependencies)) config.watchFolders.push(fs.realpathSync(dependencies));
config.resolver.extraNodeModules = { ...config.resolver.extraNodeModules, '@walkthu/visual-features': frontend };
const workerPackage = process.env.WALKTHU_GAUGE_WEBVIEW_PATH || path.dirname(require.resolve('react-native-webview/package.json'));
require('./camera-observations/gauge-worker/source-check.cjs').checkWorkerDependency(workerPackage);
if (workerPackage) {
  const manifest = JSON.parse(fs.readFileSync(path.join(workerPackage, 'package.json'), 'utf8'));
  if (manifest.name !== 'react-native-webview' || manifest.version !== '13.16.1') throw Error('Exact SDK57 WebView13.16.1 required');
  config.watchFolders.push(workerPackage);
  config.resolver.extraNodeModules['react-native-webview'] = workerPackage;
  config.resolver.nodeModulesPaths = [path.join(__dirname, 'node_modules'), ...(config.resolver.nodeModulesPaths || [])];
}
module.exports = config;
