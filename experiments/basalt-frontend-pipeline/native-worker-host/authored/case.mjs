// SPDX-License-Identifier: MIT
import{createAuthoredFixture}from'./fixture.mjs';
import{originalFlowNativeRawFixture}from'../../../../apps/mobile/src/features/capture/original-flow-native-fixtures.ts';
import{qualifyAndroidCaptureFrame}from'../../../../packages/shared/src/indoor/android-capture-qualification.ts';
import{createDeveloperFrameProfile}from'../../../native-worker-vio/developer-profile.ts';
import{createOriginalFlowInputAdapter}from'../../../original-flow-native-runtime/input.mjs';
export function createAuthoredNativeFlowCase(config,width,height){const fixture=createAuthoredFixture({originalFlowNativeRawFixture,qualifyAndroidCaptureFrame,createDeveloperFrameProfile,config,width,height});return{...fixture,input:createOriginalFlowInputAdapter({profile:fixture.profile,deriveProfile:fixture.deriveProfile})};}
