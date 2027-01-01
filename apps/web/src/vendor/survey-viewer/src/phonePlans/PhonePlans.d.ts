import type { ReactNode } from "react";
import type { PhoneApp, PhoneStore, PlansApi } from "./planRules.js";

/** The plans in the iPhone apps' Settings > Subscription (KAL-1087). */
export default function PhonePlans(props: {
  app: PhoneApp;
  store: PhoneStore;
  api: PlansApi;
  features: { pro: string[]; suite: string[] };
  /** The app's own word that this person has a paid plan. */
  covered?: boolean;
  onChanged?: () => void;
  /** The plan by name, over it all, and alone when there is nothing to sell. */
  current?: ReactNode;
}): ReactNode;
