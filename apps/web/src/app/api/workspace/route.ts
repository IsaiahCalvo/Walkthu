import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getActiveOrganizationWorkspace } from "@/lib/organizations";
import { createClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const user = await requireUser();
  const supabase = await createClient();
  const workspace = await getActiveOrganizationWorkspace({
    supabase,
    userId: user.id,
  });

  return NextResponse.json({ ok: true, workspace });
}
