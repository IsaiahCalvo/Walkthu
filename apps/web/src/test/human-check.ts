import { waitFor } from "@testing-library/react";

/** Answers the check that a person is here, as accounts.kalvoe.com/check does from its frame. */
export async function answerHumanCheck(answer: { pass: string } | { failed: true }) {
  const frame = await waitFor(() => {
    const found = document.querySelector<HTMLIFrameElement>("dialog[data-human-check] iframe");
    if (!found) throw new Error("No check is running");
    return found;
  });
  window.dispatchEvent(new MessageEvent("message", {
    data: { kalvoe: "human-check", ...answer }, origin: "https://accounts.kalvoe.com", source: frame.contentWindow,
  }));
}
