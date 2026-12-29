import type { DeviceWalk } from "@/lib/desktop/walk-on-device";
import { sendWorkFirst } from "@/lib/send-work-first";
import { serverReached } from "@/lib/server-watch";

const onDevice = () => import("@/lib/desktop/walk-on-device");

/**
 * Runs `server`; with no answer from it, runs `device` on the walk kept on
 * this device (walk-on-device.ts), when there is one. An answer that says no
 * is an answer: nothing is made from the copy then.
 */
export async function fromServerOrDevice<T>(
  walkthroughId: string,
  server: () => Promise<T>,
  device: (walk: DeviceWalk) => Promise<T>,
): Promise<T> {
  const kept = () => onDevice().then(({ walkOnDevice }) => walkOnDevice(walkthroughId)).catch(() => null);
  if (!serverReached()) {
    const walk = await kept();
    if (walk) return device(walk);
  }
  try {
    return await server();
  } catch (error) {
    // fetch rejects with a TypeError when there was no answer at all.
    const walk = error instanceof TypeError ? await kept() : null;
    if (!walk) throw error;
    return device(walk);
  }
}

/**
 * One of the walk's files (`node-list?format=xlsx`, `kvjob`) as the server
 * makes it, or as this device does with no connection. `notSent` says what
 * the server's file goes without; the device's own has everything.
 */
export async function fetchWalkFile(walkthroughId: string, file: string): Promise<{ response: Response; notSent: string }> {
  const server = async () => {
    const notSent = await sendWorkFirst(walkthroughId);
    const response = await fetch(`/api/walkthroughs/${encodeURIComponent(walkthroughId)}/${file}`, { cache: "no-store" });
    return { response, notSent };
  };
  return fromServerOrDevice(walkthroughId, server, async () => {
    const response = await onDevice().then(({ deviceWalkFile }) => deviceWalkFile(walkthroughId, file));
    if (!response) throw new TypeError("This walk isn’t kept on this device.");
    return { response, notSent: "" };
  });
}
