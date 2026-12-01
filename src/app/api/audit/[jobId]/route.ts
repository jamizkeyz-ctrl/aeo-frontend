import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/audit/[jobId] — poll a job's status.
 *
 * Deliberately open to anyone holding the job id, because a shareable report
 * link is a product feature and /report/[jobId] has always been public. Job
 * ids are UUIDv4, so this is unguessable-URL access, not access control.
 *
 * If you later want private reports, add an `is_public` column to audit_jobs
 * and check the session here before returning a row that isn't public.
 *
 * Its job is to keep the engine key server-side: the browser can no longer
 * reach the engine directly now that the engine requires a key.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ENGINE_URL = process.env.AEO_ENGINE_URL;
const ENGINE_KEY = process.env.AEO_ENGINE_API_KEY;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;

  if (!UUID_RE.test(jobId)) {
    return NextResponse.json({ error: "Unknown job." }, { status: 404 });
  }

  if (!ENGINE_URL || !ENGINE_KEY) {
    console.error("AEO_ENGINE_URL or AEO_ENGINE_API_KEY is not configured.");
    return NextResponse.json(
      { error: "Audit engine is not configured." },
      { status: 503 },
    );
  }

  try {
    const res = await fetch(`${ENGINE_URL}/api/v1/aeo/jobs/${jobId}`, {
      headers: { "x-api-key": ENGINE_KEY },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });

    if (res.status === 404) {
      return NextResponse.json({ error: "Unknown job." }, { status: 404 });
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: "Could not read the job status." },
        { status: 502 },
      );
    }

    const data = await res.json();

    // The engine returns null with a 200 when a job is missing. Translate it.
    if (!data) {
      return NextResponse.json({ error: "Unknown job." }, { status: 404 });
    }

    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("Job status request failed:", err);
    return NextResponse.json(
      { error: "The audit engine is not responding." },
      { status: 504 },
    );
  }
}
