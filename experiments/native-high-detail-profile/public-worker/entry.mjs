// MIT. Exact public-profile bootstrap; no Android API identity is synthesized.
import{installPublicFlowWorker}from'./runtime.mjs';import{BasaltFrontendClient}from'../worker/variant/experiments/basalt-frontend-pipeline/wasi/client.mjs';import{createBasaltProviderState}from'../worker/variant/experiments/basalt-generic-native-worker/provider.ts';import{sealed}from'./sealed-profiles.mjs';
globalThis.WalkthuBasaltFrontendClient=BasaltFrontendClient;
installPublicFlowWorker(self,{sealed,ports:{frontendHost:self.WalkthuBasaltFrontendHost,providerFactory:createBasaltProviderState}});
