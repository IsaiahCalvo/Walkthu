// Whose page this is. Every tab of a browser shares one sign-in, so once
// someone else signs in from another tab, whatever this page still sends would
// go out as them: refused, and dropped from this device (KAL-1048).
// How to read who is signed in is handed in: the phone's plan page uses the
// action client too, and may hold no sign-in code.

let account: string | null = null;
let readAccount: (() => { kind: string; id?: string }) | null = null;

export function setPageAccount(userId: string | null, read: typeof readAccount = null) {
  account = userId;
  readAccount = read;
}

/** Who this page is signed in as; null with no account. */
export const pageAccount = () => account;

/** Someone else has signed in here since this page opened: it must send nothing more. */
export function signedInAsSomeoneElse(): boolean {
  if (!account || !readAccount) return false;
  try {
    const now = readAccount();
    return now.kind === "account" && now.id !== account;
  } catch {
    return false;
  }
}
