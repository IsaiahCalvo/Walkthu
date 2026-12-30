import "server-only";

import { packageResponse } from "./package-response";
import { loadWalkPackageInput } from "./walk-package-load";

export async function walkPackageResponse(
  supabase: Parameters<typeof loadWalkPackageInput>[0],
  walkthroughId: string,
  headers: HeadersInit,
  ownerId?: string,
  options?: { listRedactions?: boolean; wholeCopy?: boolean },
) {
  const input = await loadWalkPackageInput(supabase, walkthroughId, ownerId);
  return input ? packageResponse(input, headers, options) : null;
}
