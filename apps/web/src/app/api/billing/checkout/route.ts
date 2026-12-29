import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getAppUrl } from "@/lib/stripe-server";
import { LEGAL_CONTACT_EMAIL } from "@/lib/legal-info";
import { startSuiteCheckout, suiteKeyConfigured } from "@/lib/kalvoe-suite";

// Walkthru Pro is the one plan sold here, through the Kal Voe suite checkout
// (KAL-856): the same plan and price as kalvoe.com. The plan is tied to this
// account's email and turned on by /api/billing/suite-sync. Enterprise is set
// up by hand, and the larger Pro plans are no longer sold (KAL-1047).
export async function POST(request: Request) {
  const user = await requireUser();
  const body = (await request.json().catch(() => ({}))) as {
    plan?: unknown;
    billingPlanId?: unknown;
    cycle?: unknown;
  };
  // An app left open since before the change can still ask for the others.
  if (body.plan === "enterprise" || (body.billingPlanId ?? "pro_50") !== "pro_50") {
    return NextResponse.json(
      { ok: false, reason: `This plan can’t be bought here. Write to ${LEGAL_CONTACT_EMAIL} and we’ll set it up.` },
      { status: 400 },
    );
  }
  // Without the suite key a plan could be paid for but never turned on.
  if (!user.email || !suiteKeyConfigured()) {
    return NextResponse.json(
      { ok: false, reason: `Pro can’t be bought here yet. Write to ${LEGAL_CONTACT_EMAIL} and we’ll set it up.` },
      { status: 503 },
    );
  }
  try {
    const url = await startSuiteCheckout({
      email: user.email,
      cycle: body.cycle === "yearly" ? "yearly" : "monthly",
      returnUrl: `${getAppUrl()}/?section=settings&tab=subscription`,
    });
    return NextResponse.json({ ok: true, url });
  } catch (cause) {
    console.error("Kal Voe checkout failed", cause);
    return NextResponse.json(
      { ok: false, reason: "Could not start checkout. Try again in a minute." },
      { status: 502 },
    );
  }
}
