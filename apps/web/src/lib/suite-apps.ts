import type { ReleaseChannel } from "@walkthrough/shared";

// Where the other Kal Voe apps live. Nightly opens the other app's Nightly,
// so a tester stays on the copies that carry the suite parts.
const SURVEY_URLS: Record<ReleaseChannel, string> = {
  stable: "https://surveytool.app",
  nightly: "https://surveytool-nightly.vercel.app",
};

export function surveyAppUrl(channel: ReleaseChannel): string {
  return SURVEY_URLS[channel] ?? SURVEY_URLS.stable;
}
