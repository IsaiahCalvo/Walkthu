"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getAccountUsageAction } from "@/app/actions/account-actions";
import { PLAN_CONFIGS } from "@/lib/account-plan";
import { freeUsageNote, usageBytesLabel, usagePercent, type AccountUsage, type UsageCount } from "@/lib/account-usage";
import { purchaseUiHidden } from "@/lib/purchase-ui";
import { SETTINGS_BUTTON_SM } from "./settings-row-primitives";
import { TryAgainButton } from "@/components/try-again-button";

/** Survey's Usage tab (UsageIndicator.jsx): what the plan allows and how much
 * of it is used, counted by the server the way its own limits are. */
export function UsagePanel() {
  const [usage, setUsage] = useState<AccountUsage | "loading" | "failed">("loading");
  const asked = useRef(0);
  const load = useCallback(async () => {
    const ask = ++asked.current;
    const answer = await getAccountUsageAction().catch(() => null);
    if (ask === asked.current) setUsage(answer ?? "failed");
  }, []);
  useEffect(() => {
    void load();
    return () => {
      asked.current += 1;
    };
  }, [load]);

  if (usage === "loading") {
    return <p role="status" className="text-[12px] text-[var(--text-3)]">Loading usage…</p>;
  }
  if (usage === "failed") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-[13px] text-[var(--ink)]">
        Could not load usage.
        <TryAgainButton
          className={SETTINGS_BUTTON_SM}
          onAgain={() => {
            setUsage("loading");
            void load();
          }}
        />
      </div>
    );
  }

  const note = purchaseUiHidden() ? null : freeUsageNote(usage);
  return (
    <section aria-labelledby="settings-usage-heading" className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 id="settings-usage-heading" className="text-[14px] font-semibold text-[var(--ink)]">Usage</h3>
        <span className="rounded-[4px] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
          {PLAN_CONFIGS[usage.plan].name}
        </span>
      </div>
      <UsageRow label="Active documents" count={usage.documents} />
      <UsageRow label="Templates" count={usage.templates} />
      <UsageRow label="Storage" count={usage.storageBytes} format={usageBytesLabel} />
      <p className="text-[12px] leading-[1.5] text-[var(--text-3)]">
        Archived documents don’t count. Storage counts the plans, photos, videos and audio you add.
      </p>
      {note ? (
        <div className="mt-3 rounded-[6px] border border-[var(--border)] bg-[var(--surface-3)] p-2.5 text-[12px] leading-[1.5]">
          <p className="mb-1 font-semibold text-[var(--ink)]">{note}</p>
          <p className="text-[var(--text-3)]">
            Pro has unlimited documents and templates, and {PLAN_CONFIGS.pro.storageGb} GB of storage.
          </p>
        </div>
      ) : null}
    </section>
  );
}

function UsageRow({ label, count, format = String }: { label: string; count: UsageCount; format?: (value: number) => string }) {
  const percent = usagePercent(count);
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between text-[13px]">
        <span className="font-medium text-[var(--text-2)]">{label}</span>
        <span className={`font-semibold ${percent >= 90 ? "text-[var(--danger-text)]" : "text-[var(--ink)]"}`}>
          {format(count.used)} / {count.limit === null ? <span aria-label="no limit">∞</span> : format(count.limit)}
        </span>
      </div>
      {count.limit === null ? null : (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-1 h-1.5 w-full overflow-hidden rounded-[3px] bg-[var(--surface-3)]"
        >
          <div
            className="h-full rounded-[3px]"
            style={{
              width: `${percent}%`,
              background: percent >= 90 ? "var(--destructive)" : percent >= 75 ? "var(--warn)" : "var(--accent)",
            }}
          />
        </div>
      )}
    </div>
  );
}
