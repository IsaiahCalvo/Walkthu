const path = require('node:path');
const fs = require('node:fs');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// Isolated cloud exports can select the canonical reviewed frontend without copying vendor code.
const frontend = process.env.WALKTHU_VISUAL_FEATURES_PATH || path.resolve(__dirname, '../visual-features');
require('./camera-observations/check-gauge-processing.cjs').checkGaugeProcessing(frontend);
config.watchFolders = [...(config.watchFolders || []), frontend,
  path.resolve(__dirname, '..'), path.resolve(__dirname, '../../apps/mobile/src/indoor/live-gauge')];
// Metro must be able to read a symlink's target during isolated cloud exports.
// This adds visibility only; package versions and dependency files stay untouched.
const dependencies = path.join(__dirname, 'node_modules');
if (fs.existsSync(dependencies)) config.watchFolders.push(fs.realpathSync(dependencies));
config.resolver.extraNodeModules = { ...config.resolver.extraNodeModules, '@walkthu/visual-features': frontend };
module.exports = config;
