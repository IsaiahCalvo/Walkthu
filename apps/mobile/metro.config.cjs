const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// These source modules sit outside Expo's default workspace-package roots.
config.watchFolders = [
  ...(config.watchFolders ?? []),
  path.resolve(__dirname, "../../experiments/visual-features"),
  path.resolve(__dirname, "../../experiments/native-worker-vio"),
];

module.exports = config;
