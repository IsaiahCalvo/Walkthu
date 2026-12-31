"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import type { CurrentUser } from "@/lib/auth";
import { FrameReady } from "@/components/frame-ready";

const TabShell = dynamic(() =>
  import("./tab-shell").then((mod) => mod.TabShell),
);

type Props = {
  user: CurrentUser;
  isNightly?: boolean;
  children: React.ReactNode;
};

function isStandaloneRoute(pathname: string | null): boolean {
  return pathname?.startsWith("/dev/") ?? false;
}

export function TabShellRouteGate({ user, isNightly, children }: Props) {
  if (isStandaloneRoute(usePathname())) {
    return (
      <>
        <FrameReady />
        {children}
      </>
    );
  }

  return (
    <DynamicLoadErrorBoundary
      title="Couldn’t load workspace"
      message="The app failed to load. Try it again."
      logTag="[shell:load-failed]"
    >
      <TabShell
        isNightly={isNightly}
        user={{
          id: user.id,
          isGuest: user.isGuest,
          email: user.email ?? null,
          displayName: user.displayName,
          accountPlan: user.accountPlan,
          billingPlanId: user.billingPlanId,
          preferences: user.preferences,
        }}
      >
        {/* TabShell loads on its own; index.html's frame stays until it draws (#954). */}
        <FrameReady />
        {children}
      </TabShell>
    </DynamicLoadErrorBoundary>
  );
}
