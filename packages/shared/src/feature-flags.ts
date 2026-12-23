// One switch board for unfinished features, shared by web and mobile.
//
// Walkthru ships two copies of each app from the same code and database:
//   stable  - the normal app. Beta features never show here.
//   nightly - "Walkthru Nightly". Every beta feature is on, for testers only.
// A flag's stage decides where it shows:
//   beta    - unfinished. Nightly only (owner 2026-11-12: experimental things
//             like "you are here" go in a nightly build, as Survey does).
//   rollout - ready for stable. On where its env var says so, on both copies.
//             A rollout flag with defaultOn is on everywhere unless turned off.
// How work moves from nightly to stable: docs/release-channels.md.

export type ReleaseChannel = "stable" | "nightly";
export type FeatureStage = "beta" | "rollout";

export type FeatureFlag = {
  label: string;
  stage: FeatureStage;
  /** Build-wide switch for a rollout flag ("1" on, "0" off). */
  env?: string;
  /** Rollout flag default when no override/env is set. */
  defaultOn?: boolean;
  /** Off in every build until it comes back, as Survey's `hidden`. */
  hidden?: boolean;
};

export const FEATURE_FLAGS = Object.freeze({
  "you-are-here": Object.freeze({
    label:
      "You are here: save where you stood for each photo, video, note and audio clip, and show the trail on the plan",
    stage: "beta",
  }),
  suite: Object.freeze({
    label:
      "Suite: Building, Wing, Floor and Location on pages and nodes, for the hand-off to Plot and Survey",
    stage: "rollout",
    defaultOn: true,
  }),
  "dark-pages": Object.freeze({
    label: "Dark pages: show drawings light on dark, easier on the eyes at night",
    stage: "rollout",
    defaultOn: true,
  }),
  "page-grid": Object.freeze({
    label: "Page grid: draw a light grid over every page, fine, normal or wide",
    stage: "rollout",
    defaultOn: true,
  }),
  // Hidden (owner 2026-12-08: "I want to hide the tape tool and the laser
  // tool"), as Survey has it.
  "laser-pointer": Object.freeze({
    label:
      "Laser pointer: a glowing line that follows the pen, mouse or finger and fades away; never saved",
    stage: "beta",
    hidden: true,
  }),
  "align-marks": Object.freeze({
    label: "Align and space picked marks (mark menu)",
    stage: "rollout",
    defaultOn: true,
  }),
  "properties-panel": Object.freeze({
    label:
      "Properties panel: a card with typed X, Y, W, H and Turn for the picked marks (mark menu > Properties)",
    stage: "rollout",
    defaultOn: true,
  }),
  "hatch-fill": Object.freeze({
    label: "Hatch fill: a line pattern inside rectangles, ellipses and polygons (fill menu)",
    stage: "rollout",
    defaultOn: true,
  }),
  "spline-polyline": Object.freeze({
    label: "Curved polyline: a Curve switch that bends a polyline smoothly through its corners",
    stage: "rollout",
    defaultOn: true,
  }),
  layers: Object.freeze({
    label: "Layers tab in the side panel: put marks on layers, hide a layer, fade the page",
    stage: "rollout",
    defaultOn: true,
  }),
  "insert-image": Object.freeze({
    label: "Image button in the toolbar, and paste a picture onto a page as a mark",
    stage: "rollout",
    defaultOn: true,
  }),
  "group-marks": Object.freeze({
    label: "Group / Ungroup in the mark menu: a click on any member picks the whole group",
    stage: "rollout",
    defaultOn: true,
  }),
  "page-spreads": Object.freeze({
    label:
      "Page view in the fit menu: Single, Double or Cover (pages side by side, like an open book)",
    stage: "rollout",
    defaultOn: true,
  }),
  "guest-edit-links": Object.freeze({
    label:
      "Guest edit links in Share: someone with no seat opens one walkthrough and changes it like a team member, until the link ends",
    stage: "rollout",
    defaultOn: true,
  }),
  onedrive: Object.freeze({
    label:
      "OneDrive and SharePoint: open a plan from OneDrive, SharePoint or Teams, save the node list there, and keep a live Excel node list in step, with the Microsoft sign-in on your Kal Voe account",
    stage: "rollout",
    defaultOn: true,
  }),
  "multi-device-recording": Object.freeze({
    label:
      "Record on several devices: one walk records on your phone, iPad and the web at once; if one dies, the others keep going and playback uses the clearest one",
    stage: "rollout",
    defaultOn: true,
  }),
  "view-strip": Object.freeze({
    label:
      "View button on the right rail: Page grid, Dark pages and the other view tools slide out in one row beside it, as in Survey",
    stage: "rollout",
    defaultOn: true,
  }),
  "sync-status": Object.freeze({
    label:
      "Sync status at the foot of the left rail: Saved, Saving, or Offline with how many changes wait on this device",
    stage: "rollout",
    defaultOn: true,
  }),
  ruler: Object.freeze({
    label:
      "Ruler: a straight edge over the pages; pen and highlighter lines drawn along it come out straight",
    stage: "rollout",
    defaultOn: true,
  }),
  "suite-match": Object.freeze({
    label:
      "Match Survey: smoother pen, Survey's selection handles, page and fit back on the right rail, and opacity menus for pen, highlighter and shapes",
    stage: "rollout",
    defaultOn: true,
  }),
  // KAL-953: the web plan viewer on Survey's own page engine (pdf.js 6.4,
  // Survey's pinch, pan, zoom and sharpness; apps/web vendor/survey-viewer).
  // KAL-966 (2026-12-21): on for everyone, so web Walkthru and Survey share one
  // page engine. The react-pdf viewer stays behind it as the off path for now.
  "survey-page-engine": Object.freeze({
    label:
      "Survey's page engine: the plan's pages, pinch, pan, zoom and sharpness are Survey's own code",
    stage: "rollout",
    defaultOn: true,
  }),
  // KAL-953 step 2: the phone app's plan screen on Survey's page engine, in a
  // WebView running the app-bundled phone-plan page (apps/web/phone-plan.html).
  // On for everyone since KAL-966 (2026-12-22).
  "phone-plan-engine": Object.freeze({
    label:
      "Phone plan on Survey's page engine: the phone's plan pages, pinch, pan, zoom, Nodes and marks run Survey's own engine",
    stage: "rollout",
    defaultOn: true,
  }),
  // KAL-966: the phone app shows Walkthru's web screens in a WebView, the
  // way Survey's phone app shows survey.kalvoe.com, so one code base serves
  // web and phone. Native keeps sign-in, recording and the offline store.
  // On for everyone since 2026-12-22. packages/shared phone-web-shell.ts.
  "phone-web-shell": Object.freeze({
    label:
      "Phone app on Walkthru's web screens: Home, walks, plans and tools are the web app's own, as in Survey's phone app",
    stage: "rollout",
    defaultOn: true,
  }),
} satisfies Record<string, FeatureFlag>);

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;

type Env = Record<string, string | undefined>;

export function parseReleaseChannel(raw: unknown): ReleaseChannel {
  return typeof raw === "string" && raw.trim().toLowerCase() === "nightly"
    ? "nightly"
    : "stable";
}

export type FeatureContext = {
  channel: ReleaseChannel;
  env?: Env;
  /** Dev servers and test runs follow every flag so tests can turn beta on. */
  testBuild?: boolean;
  /** Per-device override, e.g. from local storage: true/false wins. */
  override?: boolean | null;
};

export function isFeatureOn(key: FeatureFlagKey, ctx: FeatureContext): boolean {
  const flag: FeatureFlag | undefined = FEATURE_FLAGS[key];
  if (!flag) return false;
  if (flag.hidden && !ctx.testBuild) return false;
  if (flag.stage === "beta" && ctx.channel === "stable" && !ctx.testBuild) {
    return false;
  }
  if (typeof ctx.override === "boolean") return ctx.override;
  if (flag.stage === "beta" && ctx.channel === "nightly") return true;
  if (flag.env) {
    const value = ctx.env?.[flag.env]?.trim();
    if (value === "1" || value === "true") return true;
    if (value === "0" || value === "false") return false;
  }
  return Boolean(flag.defaultOn);
}

/**
 * Who may open Walkthru Nightly: developer accounts, plus the emails listed in
 * WALKTHROUGH_NIGHTLY_TESTER_EMAILS. Both copies share the live database, so
 * this keeps strangers off unfinished features; it is not what protects data.
 */
export function canUseNightly(
  user: { email?: string | null; accountPlan?: string | null } | null,
  env: Env,
): boolean {
  if (!user) return false;
  if (user.accountPlan === "developer") return true;
  const email = user.email?.trim().toLowerCase();
  if (!email) return false;
  return (env.WALKTHROUGH_NIGHTLY_TESTER_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .includes(email);
}
