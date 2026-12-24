// Walkthru stand-in for Survey's src/supabaseClient.js (KAL-1000). Both apps
// share one database and one sign-in; Survey's own tables are in its public
// schema. Walkthru's own file, never synced.
import { createClient } from '@/utils/supabase/client';

const db = () => createClient().schema('public');

export const supabase = {
  auth: {
    getSession: async () => {
      try {
        return await createClient().auth.getSession();
      } catch {
        return { data: { session: null } };
      }
    },
  },
  from: (table) => db().from(table),
  rpc: (name, args) => db().rpc(name, args),
  // The Library panel hears a change from another screen through these.
  channel: (topic, options) => createClient().channel(topic, options),
  removeChannel: (channel) => createClient().removeChannel(channel),
};

/** Walkthru always has its database set up; no account is told by the user id. */
export const isSupabaseAvailable = () => true;
