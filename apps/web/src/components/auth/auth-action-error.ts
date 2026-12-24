import { ServerActionError } from "@/lib/web-runtime/action-client";

export function formatAuthActionError(
  caught: unknown,
  networkFallback: string,
  serviceFallback: string,
): string {
  if (caught instanceof ServerActionError && typeof caught.status === "number") {
    return serviceFallback;
  }
  return networkFallback;
}
