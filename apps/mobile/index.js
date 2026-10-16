/* eslint-disable @typescript-eslint/no-require-imports -- Entry lazily selects one isolated root. */
import { registerRootComponent } from "expo";
import Constants from "expo-constants";

const config = Constants.expoConfig;
// These are explicit build configuration gates, not native-binary attestation.
const selfTest = config?.android?.package === "com.kalvoe.walkthu.indoor" &&
  config?.extra?.walkthuIndoorAndroidBuild === true && config?.extra?.walkthuIndoorSelfTest === true;
// Keep normal authentication, sync and database modules out of self-test execution.
const Root = selfTest
  ? require("./src/features/capture/IndoorCloudSelfTest").IndoorCloudSelfTest
  : require("./src/App").default;
registerRootComponent(Root);
