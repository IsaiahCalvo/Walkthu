// SPDX-License-Identifier: MIT
import{createAuthoredFixture}from'../../../../../experiments/basalt-frontend-pipeline/native-worker-host/authored/fixture.mjs';
import{originalFlowNativeRawFixture}from'./original-flow-native-fixtures.ts';
import{qualifyAndroidCaptureFrame}from'../../../../../packages/shared/src/indoor/android-capture-qualification.ts';
import{createDeveloperFrameProfile}from'../../../../../experiments/native-worker-vio/developer-profile.ts';
import{createOriginalFlowInputAdapter}from'../../../../../experiments/basalt-generic-native-worker/input.mjs';
export function createAuthoredGenericFlowCase(config,width,height){const fixture=createAuthoredFixture({originalFlowNativeRawFixture,qualifyAndroidCaptureFrame,createDeveloperFrameProfile,config,width,height});return{...fixture,input:createOriginalFlowInputAdapter({profile:fixture.profile,deriveProfile:fixture.deriveProfile})};}
