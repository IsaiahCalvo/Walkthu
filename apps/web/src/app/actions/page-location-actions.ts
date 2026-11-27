"use server";

import {
  PAGE_LOCATION_FIELD_MAX,
  normalizeSuiteText,
} from "@walkthrough/shared";
import { requireUser } from "@/lib/auth";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { writePageLocation } from "@/lib/page-locations";
import { createClient } from "@/utils/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Blank and copied pages use pageIndex > MAX_SOURCE_PAGE_INDEX (1_000_000);
// match Postgres int4 max so Building, Wing, and Floor save on them (#391).
const MAX_PAGE_INDEX = 2_147_483_647;

export type PageLocationInput = {
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  building?: string | null;
  wing?: string | null;
  floorLabel?: string | null;
};

export type SavePageLocationResult =
  | {
      ok: true;
      location: { building: string | null; wing: string | null; floorLabel: string | null };
    }
  | { ok: false; reason: string };

/**
 * Sets one page's Building, Wing and Floor (KAL-587). The database copies them
 * onto every node on the page, and onto nodes placed there later.
 */
export async function savePageLocationAction(
  input: PageLocationInput,
): Promise<SavePageLocationResult> {
  if (
    !input ||
    typeof input.walkthroughId !== "string" ||
    !UUID.test(input.walkthroughId) ||
    typeof input.floorId !== "string" ||
    !UUID.test(input.floorId) ||
    !Number.isSafeInteger(input.pageIndex) ||
    input.pageIndex < 0 ||
    input.pageIndex > MAX_PAGE_INDEX
  ) {
    return { ok: false, reason: "Invalid page." };
  }
  const building = normalizeSuiteText(input.building, "Building", PAGE_LOCATION_FIELD_MAX);
  const wing = normalizeSuiteText(input.wing, "Wing", PAGE_LOCATION_FIELD_MAX);
  const floorLabel = normalizeSuiteText(input.floorLabel, "Floor", PAGE_LOCATION_FIELD_MAX);
  for (const result of [building, wing, floorLabel]) {
    if (!result.ok) return { ok: false, reason: result.reason };
  }
  const values = {
    building: building.ok ? building.value : null,
    wing: wing.ok ? wing.value : null,
    floor_label: floorLabel.ok ? floorLabel.value : null,
  };

  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "You cannot change pages in this walkthrough." };

  const { data: floor, error: floorError } = await supabase
    .from("floors")
    .select("id")
    .eq("id", input.floorId)
    .eq("walkthrough_id", access.walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();
  if (floorError || !floor) return { ok: false, reason: "Page not found." };

  const saved = await writePageLocation(supabase, {
    ownerId: user.id,
    walkthroughId: access.walkthroughId,
    floorId: input.floorId,
    pageIndex: input.pageIndex,
    values,
  });
  if (!saved) return { ok: false, reason: "Could not save the page. Try again." };
  return {
    ok: true,
    location: {
      building: values.building,
      wing: values.wing,
      floorLabel: values.floor_label,
    },
  };
}
