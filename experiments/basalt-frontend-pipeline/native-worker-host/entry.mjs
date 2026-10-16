// SPDX-License-Identifier: MIT
import{installNativeFlowWorker}from'./runtime.mjs';
import{ARTIFACTS}from'./contract.mjs';
import{createOriginalFlowNativeFactory}from'../../original-flow-native-runtime/factory.mjs';
import{createBasaltProviderState}from'../rolling/provider.ts';
import{BasaltFrontendClient}from'../wasi/client.mjs';
globalThis.WalkthuBasaltFrontendClient=BasaltFrontendClient;
installNativeFlowWorker(self,{artifacts:ARTIFACTS,createFactory:options=>createOriginalFlowNativeFactory({...options,frontendHost:self.WalkthuBasaltFrontendHost,backendHost:self.WalkthuBasaltReactor,providerFactory:createBasaltProviderState})});
