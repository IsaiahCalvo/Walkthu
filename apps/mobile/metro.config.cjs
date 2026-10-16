const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// These source modules sit outside Expo's default workspace-package roots.
config.watchFolders = [
  ...(config.watchFolders ?? []),
  path.resolve(__dirname, "../../experiments/visual-features"),
  path.resolve(__dirname, "../../experiments/native-auxiliary-adapter"),
  path.resolve(__dirname, "../../experiments/native-worker-vio"),
  path.resolve(__dirname, "../../experiments/original-flow-native-runtime"),
  path.resolve(__dirname, "../../experiments/basalt-generic-native-worker"),
  path.resolve(__dirname, "../../experiments/basalt-native-quality"),
  path.resolve(__dirname, "../../experiments/basalt-frontend-pipeline/native-worker-host"),
];

module.exports = config;
