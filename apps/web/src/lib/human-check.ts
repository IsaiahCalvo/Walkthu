// The check that a person is signing in (KAL-1086). The sign-in server asks for
// it, and only a browser can run it (vendor/survey-home/humanCheck.js). So an
// action on our server hands the question back, and the page sends the same
// action again with the pass.

export const HUMAN_CHECK_FAILED = "The security check failed. Try again.";

export type HumanCheckWanted = { error: { code: "captcha_failed"; message: string } };

export const humanCheckWanted = (): HumanCheckWanted => ({
  error: { code: "captcha_failed", message: HUMAN_CHECK_FAILED },
});
