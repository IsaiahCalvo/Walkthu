// The phone plan page's stand-in for @/utils/supabase/client (KAL-953 step 2).
// The page never talks to the server (native owns the account and the
// sync); a layer that asks for the client gets one that is signed out and
// answers every query with an error, which each caller already handles.
import type * as Real from "@/utils/supabase/client";

const OFFLINE = { message: "The phone plan has no server connection." };

function query(): unknown {
  const answer = { data: null, error: OFFLINE, count: null };
  const chain: Record<string | symbol, unknown> = {};
  return new Proxy(chain, {
    get(_target, prop) {
      if (prop === "then") {
        return (resolve: (value: unknown) => unknown) => resolve(answer);
      }
      return () => query();
    },
  });
}

const client = {
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    getUser: async () => ({ data: { user: null }, error: OFFLINE }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  from: () => query(),
  rpc: () => query(),
  storage: { from: () => query() },
};

export const createClient: typeof Real.createClient = () => client as unknown as ReturnType<typeof Real.createClient>;
