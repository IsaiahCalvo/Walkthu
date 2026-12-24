"use client";

import { useState } from "react";
import { setUsageStatsOn, usageStatsOn } from "@/lib/usage-stats";
import { PrefRow, PrefSwitch, SettingsSection } from "./settings-row-primitives";

/** Survey's Settings > Privacy, "Usage statistics" (KAL-1001). */
export function PrivacySection() {
  const [on, setOn] = useState(usageStatsOn);
  return (
    <SettingsSection title="Usage statistics" labelId="settings-usage-stats-heading">
      <PrefRow
        title="Send usage statistics"
        titleId="settings-pref-usage-stats"
        description="Short notes on which tools get used and what failed, with no names, emails, file names or drawings, help us find bugs. Applies to this device."
      >
        <PrefSwitch checked={on} onChange={(next) => setOn(setUsageStatsOn(next))} labelledBy="settings-pref-usage-stats" />
      </PrefRow>
    </SettingsSection>
  );
}
