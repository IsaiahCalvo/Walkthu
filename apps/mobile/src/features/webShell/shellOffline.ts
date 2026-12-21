// KAL-966 phase B2: the web screens need the network to open (an iPhone
// web view in Expo Go keeps no offline copy of the page). When they can't
// open because the phone is offline, the phone shows its own screens, which
// read and save from the phone's store and sync later, as before. Once the
// phone is back online it offers the full app again.

type NetAnswer = { isConnected: boolean | null; isInternetReachable?: boolean | null };

/** True when a failed load means the phone is offline, not that the site is down. */
export function phoneIsOffline(net: NetAnswer): boolean {
  return net.isConnected === false || net.isInternetReachable === false;
}

/** True once the phone can reach the internet again (unknown is not yet). */
export function phoneIsBackOnline(net: NetAnswer): boolean {
  return net.isConnected === true && net.isInternetReachable !== false;
}
