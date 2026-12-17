// The phone plan page's stand-in for @/app/actions/annotation-layer-actions (KAL-953 step 2).
import type * as Server from "@/app/actions/annotation-layer-actions";
import { notOnPhonePlan } from "./shim-result";

export type * from "@/app/actions/annotation-layer-actions";

export const loadAnnotationLayersAction: typeof Server.loadAnnotationLayersAction = () => notOnPhonePlan();
export const saveAnnotationLayersAction: typeof Server.saveAnnotationLayersAction = () => notOnPhonePlan();
