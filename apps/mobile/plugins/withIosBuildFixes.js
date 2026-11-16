// Native iOS fixes the generated ios/ folder needs. That folder is rebuilt by
// `expo prebuild`, so these changes live here instead of in ios/.
//
// 1. Scene lifecycle. Apps built with the iOS 27 SDK crash at launch unless
//    they use UIScene (UIKit traps in
//    _UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption). Expo SDK 55's
//    template still starts React Native from the app delegate's window, so we
//    add a scene manifest and a SceneDelegate that starts React Native in the
//    scene's window instead.
// 2. Pod deployment targets. Some pods (react-native-blob-util, async-storage
//    resource bundles) still ask for iOS 11/13, which current Xcode refuses.
const { withAppDelegate, withDangerousMod, withInfoPlist } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const SCENE_DELEGATE = `
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
          let appDelegate = UIApplication.shared.delegate as? AppDelegate,
          let factory = appDelegate.reactNativeFactory else { return }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    appDelegate.window = window
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: appDelegate.launchOptions)

    if let url = connectionOptions.urlContexts.first?.url {
      _ = appDelegate.application(UIApplication.shared, open: url, options: [:])
    }
    if let activity = connectionOptions.userActivities.first {
      _ = appDelegate.application(UIApplication.shared, continue: activity, restorationHandler: { _ in })
    }
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    guard let url = URLContexts.first?.url,
          let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    _ = appDelegate.application(UIApplication.shared, open: url, options: [:])
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    _ = appDelegate.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }
}
`;

const WINDOW_START = /#if os\(iOS\) \|\| os\(tvOS\)\s*\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\s*\n\s*factory\.startReactNative\(\s*withModuleName: "main",\s*in: window,\s*launchOptions: launchOptions\)\s*\n#endif\n/;

function withSceneDelegate(config) {
  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "Default Configuration",
            UISceneDelegateClassName: "$(PRODUCT_MODULE_NAME).SceneDelegate",
          },
        ],
      },
    };
    return cfg;
  });

  return withAppDelegate(config, (cfg) => {
    if (cfg.modResults.language !== "swift") {
      throw new Error("withIosBuildFixes expects a Swift AppDelegate");
    }
    let src = cfg.modResults.contents;
    if (src.includes("class SceneDelegate")) return cfg;
    if (!WINDOW_START.test(src)) {
      throw new Error("withIosBuildFixes: AppDelegate template changed; update the scene patch");
    }
    src = src.replace(WINDOW_START, "    self.launchOptions = launchOptions\n");
    src = src.replace(
      "  var reactNativeFactory: RCTReactNativeFactory?\n",
      "  var reactNativeFactory: RCTReactNativeFactory?\n  var launchOptions: [UIApplication.LaunchOptionsKey: Any]?\n",
    );
    cfg.modResults.contents = src + SCENE_DELEGATE;
    return cfg;
  });
}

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

module.exports = (config) => withPodDeploymentTarget(withSceneDelegate(config));
