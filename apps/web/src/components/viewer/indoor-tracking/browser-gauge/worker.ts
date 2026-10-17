// SPDX-License-Identifier: MIT
import { createBrowserGaugeRuntime } from "./runtime.mjs";
const runtime = createBrowserGaugeRuntime();
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(value: unknown): void;
};
scope.onmessage = event => { scope.postMessage(runtime.accept(event.data)); };
