// The phone plan page's stand-in for @/app/actions/media-actions (KAL-953
// step 2): photos, videos and audio are taken and kept by native, never here.
import type * as Server from "@/app/actions/media-actions";
import { notOnPhonePlan } from "./shim-result";

export type * from "@/app/actions/media-actions";

export const getSignedReadUrlForMediaAssetAction: typeof Server.getSignedReadUrlForMediaAssetAction = () => notOnPhonePlan();
export const createSignedUploadUrlForPinMediaAction: typeof Server.createSignedUploadUrlForPinMediaAction = () => notOnPhonePlan();
export const createSignedUploadUrlForWalkthroughMediaAction: typeof Server.createSignedUploadUrlForWalkthroughMediaAction = () =>
  notOnPhonePlan();
export const attachMediaAction: typeof Server.attachMediaAction = () => notOnPhonePlan();
export const deleteMediaAction: typeof Server.deleteMediaAction = () => notOnPhonePlan();
export const finalizeWalkthroughMediaAction: typeof Server.finalizeWalkthroughMediaAction = () => notOnPhonePlan();
export const attachAudioAction: typeof Server.attachAudioAction = () => notOnPhonePlan();
