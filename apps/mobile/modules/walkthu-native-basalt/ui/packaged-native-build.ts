// SPDX-License-Identifier: MIT
import type {NativeArtifactAdmission} from "../native-context";
/** Build-owned configuration, never user-entered technical values or a diagnostic-derived admission. */
export type PackagedNativeBasaltBuild=Readonly<{
 protocol:"walkthu-packaged-android-native-basalt/v1";
 artifact:NativeArtifactAdmission;algorithmConfigText:string;processingImplementationSha256:string;
 manifestSha256:string;
}>;
/** Packaging must replace this absent entry with an independently reviewed exact NDK/runtime manifest.
 * Current GNU/WASM/compile-only receipts do not qualify. There is no fallback registry entry. */
export function getPackagedNativeBasaltBuild():PackagedNativeBasaltBuild|null{return null;}
