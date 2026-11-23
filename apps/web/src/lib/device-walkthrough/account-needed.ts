// "This needs an account" (KAL-666). A visitor marking up a PDF with no
// account can try every tool on screen; the ones that need an account say
// so and offer Sign in, the way Survey's do.

export const ACCOUNT_NEEDED_EVENT = "walkthru:account-needed";

export type AccountNeededFeature =
  | "comments"
  | "nodes"
  | "recording"
  | "workspace"
  | "sharing"
  | "stamps";

const MESSAGES: Record<AccountNeededFeature, string> = {
  comments: "Comments need an account. Sign in to use them.",
  nodes: "Nodes need an account. Sign in to use them.",
  recording: "Recording a walkthrough needs an account. Sign in to use it.",
  workspace: "Notes, media, audio and summaries need an account. Sign in to use them.",
  sharing: "Sharing needs an account. Sign in to use it.",
  stamps: "Your own stamps need an account. Sign in to keep them.",
};

export function accountNeededMessage(feature: AccountNeededFeature): string {
  return MESSAGES[feature];
}

/** Tell the visitor this needs an account. The no-account page shows it. */
export function askForAccount(feature: AccountNeededFeature, target: EventTarget | undefined = globalThis.window) {
  target?.dispatchEvent(
    new CustomEvent(ACCOUNT_NEEDED_EVENT, { detail: { feature, message: MESSAGES[feature] } }),
  );
}
