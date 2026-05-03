import type { CurrentUser } from "@/lib/auth";
import { TabShell } from "./tab-shell";

type Props = {
  user: CurrentUser;
  children: React.ReactNode;
};

export function TabShellWrapper({ user, children }: Props) {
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
