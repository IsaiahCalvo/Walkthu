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
};
