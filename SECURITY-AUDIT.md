# PulseFlow AEO — security and quality audit

Audited 1 December 2026 · `aeo-dashboard` (Next.js 16.3) + `aeo-backend` (FastAPI)
Method: full read of both codebases, git history scan for leaked secrets, trace of the payment, entitlement and audit-execution paths end to end.

**Headline: the paywall does not hold.** There are four independent ways to get paid features without paying, and one of them needs no account at all. Everything else in this document is secondary to that.

Good news first: **no secrets have ever been committed** to either repo. I scanned all of both histories for live key patterns (`sk-`, `sk_live_`, `tvly-`, JWT prefixes, Resend keys) — only environment-variable *names* appear. `.env` and `.env.local` are correctly ignored and were never tracked. Nothing needs rotating on that account.

---

## P0 — Revenue and cost leaks. Fix this week.

### 1. The backend API is completely unauthenticated

`aeo_engine.py` exposes `POST /api/v1/aeo/batch-audit`, `POST /api/v1/aeo/compare-audit` and `GET /api/v1/aeo/jobs/{job_id}` with **no auth dependency, no API key, no rate limit**, and:

```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],        # any origin
    allow_credentials=True,     # also invalid: browsers reject * with credentials
    allow_methods=["*"],
    allow_headers=["*"],
)
```

Anyone who reads your page source finds `pulseflow-aeo-backend.onrender.com` and can run audits in a loop forever. Each audit fans out across four engines and calls OpenAI and Tavily. **This is a direct, uncapped bill on your accounts**, and it needs no PulseFlow account to exploit.

This is the single most urgent item. Minimum viable fix:

```python
from fastapi import Header, HTTPException

async def require_key(x_api_key: str = Header(None)):
    expected = os.getenv("PULSEFLOW_API_KEY")
    if not expected or not secrets.compare_digest(x_api_key or "", expected):
        raise HTTPException(status_code=401, detail="Unauthorized")

@app.post("/api/v1/aeo/batch-audit", dependencies=[Depends(require_key)])
```

That alone stops anonymous abuse, but note it only moves the problem: the key would have to live in the browser if the frontend keeps calling the backend directly. **The correct fix is to stop calling the backend from the browser.** Proxy through a Next.js route handler (`/api/audit`) that reads the Supabase session server-side, checks the user's quota, and then calls the backend with a secret key that never reaches the client. That also fixes items 2 and 3 below in the same change.

Also set a hard spend cap in the OpenAI dashboard today, regardless. It's the only control that works while the rest is being fixed.

### 2. Users can upgrade themselves to Agency for free, from the browser console

`PricingModal.tsx` writes the tier **client-side** after Paystack's callback:

```ts
const finalizeUpgrade = async () => {
  const supabase = createClient();          // anon key, runs in the browser
  await supabase.from("profiles").update({
    tier: plan,                             // "pro" | "agency"
    audits_limit: plan === "agency" ? 99999 : 50,
    audits_used: 0,
  }).eq("id", userId);
```

If row-level security lets a user update their own `profiles` row — and this code only works if it does — then any signed-in user can open DevTools and run that same update with no payment.

**Check which it is right now**, in the Supabase SQL editor:

```sql
select policyname, cmd, qual, with_check
from pg_policies
where tablename = 'profiles';
```

If there is a permissive `UPDATE` policy on `profiles` for `authenticated`, the paywall is open today. The fix is to make `tier`, `audits_limit` and `audits_used` writable **only** by the service role:

```sql
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
```

Then delete `finalizeUpgrade`'s database write entirely. The webhook is the only thing that should ever set a tier; the client should just re-fetch the profile.

### 3. Pay ₦100, get Agency

The plan is chosen in the browser and the webhook trusts it:

```ts
// PricingModal.tsx — client controls BOTH of these
amount: amountInKobo,
metadata: { custom_fields: [{ variable_name: "plan", value: plan }] }
```

```ts
// webhook/route.ts — reads the plan, never checks what was actually paid
const plan = planField?.value || "pro";
const auditsLimit = plan === "agency" ? 99999 : 50;
```

A user edits the amount to 10000 (₦100) and the plan to `agency`, pays, and the webhook provisions Agency. The signature verification is genuinely correct — it just verifies that Paystack really sent an event, not that the event bought what it claims.

Fix: derive the plan from the amount server-side and ignore the metadata.

```ts
const PLAN_BY_KOBO: Record<number, "pro" | "agency"> = {
  7500000: "pro",
  22500000: "agency",
};
const plan = PLAN_BY_KOBO[data.amount];
if (!plan) {
  console.error("Unrecognised amount", data.amount, data.reference);
  return NextResponse.json({ status: "ignored" }, { status: 200 });
}
```

Better still, move checkout to Paystack **Initialize Transaction** server-side so the amount is never client-controlled in the first place.

### 4. The quota is decorative

`AuditEngine.tsx:328` checks the limit in the browser:

```ts
if (profile && profile.tier === "free" && profile.audits_used >= profile.audits_limit) {
```

and **nothing anywhere increments `audits_used`.** I grepped both codebases: it is read in two places, reset to `0` by the webhook, and never incremented. So the counter sits at 0 forever and the free tier is unlimited even for users who don't bypass anything. The check is also trivially skipped by calling the backend directly (item 1).

Increment it server-side in the same proxy route that enforces the quota.

---

## P1 — Will bite you. Fix this month.

### 5. The cron endpoint fails open

```ts
if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
```

If `CRON_SECRET` is not set in Vercel, the condition short-circuits and **the route is public**. Anyone can `GET /api/cron/weekly-monitor` and trigger a full audit run across every monitored brand plus the emails that follow — cost amplification and a mail-reputation risk.

Check Vercel → Settings → Environment Variables for `CRON_SECRET` right now. Then invert the logic so a missing secret fails closed:

```ts
const secret = process.env.CRON_SECRET;
if (!secret || authHeader !== `Bearer ${secret}`) {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
```

### 6. Missing dependency — `apscheduler`

`aeo_scheduler.py` imports `apscheduler`, which is **not in `requirements.txt`**. The file lists `schedule` instead, which nothing imports. Any deploy that loads the scheduler module crashes on import.

### 7. `requirements.txt` is UTF-16 and completely unpinned

```
requirements.txt: Unicode text, UTF-16, little-endian, with CRLF line terminators
```

pip expects UTF-8; UTF-16 fails or parses strangely on many setups. And not one package is pinned, so every deploy pulls the latest `openai`, `supabase` and `fastapi` — a breaking release takes production down with no code change on your side. Rewrite as UTF-8 with pins:

```
fastapi==0.115.*
uvicorn==0.32.*
openai==1.*
supabase==2.*
apscheduler==3.10.*
...
```

### 8. Jobs live in a dict in memory

```python
job_store: Dict[str, Dict[str, Any]] = {}
```

Render restarts and sleeps on idle. Every in-flight audit is lost on restart, and this cannot scale past one instance. The Supabase fallback in `get_job_status` only covers jobs whose insert succeeded — and that insert is wrapped in a `try/except` that merely prints. Make Supabase the source of truth and treat `job_store` as a cache.

### 9. `user_id` is unverified in audit requests

`start_batch_audit` writes `created_by: req.user_id` straight from the request body. Anyone can attribute audits to any user, or none. Once the Next.js proxy exists, take the user id from the verified session and never from the body.

### 10. Report pages have no access control

`/report/[jobId]` performs no auth check of any kind, and `GET /api/v1/aeo/jobs/{job_id}` returns full report data to anyone with the id. The ids are UUIDv4, so they're unguessable — this is "secret URL" security, which is a legitimate choice for shareable reports but should be a *decision*, not an accident. Add an explicit `is_public` flag per report so customers can keep audits private.

---

## P2 — Quality and correctness

**11. HTML injection in alert emails.** `aeo_notifier.py` interpolates `target_brand` and prompt text into the HTML body and the subject line unescaped:

```python
msg["Subject"] = f"⚠️ Alert: {target_brand} Share of Voice dropped to {current_sov}%"
lost_items_html = "".join([f"<li>...<i>\"{p}\"</i></li>" for p in lost_prompts[:5]])
```

Brand names come from user input. Escape with `html.escape()` for the body, and strip newlines from anything entering a header — a `\n` in `target_brand` is header injection.

**12. Prompt-injection surface.** Brand name and category are interpolated into LLM prompts in `aeo_batch_processor.py` and `aeo_remediation_service.py`. The blast radius is mostly the attacker's own audit, but generated output flows into emails and shareable reports, so treat model output as untrusted when rendering it.

**13. Silent failure everywhere.** 11 `except Exception` blocks in `aeo_engine.py` alone, most ending at `print()`. On Render those prints vanish. You will not find out when Supabase inserts start failing. Add Sentry or equivalent, and at minimum stop swallowing database errors.

**14. `get_job_status` returns `null` with HTTP 200** when a job isn't found — it falls off the end of the function. Should be a 404.

**15. Service-role key falls back to the anon key.** Both API routes do:

```ts
process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
```

If the service-role variable is ever missing, the webhook quietly runs with wrong privileges — or an empty string — instead of failing loudly. Throw on startup when it's absent.

**16. The "#1 Top Cited Entity" badge is unconditional.** `/badge/top-cited.svg` is a static SVG asserting a rank that was never checked. Anyone can embed it on any site. For a company selling citation *measurement*, shipping an unverifiable badge is an own goal. Make it dynamic per brand and generated from a real audit result, or drop it.

**17. Deployment hygiene.** `venv/` (53 MB) sits inside the backend folder — correctly gitignored, but it should live outside the project. There are no tests in either repo, and no CI: nothing catches a broken build before Vercel deploys it.

---

## Suggested order

**This week**
1. Hard spend cap on OpenAI and Tavily (5 minutes, caps the worst case immediately)
2. Run the `pg_policies` query in §2 and lock down `profiles` writes
3. Add the API key to the backend and set `CRON_SECRET`
4. Amount-to-plan mapping in the webhook (§3)

**Next**
5. Build the `/api/audit` proxy route — kills items 1, 3, 4 and 9 at once and is the right architecture regardless
6. Fix `requirements.txt` (encoding, pins, `apscheduler`)
7. Move job state into Supabase properly

**Then**
8. Escape email HTML, add error reporting, fix the 404, add `is_public` to reports

---

## What's genuinely good

Worth saying, because it's not all bad: the Paystack HMAC verification is correct and many projects get that wrong. Secrets have never been committed. The AI-crawler robots config and the server-rendering work from September are solid. The audit engine's prompt taxonomy and the concurrency semaphore show real thought. The problems above are almost entirely *trust-boundary* problems — logic that belongs on the server running in the browser — and they cluster in one place, which means one well-placed proxy route fixes most of them.
