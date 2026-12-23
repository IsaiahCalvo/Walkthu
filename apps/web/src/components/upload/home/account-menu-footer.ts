/** "Walkthru 0.1.0" and "Build 1a2b3c4" for the account menu's foot (Survey's
 * profile-menu-build-footer, KAL-907 round 5); the build bakes both in
 * (vite.config.ts). */
export function accountMenuFooter(): [string, string] {
  const version = (process.env.NEXT_PUBLIC_APP_VERSION ?? "").trim();
  const build = (process.env.NEXT_PUBLIC_BUILD_STAMP ?? "").trim() || "unknown";
  return [version && version !== "unknown" ? `Walkthru ${version}` : "Walkthru", `Build ${build}`];
}

/** The same, on one line, for Help & support's foot. */
export function accountMenuFooterLine(): string {
  const [version, build] = accountMenuFooter();
  return `${version}, ${build.replace("Build", "build")}`;
}
