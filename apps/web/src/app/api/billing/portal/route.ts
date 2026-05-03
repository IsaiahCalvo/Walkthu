import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getAppUrl, getStripe } from "@/lib/stripe-server";

export async function POST() {
  const user = await requireUser();
  const stripe = getStripe();
  const appUrl = getAppUrl();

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
    return NextResponse.json(
      { ok: false, reason: "No Stripe customer was found for this account." },
      { status: 404 },
    );
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: customer.id,
    return_url: `${appUrl}/?billing=portal`,
  });

  return NextResponse.json({ ok: true, url: session.url });
}
