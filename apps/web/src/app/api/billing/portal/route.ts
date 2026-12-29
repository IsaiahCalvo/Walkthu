import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getAppUrl, getStripe } from "@/lib/stripe-server";
import { createClient } from "@/utils/supabase/server";
import { suitePortalUrl } from "@/lib/kalvoe-suite";

export async function POST(request: Request) {
  const user = await requireUser();
  const stripe = getStripe();
  const appUrl = getAppUrl();
  const body = (await request.json().catch(() => ({}))) as {
    organizationId?: unknown;
  };

  if (typeof body.organizationId === "string" && body.organizationId) {
    const supabase = await createClient();
    const { data: member, error: memberErr } = await supabase
      .from("organization_members")
      .select("role")
      .eq("organization_id", body.organizationId)
      .eq("user_id", user.id)
      .eq("status", "active")
      .maybeSingle();
    if (memberErr) {
      return NextResponse.json({ ok: false, reason: memberErr.message }, { status: 500 });
    }
    if (member?.role !== "owner") {
      return NextResponse.json(
        { ok: false, reason: "Only the workspace owner can manage billing." },
        { status: 403 },
      );
    }

    const { data: organization, error: organizationErr } = await supabase
      .from("organizations")
      .select("stripe_customer_id")
      .eq("id", body.organizationId)
      .maybeSingle();
    if (organizationErr) {
      return NextResponse.json(
        { ok: false, reason: organizationErr.message },
        { status: 500 },
      );
    }
    if (!organization?.stripe_customer_id) {
      return NextResponse.json(
        { ok: false, reason: "This workspace does not have Stripe billing yet." },
        { status: 404 },
      );
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: organization.stripe_customer_id,
      return_url: `${appUrl}/?section=settings&tab=subscription&billing=portal`,
    });
    return NextResponse.json({ ok: true, url: session.url });
  }

  if (!user.email) {
    return NextResponse.json(
      { ok: false, reason: "Your account does not have an email address." },
      { status: 400 },
    );
  }

  const customers = await stripe.customers.list({
    email: user.email,
    limit: 1,
  });
  const customer = customers.data[0];
  if (!customer) {
    // A Walkthru Pro or Suite plan bought through Kal Voe (KAL-856) is billed
    // on the suite's Stripe account, so its billing page comes from there.
    const suiteUrl = await suitePortalUrl(user.email, `${appUrl}/?section=settings&tab=subscription`).catch(
      () => null,
    );
    if (suiteUrl) return NextResponse.json({ ok: true, url: suiteUrl });
    return NextResponse.json(
      { ok: false, reason: "No Stripe customer was found for this account." },
      { status: 404 },
    );
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: customer.id,
    return_url: `${appUrl}/?section=settings&tab=subscription&billing=portal`,
  });

  return NextResponse.json({ ok: true, url: session.url });
}
