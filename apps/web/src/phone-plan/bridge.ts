// The page's side of the phone plan bridge (KAL-953 step 2). Native reaches
// the page with injectJavaScript, calling `window.__walkthruPhonePlan.receive`
// with one message string; the page answers with ReactNativeWebView.postMessage.
// Outside the app (a dev browser, a headless check) the page keeps what it
// would have sent in `window.__walkthruPhonePlan.sent`.

import {
  createBridgeRequester,
  encodeBridgeMessage,
  parseNativeToWeb,
  type BridgeReply,
  type NativeToWebMessage,
  type WebToNativePayloads,
  type WebToNativeType,
} from "@walkthrough/shared";

type Listener = (message: NativeToWebMessage) => void;

export type PhonePlanBridge = {
  send: <T extends WebToNativeType>(type: T, payload: WebToNativePayloads[T]) => void;
  request: <T extends WebToNativeType>(type: T, payload: WebToNativePayloads[T], timeoutMs?: number) => Promise<BridgeReply>;
  receive: (raw: unknown) => void;
  subscribe: (listener: Listener) => () => void;
};

type Host = {
  ReactNativeWebView?: { postMessage: (data: string) => void };
  __walkthruPhonePlan?: { receive: (raw: unknown) => void; sent: string[] };
};

export function createPhonePlanBridge(host: Host = globalThis as unknown as Host): PhonePlanBridge {
  const sent: string[] = [];
  const post = (raw: string) => {
    const native = host.ReactNativeWebView;
    if (native) native.postMessage(raw);
    else sent.push(raw);
  };
  const listeners = new Set<Listener>();
  const requester = createBridgeRequester(post, { prefix: "w" });
  const receive = (raw: unknown) => {
    const message = parseNativeToWeb(raw);
    if (!message) return;
    if (message.type === "reply") {
      requester.settle(message);
      return;
    }
    for (const listener of listeners) {
      try {
        listener(message);
      } catch (error) {
        post(
          encodeBridgeMessage("error", {
            message: error instanceof Error ? error.message : String(error),
            fatal: false,
          }),
        );
      }
    }
  };
  host.__walkthruPhonePlan = { receive, sent };
  return {
    send: (type, payload) => post(encodeBridgeMessage(type, payload)),
    request: (type, payload, timeoutMs) => requester.request(type, payload, timeoutMs),
    receive,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

let shared: PhonePlanBridge | null = null;

/** The page's one bridge (the action shims and the app share it). */
export function phonePlanBridge(): PhonePlanBridge {
  shared ??= createPhonePlanBridge();
  return shared;
}

/** Tests only: a fresh bridge on a host of their own. */
export function setPhonePlanBridgeForTests(bridge: PhonePlanBridge | null) {
  shared = bridge;
}
