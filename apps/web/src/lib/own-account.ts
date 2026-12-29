import { useEffect, useState } from "react";
import { readKeptAccount } from "@/lib/desktop/kept-account";
import { serverReached } from "@/lib/server-watch";
import { createClient } from "@/utils/supabase/client";

/** The signed-in person, from the sign-in kept here (no request). Null when it can't be read. */
async function ownUser() {
  try {
    const { data } = await createClient().auth.getSession();
    return data.session?.user ?? null;
  } catch {
    return null;
  }
}

export async function ownEmail(): Promise<string | null> {
  return (await ownUser())?.email ?? null;
}

/**
 * With no connection a token that ran out can't be renewed, and the client
 * tries for half a minute before it says so: the account kept for a start with
 * no internet answers instead.
 */
export async function ownUserId(): Promise<string | null> {
  const kept = serverReached() ? null : readKeptAccount();
  return kept?.user?.id ?? (await ownUser())?.id ?? null;
}

/** Undefined until it is read, null with no account. */
export function useOwnUserId(): string | null | undefined {
  const [id, setId] = useState<string | null>();
  useEffect(() => {
    let gone = false;
    void ownUserId().then((own) => {
      if (!gone) setId(own);
    });
    return () => { gone = true; };
  }, []);
  return id;
}
