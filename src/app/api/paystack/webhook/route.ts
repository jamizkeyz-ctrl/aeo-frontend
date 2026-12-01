import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase-server";

/**
 * Paystack webhook.
 *
 * The signature check here was already correct. What was missing is that the
 * event was trusted to say WHAT had been bought: `plan` came from metadata
 * the browser supplied, and the amount was never looked at. A user could set
 * the Paystack amount to ₦100 and the metadata to "agency" and be provisioned
 * for Agency.
 *
 * Now the plan is derived from the amount Paystack actually captured, and the
 * metadata is treated as a hint for logging only. If the amount doesn't match
 * a known plan the event is acknowledged and ignored rather than guessed at.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Must stay in step with the amounts charged in PricingModal.tsx. */
const PLAN_BY_KOBO: Record<number, { tier: "pro" | "agency"; limit: number }> = {
  7_500_000: { tier: "pro", limit: 50 },
  22_500_000: { tier: "agency", limit: 99_999 },
};

/** Constant-time compare; lengths must match first or timingSafeEqual throws. */
function signatureMatches(expected: string, received: string | null): boolean {
  if (!received) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    console.error("PAYSTACK_SECRET_KEY is not configured.");
    return NextResponse.json({ error: "Not configured" }, { status: 500 });
  }

  const rawBody = await req.text();

  const expected = crypto
    .createHmac("sha512", secret)
    .update(rawBody)
    .digest("hex");

  if (!signatureMatches(expected, req.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let event: {
    event?: string;
    data?: {
      id?: number | string;
      reference?: string;
      amount?: number;
      currency?: string;
      status?: string;
      customer?: { email?: string; customer_code?: string };
      metadata?: {
        custom_fields?: { variable_name?: string; value?: string }[];
      };
    };
  };

  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Malformed payload" }, { status: 400 });
  }

  // Acknowledge everything we don't act on, so Paystack stops retrying.
  if (event.event !== "charge.success") {
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }

  const data = event.data ?? {};
  const reference = data.reference ?? String(data.id ?? "");

  if (data.status && data.status !== "success") {
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }

  if (data.currency && data.currency !== "NGN") {
    console.error("Unexpected currency", data.currency, reference);
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }

  // --- the fix: entitlement follows the money, not the metadata -------------
  const matched = PLAN_BY_KOBO[Number(data.amount)];
  if (!matched) {
    const claimed = data.metadata?.custom_fields?.find(
      (f) => f.variable_name === "plan",
    )?.value;
    console.error(
      `Paid amount ${data.amount} matches no plan (claimed "${claimed}") ` +
        `on reference ${reference}. No tier granted.`,
    );
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (err) {
    console.error("Supabase admin client unavailable:", err);
    // 500 so Paystack retries once the environment is fixed.
    return NextResponse.json({ error: "Not configured" }, { status: 500 });
  }

  // --- idempotency ----------------------------------------------------------
  // Paystack retries on timeout. Without this, a retry re-ran the update and
  // reset audits_used to 0, handing the user a fresh month of credits.
  if (reference) {
    const { error: claimError } = await admin
      .from("processed_payments")
      .insert({ reference, amount: data.amount, tier: matched.tier });

    if (claimError) {
      // 23505 = unique_violation: we have already provisioned this payment.
      if (claimError.code === "23505") {
        return NextResponse.json({ status: "duplicate" }, { status: 200 });
      }
      console.error("Could not record payment reference:", claimError);
      return NextResponse.json({ error: "Storage error" }, { status: 500 });
    }
  }

  // --- provision ------------------------------------------------------------
  const userId = data.metadata?.custom_fields?.find(
    (f) => f.variable_name === "user_id",
  )?.value;
  const customerEmail = data.customer?.email;

  const patch = {
    tier: matched.tier,
    audits_limit: matched.limit,
    audits_used: 0,
    paystack_customer_code: data.customer?.customer_code ?? null,
    updated_at: new Date().toISOString(),
  };

  // Prefer the user id. Falling back to email is kept because older checkouts
  // may not carry one, but it is only safe because Paystack reports the email
  // that actually paid.
  const query = userId
    ? admin.from("profiles").update(patch).eq("id", userId)
    : customerEmail
      ? admin.from("profiles").update(patch).eq("email", customerEmail)
      : null;

  if (!query) {
    console.error("No user id or email on payment", reference);
    return NextResponse.json({ status: "unmatched" }, { status: 200 });
  }

  const { data: updated, error: dbError } = await query.select("id");

  if (dbError) {
    console.error("Provisioning failed:", dbError, reference);
    return NextResponse.json({ error: "Provisioning failed" }, { status: 500 });
  }

  if (!updated || updated.length === 0) {
    // Paid, but no profile matched. Do not retry forever — surface it instead.
    console.error(
      `Payment ${reference} matched no profile (user_id=${userId ?? "none"}, ` +
        `email=${customerEmail ?? "none"}). Manual provisioning needed.`,
    );
    return NextResponse.json({ status: "unmatched" }, { status: 200 });
  }

  console.log(`Provisioned ${matched.tier} for ${updated[0].id} (${reference})`);
  return NextResponse.json({ status: "success" }, { status: 200 });
}
