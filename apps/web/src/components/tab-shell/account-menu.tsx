"use client";
import { createContext, useContext, type ReactNode } from "react";
import { AvatarMenu } from "./avatar-menu";
type AccountUser = { id: string; email: string | null; displayName: string | null };
const AccountContext = createContext<AccountUser | null>(null);
export function AccountMenuProvider({ user, children }: { user: AccountUser; children: ReactNode }) {
  return <AccountContext.Provider value={user}>{children}</AccountContext.Provider>;
}
export function AccountMenu() {
  const user = useContext(AccountContext);
  return user?.id ? <AvatarMenu user={user} /> : null;
}
