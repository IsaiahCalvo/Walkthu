import { createOutboxReplayError } from "@walkthrough/shared";

type MobileAuthenticationRefreshError = Error & {
  mobileAuthenticationRefreshRequired: true;
};

export function createMobileAuthenticationRefreshError() {
  return Object.assign(
    createOutboxReplayError(
      "transient_error",
      "Authentication is temporarily unavailable.",
      false,
    ),
    { mobileAuthenticationRefreshRequired: true as const },
  );
}

export function isMobileAuthenticationRefreshError(
  error: unknown,
): error is MobileAuthenticationRefreshError {
  return (
    error instanceof Error &&
    "mobileAuthenticationRefreshRequired" in error &&
    error.mobileAuthenticationRefreshRequired === true
  );
}
