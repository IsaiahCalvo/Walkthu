// The phone app runs a newer React and React Native than the web app (Expo Go
// decides the phone's versions), so npm keeps the phone's copies under
// apps/mobile/node_modules while the shared Expo packages sit at the repo
// root. Without this, a root package asking for "react" would get the web's
// copy, and two Reacts in one app crash on the first hook. Every import of
// react or react-native resolves from this folder instead.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// The plan page on Survey's engine (KAL-953 step 2) ships as one zip asset
// (scripts/pack-phone-plan.mjs; src/lib/phonePlanBundle.ts unpacks it).
if (!config.resolver.assetExts.includes("zip")) config.resolver.assetExts.push("zip");
const fromHere = path.join(__dirname, "package.json");
const PINNED = /^(react|react-native|scheduler)(\/.*)?$/;

const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = resolveRequest ?? context.resolveRequest;
  if (PINNED.test(moduleName)) {
    return resolve({ ...context, originModulePath: fromHere }, moduleName, platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
