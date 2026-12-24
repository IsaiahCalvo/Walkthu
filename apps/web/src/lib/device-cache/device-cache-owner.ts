import { pageThumbStore } from "@/vendor/survey-viewer/src/services/pageThumbStore.js";
import { retainOnlyDeviceCacheOwner, type DeviceCacheEnv } from "./device-cache-db";

type OwnerResolver = () => Promise<string | null>;

let ownerPromise: Promise<string | null> | null = null;
let resolverOverride: OwnerResolver | null = null;

async function readSignedInUserId(): Promise<string | null> {
  // Reads the session the browser already holds; no network round trip.
  // This only scopes the cache. The server's signed link is the access check.
  const { createClient } = await import("@/utils/supabase/client");
  const { data } = await createClient().auth.getSession();
  return data.session?.user?.id ?? null;
}

/**
 * The account the device cache belongs to, or null when nobody is signed in
 * (public share links), in which case nothing is cached. The first call per
 * page load also drops every entry owned by a different account.
 */
export function getDeviceCacheOwner(env?: DeviceCacheEnv): Promise<string | null> {
  if (!ownerPromise) {
    const resolver = resolverOverride ?? readSignedInUserId;
    ownerPromise = resolver()
      .catch(() => null)
      .then(async (owner) => {
        if (owner) {
          await retainOnlyDeviceCacheOwner(owner, env).catch(() => {});
          // The page engine's small pictures, kept in a store of its own.
          void pageThumbStore().retainOnly(owner).catch(() => {});
        }
        return owner;
      });
  }
  return ownerPromise;
}

export function setDeviceCacheOwnerResolverForTests(resolver: OwnerResolver | null) {
  resolverOverride = resolver;
  ownerPromise = null;
}
