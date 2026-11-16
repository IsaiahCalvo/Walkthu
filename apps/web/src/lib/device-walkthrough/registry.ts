// Which open walkthroughs are no-account files kept on this device
// (KAL-666). The viewer's save calls ask here first: a device file's saves
// go to the browser's storage, never to the server.

const deviceWalkthroughIds = new Set<string>();

export function markDeviceWalkthrough(walkthroughId: string) {
  deviceWalkthroughIds.add(walkthroughId.toLowerCase());
}

export function isDeviceWalkthrough(walkthroughId: string | null | undefined): boolean {
  return typeof walkthroughId === "string" && deviceWalkthroughIds.has(walkthroughId.toLowerCase());
}

export function clearDeviceWalkthroughsForTests() {
  deviceWalkthroughIds.clear();
}
