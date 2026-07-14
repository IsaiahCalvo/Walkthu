"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import type { CurrentUser } from "@/lib/auth";

const TabShell = dynamic(() =>
  import("./tab-shell").then((mod) => mod.TabShell),
);

type Props = {
  user: CurrentUser;
  children: React.ReactNode;
};

function isStandaloneRoute(pathname: string | null): boolean {
  return pathname?.startsWith("/dev/") ?? false;
}

export function TabShellRouteGate({ user, children }: Props) {
  if (isStandaloneRoute(usePathname())) {
    return <>{children}</>;
  }

  return (
    <DynamicLoadErrorBoundary
      title="Couldn’t load workspace"
      message="The app failed to load. Try it again."
      logTag="[shell:load-failed]"
    >
      <TabShell
        user={{
          id: user.id,
          email: user.email ?? null,
          displayName: user.displayName,
          accountPlan: user.accountPlan,
          billingPlanId: user.billingPlanId,
          preferences: user.preferences,
        }}
      >
        {children}
      </TabShell>
    </DynamicLoadErrorBoundary>
  );
}
