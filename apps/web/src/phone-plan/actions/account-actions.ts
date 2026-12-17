// The phone plan page's stand-in for @/app/actions/account-actions (KAL-953 step 2).
import type * as Server from "@/app/actions/account-actions";
import { notOnPhonePlan } from "./shim-result";

export type * from "@/app/actions/account-actions";

export const saveCustomStampsAction: typeof Server.saveCustomStampsAction = () => notOnPhonePlan();
