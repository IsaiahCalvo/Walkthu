// Expo SDK 58 generates its own SceneDelegate and scene manifest.
// Keep the deployment target fix for pods that still request iOS 11 or 13.
const { withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const POD_TARGET_FIX = `
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |build_config|
        if build_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < 15.1
          build_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1'
        end
      end
    end
`;

function withPodDeploymentTarget(config) {
  return withDangerousMod(config, [
    "ios",
    (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, "Podfile");
      let src = fs.readFileSync(podfile, "utf8");
      if (!src.includes("build_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET']")) {
        const anchor = /(react_native_post_install\([\s\S]*?\n\s*\)\n)/;
        if (!anchor.test(src)) {
          throw new Error("withIosBuildFixes: Podfile post_install changed; update the pod patch");
        }
        src = src.replace(anchor, `$1${POD_TARGET_FIX}`);
        fs.writeFileSync(podfile, src);
      }
      return cfg;
    },
  ]);
}

module.exports = withPodDeploymentTarget;
