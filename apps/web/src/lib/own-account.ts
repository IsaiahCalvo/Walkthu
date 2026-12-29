import { useEffect, useState } from "react";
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

/** Undefined until it is read, null with no account. */
export function useOwnUserId(): string | null | undefined {
  const [id, setId] = useState<string | null>();
  useEffect(() => {
    let gone = false;
    void ownUser().then((user) => {
      if (!gone) setId(user?.id ?? null);
    });
    return () => { gone = true; };
  }, []);
  return id;
}
