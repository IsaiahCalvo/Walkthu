// SPDX-License-Identifier: MIT
export const NATIVE_BATCH_V2="walkthu-native-jni-batch/v2" as const;
export const NATIVE_BATCH_V2_FACADE_SHA256="e8fc77499514d6f115b62a8bcfad6e3fd8e6499463acdf4a33df54bced74184b" as const;
export const NATIVE_BATCH_V2_LIBRARY="libwalkthu_basalt_batch_v2.so" as const;
export const NATIVE_V2_PROVIDER="android-native-basalt-witness-conditional" as const;
export const NATIVE_V2_VIEWER_VERSION="NativeBasalt-frontend-witness-v2" as const;
export type NativeWitnessV2Admission=Readonly<{
 kind:"android-ndk-native-batch/v2";abi:"x86_64"|"arm64-v8a";artifactSha256:string;sourceReceiptSha256:string;
 fullNdkLinkProofSha256:string;nativeRuntimeProofSha256:string;frontendWitnessSourceProofSha256:string;
 jniFacadeSha256:typeof NATIVE_BATCH_V2_FACADE_SHA256;libraryBasename:typeof NATIVE_BATCH_V2_LIBRARY;
}>;
