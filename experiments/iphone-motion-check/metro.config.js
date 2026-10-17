const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// Isolated cloud exports can select the canonical reviewed frontend without copying vendor code.
const frontend = process.env.WALKTHU_VISUAL_FEATURES_PATH || path.resolve(__dirname, '../visual-features');
require('./camera-observations/check-gauge-processing.cjs').checkGaugeProcessing(frontend);
config.watchFolders = [...(config.watchFolders || []), frontend,
  path.resolve(__dirname, '..'), path.resolve(__dirname, '../../apps/mobile/src/indoor/live-gauge')];
config.resolver.extraNodeModules = { ...config.resolver.extraNodeModules, '@walkthu/visual-features': frontend };
module.exports = config;
