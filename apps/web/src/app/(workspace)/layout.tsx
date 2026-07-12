import { Suspense } from "react";
import { TabShellWrapper } from "@/components/tab-shell/tab-shell-wrapper";
import { getCurrentUser } from "@/lib/auth";
import AppLoading from "../loading";

type WorkspaceLayoutProps = Readonly<{ children: React.ReactNode }>;

export default function WorkspaceLayout({ children }: WorkspaceLayoutProps) {
  return (
    <Suspense fallback={<AppLoading />}>
      <WorkspaceShell>{children}</WorkspaceShell>
    </Suspense>
  );
}

async function WorkspaceShell({ children }: WorkspaceLayoutProps) {
  const user = await getCurrentUser();

  return user ? (
    <TabShellWrapper user={user}>{children}</TabShellWrapper>
  ) : (
    children
  );
}
