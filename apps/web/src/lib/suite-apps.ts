import type { ReleaseChannel } from "@walkthrough/shared";

// Where the other Kal Voe apps live. Nightly opens the other app's Nightly,
// so a tester stays on the copies that carry the suite parts.
const SURVEY_URLS: Record<ReleaseChannel, string> = {
  stable: "https://survey.kalvoe.com",
  nightly: "https://survey-nightly.kalvoe.com",
};

export function surveyAppUrl(channel: ReleaseChannel): string {
  return SURVEY_URLS[channel] ?? SURVEY_URLS.stable;
}

// Plot remembers its Nightly setting on this device, so set it in both directions.
export function plotAppUrl(channel: ReleaseChannel, target?: { project: string; job?: string }): string {
  const url = new URL("https://plot.kalvoe.com/");
  url.searchParams.set("nightly", channel === "nightly" ? "1" : "0");
  if (target) {
    url.searchParams.set("project", target.project);
    if (target.job) url.searchParams.set("job", target.job);
  }
  return url.href;
}
