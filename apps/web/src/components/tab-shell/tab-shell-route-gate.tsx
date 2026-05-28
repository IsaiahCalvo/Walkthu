"use client";

import { usePathname } from "next/navigation";
import { TabShell } from "./tab-shell";
import type { CurrentUser } from "@/lib/auth";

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
  );
}
