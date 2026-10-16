// SPDX-License-Identifier: MIT
import{installPublicFlowWorker}from'./runtime.mjs';
import{BasaltFrontendClient}from'../../../basalt-frontend-pipeline/wasi/client.mjs';
import{createBasaltProviderState}from'../../../basalt-frontend-pipeline/rolling/provider.ts';
import{filesSha256,frontendFilesSha256}from'./sealed-profile.mjs';
globalThis.WalkthuBasaltFrontendClient=BasaltFrontendClient;
installPublicFlowWorker(self,{filesSha256,frontendFilesSha256,ports:{frontendHost:self.WalkthuBasaltFrontendHost,backendHost:self.WalkthuBasaltReactor,providerFactory:createBasaltProviderState}});
