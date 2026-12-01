"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import { Loader2, Lock, CheckCircle2, AlertCircle } from "lucide-react";

/**
 * Lands the link from a password-reset email and sets the new password.
 *
 * Supabase returns the recovery token in one of several shapes depending on
 * the client's auth flow and the project's email template, and the shape is
 * not something this code gets to choose. So all of them are handled:
 *
 *   ?code=...                      PKCE  → exchangeCodeForSession
 *   ?token_hash=...&type=recovery  OTP   → verifyOtp
 *   #access_token=...&type=recovery      → supabase-js consumes the hash
 *                                          itself; a session simply exists
 *   ?error=... / #error=...              → show the reason
 *
 * Reading window.location rather than useSearchParams is deliberate: it keeps
 * this component out of the Suspense/CSR bailout that stopped the homepage
 * from server-rendering.
 */

type Phase = "verifying" | "ready" | "invalid" | "done";

type Outcome = { ok: true } | { ok: false; message: string };

/**
 * Module scope, not a hook: it touches only the URL and Supabase, returns a
 * verdict, and never sets React state itself.
 */
async function resolveRecoveryToken(): Promise<Outcome> {
  const supabase = createClient();
  const url = new URL(window.location.href);
  const query = url.searchParams;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));

  const described =
    query.get("error_description") ??
    hash.get("error_description") ??
    query.get("error") ??
    hash.get("error");

  if (described) {
    return { ok: false, message: described.replace(/\+/g, " ") };
  }

  try {
    const code = query.get("code");
    const tokenHash = query.get("token_hash");

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
    } else if (tokenHash) {
      const { error } = await supabase.auth.verifyOtp({
        type: "recovery",
        token_hash: tokenHash,
      });
      if (error) throw error;
    }

    // Also covers the hash flow, where supabase-js has already set a session.
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      return {
        ok: false,
        message:
          "This reset link is no longer valid. Links expire after one hour and can only be used once.",
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : "This reset link could not be verified.",
    };
  }
}

export default function ResetPasswordForm() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("verifying");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const outcome = await resolveRecoveryToken();
      if (cancelled) return;

      if (outcome.ok) {
        // Don't leave a usable recovery token in the address bar, the back
        // history or any outgoing Referer header.
        window.history.replaceState({}, "", "/reset-password");
        setPhase("ready");
      } else {
        setError(outcome.message);
        setPhase("invalid");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPhase("done");
      setTimeout(() => router.push("/"), 2500);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update the password.",
      );
    } finally {
      setSaving(false);
    }
  };

  const shell = (children: React.ReactNode) => (
    <div className="mx-auto flex max-w-md flex-col gap-5 px-6 py-24">
      {children}
    </div>
  );

  if (phase === "verifying") {
    return shell(
      <div className="flex items-center gap-3 text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-sm">Checking your reset link…</span>
      </div>,
    );
  }

  if (phase === "invalid") {
    return shell(
      <>
        <h1 className="text-3xl font-black tracking-tight text-white">
          This link didn&apos;t work
        </h1>
        <div className="flex items-start gap-2 rounded-xl border border-orange-500/40 bg-orange-950/30 p-4 text-sm leading-relaxed text-orange-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
        <p className="text-sm leading-relaxed text-slate-400">
          Request a fresh one from the sign-in box — choose{" "}
          <strong className="text-slate-200">Forgot password?</strong> and
          we&apos;ll email a new link.
        </p>
        <Link
          href="/"
          className="w-fit rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-indigo-500"
        >
          Back to PulseFlow
        </Link>
      </>,
    );
  }

  if (phase === "done") {
    return shell(
      <>
        <h1 className="text-3xl font-black tracking-tight text-white">
          Password updated
        </h1>
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 text-sm leading-relaxed text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            You&apos;re signed in with your new password. Taking you back to the
            dashboard…
          </span>
        </div>
      </>,
    );
  }

  return shell(
    <>
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-slate-500">
          <span aria-hidden="true" className="h-px w-6 bg-indigo-500" />
          Account recovery
        </p>
        <h1 className="text-3xl font-black tracking-tight text-white">
          Choose a new password
        </h1>
        <p className="text-sm leading-relaxed text-slate-400">
          At least 8 characters. Once saved you&apos;ll be signed in
          automatically.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-800 bg-red-950/50 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="flex flex-col gap-4">
        <div>
          <label
            htmlFor="new-password"
            className="mb-1 block text-xs font-semibold uppercase text-slate-400"
          >
            New password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              id="new-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pl-9 pr-4 text-sm text-white outline-none focus:border-indigo-500"
              placeholder="••••••••"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="confirm-password"
            className="mb-1 block text-xs font-semibold uppercase text-slate-400"
          >
            Confirm new password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              id="confirm-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pl-9 pr-4 text-sm text-white outline-none focus:border-indigo-500"
              placeholder="••••••••"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white transition hover:bg-indigo-500 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save password"}
        </button>
      </form>
    </>,
  );
}
