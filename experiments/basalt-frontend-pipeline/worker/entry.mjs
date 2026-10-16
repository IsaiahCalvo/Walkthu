// MIT. Bundled with exact trusted descriptor/provider; real script/WASM fetch only.
import{BasaltFrontendClient}from'../wasi/client.mjs';
import{installFlowWorker}from'./runtime.mjs';
import{createBasaltProviderState}from'../rolling/provider.ts';
import{artifacts,files}from'./sealed-assets.mjs';
globalThis.WalkthuBasaltFrontendClient=BasaltFrontendClient;
installFlowWorker(self,{artifacts,files,ports:{frontendHost:self.WalkthuBasaltFrontendHost,backendHost:self.WalkthuBasaltReactor,providerFactory:createBasaltProviderState}});
