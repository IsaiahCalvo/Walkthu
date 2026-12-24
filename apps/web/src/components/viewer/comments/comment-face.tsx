import { accountFace } from "@/lib/account-face";
import { personLabel, type CommentPerson } from "@/lib/annotation-comments";

/** A comment's author: their initials on their own colour, as in Survey and in the tab strip. */
export function commentFace(authorId: string | null, person: CommentPerson | null | undefined) {
  if (!authorId) return { initials: "?", fill: undefined, ink: undefined };
  return accountFace({ id: authorId, displayName: personLabel(person), email: person?.email ?? null });
}
