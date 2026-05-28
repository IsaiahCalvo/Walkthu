import type { CurrentUser } from "@/lib/auth";
import { TabShellRouteGate } from "./tab-shell-route-gate";

type Props = {
  user: CurrentUser;
  children: React.ReactNode;
};

export function TabShellWrapper({ user, children }: Props) {
  return <TabShellRouteGate user={user}>{children}</TabShellRouteGate>;
}
