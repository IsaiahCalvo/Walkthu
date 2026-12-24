/** The word typed to delete the account, the same in Survey, Walkthru and Plot. */
export const ACCOUNT_DELETION_CONFIRMATION = "DELETE";

export function isAccountDeletionConfirmed(typed: unknown): boolean {
  return typeof typed === "string" && typed.trim() === ACCOUNT_DELETION_CONFIRMATION;
}

export const ACCOUNT_DELETION_NOT_TYPED = `Type ${ACCOUNT_DELETION_CONFIRMATION} to confirm account deletion.`;
