// TEMPORARY (KAL-1088): Settings by itself, with made-up data, for pictures. Never merged.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import "./app/globals.css";
import "./app/phone-fields.css";
import "./app/tablet-touch.css";
import { SettingsView } from "./components/upload/home/settings-view";
import type { SettingsSection } from "./components/upload/home/settings-section-from";
import { TooltipHost } from "./components/tooltip-host";
import { desktopHooks } from "./lib/desktop/desktop-app";
import { setKeptCopies } from "./lib/desktop/offline-copies";
import { DEFAULT_USER_PREFERENCES } from "./lib/user-preferences";
import { createClient } from "./utils/supabase/client";

const part = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const query = new URLSearchParams(location.search);
const user = {
  id: "00000000-0000-4000-8000-0000000000aa", email: "sam.tester@example.com", verifiedDeletionEmail: "sam.tester@example.com",
  displayName: "Sam Tester", preferences: DEFAULT_USER_PREFERENCES, accountPlan: "pro" as const, billingPlanId: "pro_50" as const,
};
const company = {
  id: "c1", name: "Example Security", slug: "example", role: "owner", status: "active", plan: "enterprise",
  members: [{ id: "m1", userId: user.id, email: user.email, displayName: "Sam Tester", role: "owner", status: "active" }], invites: [],
} as never;

async function start() {
  localStorage.setItem("walkthru.offline.browser.v1", user.id);
  desktopHooks.copies = {
    keep: async () => true, remove: async () => true,
    list: async () => [
      { id: "a", name: "Tower 5 site walk, floors 1 to 12", bytes: 18_400_000, waiting: false },
      { id: "b", name: "North school cameras", bytes: 5_200_000, waiting: true },
      { id: "c", name: "Warehouse", bytes: 912_000, waiting: false },
    ],
  };
  setKeptCopies(["a", "b", "c"]);
  const exp = Math.floor(Date.now() / 1000) + 3600;
  if (!query.has("guest")) await createClient().auth.setSession({
    access_token: `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: user.id, role: "authenticated", aal: "aal1", exp })}.c3RhbmQ`, refresh_token: "stand-in",
  });
  document.documentElement.dataset.frameReady = "";
  createRoot(document.getElementById("root")!).render(<Page />);
}
function Page() {
  const [section, setSection] = useState<SettingsSection>("general");
  return (
    <>
      <div style={{ position: "fixed", inset: 0, background: "var(--bg-canvas-deep)" }} />
      <SettingsView user={query.has("guest") ? null : user} workspace={query.has("company") ? company : null} section={section} onSectionChange={setSection} onClose={() => {}} />
      <TooltipHost />
    </>
  );
}
void start();
