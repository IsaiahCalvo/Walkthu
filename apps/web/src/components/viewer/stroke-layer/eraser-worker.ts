import { planErase, type ErasePlanInput } from "./erase-plan";

self.onmessage = (event: MessageEvent<ErasePlanInput>) => {
  try { self.postMessage(planErase(event.data)); }
  catch { self.postMessage({ ok: false }); }
};
