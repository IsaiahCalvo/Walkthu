/**
 * One send at a time for one waiting change, across this browser's tabs.
 *
 * A change waits on the device until the server has it, and more than one
 * thing may send it: the click that made it, the retry timer, "online", and
 * the same walk open in another tab. Two sends at the same moment made two
 * Nodes on one spot (Walkthu #1159) and uploaded a photo twice, because each
 * asked the server before the other had landed.
 *
 * Resolves "busy" without running `send` when the change is already on its
 * way. A browser without locks still counts the sends of this page.
 */
export const BUSY = "busy" as const;

const sending = new Set<string>();

export async function asOnlySender<T>(name: string, send: () => Promise<T>): Promise<T | typeof BUSY> {
  if (sending.has(name)) return BUSY;
  sending.add(name);
  try {
    const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
    if (!locks || typeof locks.request !== "function") return await send();
    return await locks.request(`walkthru-send:${name}`, { ifAvailable: true }, async (lock) =>
      lock ? await send() : BUSY,
    );
  } finally {
    sending.delete(name);
  }
}
