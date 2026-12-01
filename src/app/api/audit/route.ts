import { NextRequest, NextResponse } from "next/server";
import { createAdminClient, getVerifiedUser } from "@/lib/supabase-server";

/**
 * POST /api/audit — the only way to start an audit.
 *
 * Before this route existed the browser called the Python engine directly at
 * NEXT_PUBLIC_API_BASE_URL. That URL was in the page source, the engine had no
 * authentication, and the quota check ran in React — so anyone could run
 * unlimited audits against the OpenAI and Tavily accounts without even holding
 * a PulseFlow account.
 *
 * Everything that decides whether an audit may run now happens here, on the
 * server:
 *   1. the caller's identity comes from a verified Supabase session, never
 *      from the request body;
 *   2. the quota is checked and consumed in one atomic SQL call, so two
 *      concurrent requests cannot both spend the last credit;
 *   3. the engine is called with a secret key that never reaches the browser.
 *
 * The engine's URL and key must NOT be NEXT_PUBLIC_*.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ENGINE_URL = process.env.AEO_ENGINE_URL;
const ENGINE_KEY = process.env.AEO_ENGINE_API_KEY;

/** Anonymous visitors may still try the product; this caps what that costs. */
const ANON_AUDITS_PER_DAY = Number(process.env.ANON_AUDITS_PER_DAY ?? 2);

type Mode = "single" | "compare";

type Body = {
  mode?: Mode;
  target_brand?: string;
  target_domain?: string;
  brand_a_name?: string;
  brand_a_domain?: string;
  brand_b_name?: string;
  brand_b_domain?: string;
  category?: string;
};

const cleanDomain = (d: string) =>
  d.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "").slice(0, 253);

const cleanText = (s: string) => s.trim().slice(0, 120);

function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

export async function POST(req: NextRequest) {
  if (!ENGINE_URL || !ENGINE_KEY) {
    console.error("AEO_ENGINE_URL or AEO_ENGINE_API_KEY is not configured.");
    return NextResponse.json(
      { error: "Audit engine is not configured." },
      { status: 503 },
    );
  }

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const mode: Mode = body.mode === "compare" ? "compare" : "single";

  // ---- validate input ------------------------------------------------------
  const category = cleanText(body.category ?? "");
  if (!category) {
    return NextResponse.json(
      { error: "A category is required." },
      { status: 400 },
    );
  }

  let enginePayload: Record<string, unknown>;
  let enginePath: string;

  if (mode === "compare") {
    const aName = cleanText(body.brand_a_name ?? "");
    const aDomain = cleanDomain(body.brand_a_domain ?? "");
    const bName = cleanText(body.brand_b_name ?? "");
    const bDomain = cleanDomain(body.brand_b_domain ?? "");
    if (!aName || !aDomain || !bName || !bDomain) {
      return NextResponse.json(
        { error: "Both brands need a name and a domain." },
        { status: 400 },
      );
    }
    enginePath = "/api/v1/aeo/compare-audit";
    enginePayload = {
      brand_a_name: aName,
      brand_a_domain: aDomain,
      brand_b_name: bName,
      brand_b_domain: bDomain,
      category,
    };
  } else {
    const name = cleanText(body.target_brand ?? "");
    const domain = cleanDomain(body.target_domain ?? "");
    if (!name || !domain) {
      return NextResponse.json(
        { error: "A brand name and domain are required." },
        { status: 400 },
      );
    }
    enginePath = "/api/v1/aeo/batch-audit";
    enginePayload = { target_brand: name, target_domain: domain, category };
  }

  // ---- identify the caller -------------------------------------------------
  const user = await getVerifiedUser();

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (err) {
    console.error("Supabase admin client unavailable:", err);
    return NextResponse.json(
      { error: "Service temporarily unavailable." },
      { status: 503 },
    );
  }

  // ---- spend a credit ------------------------------------------------------
  if (user) {
    // consume_audit_credit() increments audits_used only if the plan allows
    // it, and returns false otherwise — one statement, so concurrent requests
    // cannot both spend the last credit.
    const { data: allowed, error: rpcError } = await admin.rpc(
      "consume_audit_credit",
      { p_user_id: user.id },
    );

    if (rpcError) {
      console.error("consume_audit_credit failed:", rpcError);
      return NextResponse.json(
        { error: "Could not verify your plan. Please try again." },
        { status: 500 },
      );
    }

    if (allowed === false) {
      return NextResponse.json(
        {
          error: "You have used every audit on your current plan.",
          code: "quota_exceeded",
        },
        { status: 402 },
      );
    }
  } else {
    const { data: allowed, error: rpcError } = await admin.rpc(
      "consume_anon_audit_credit",
      { p_ip: clientIp(req), p_daily_limit: ANON_AUDITS_PER_DAY },
    );

    if (rpcError) {
      console.error("consume_anon_audit_credit failed:", rpcError);
      return NextResponse.json(
        { error: "Could not start the audit. Please try again." },
        { status: 500 },
      );
    }

    if (allowed === false) {
      return NextResponse.json(
        {
          error:
            "Free audits for today are used up. Create an account to keep going.",
          code: "anon_limit_reached",
        },
        { status: 429 },
      );
    }
  }

  // ---- call the engine -----------------------------------------------------
  // user_id is attached here, from the verified session. The engine used to
  // take it from the request body, so anyone could attribute an audit to
  // anyone.
  try {
    const res = await fetch(`${ENGINE_URL}${enginePath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ENGINE_KEY,
      },
      body: JSON.stringify({ ...enginePayload, user_id: user?.id ?? null }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("Engine rejected audit:", res.status, detail.slice(0, 500));
      return NextResponse.json(
        { error: "The audit engine could not start this job." },
        { status: 502 },
      );
    }

    const data = await res.json();
    return NextResponse.json(
      { job_id: data.job_id, status: data.status ?? "processing" },
      { status: 202 },
    );
  } catch (err) {
    console.error("Engine request failed:", err);
    return NextResponse.json(
      { error: "The audit engine is not responding." },
      { status: 504 },
    );
  }
}
