"use client";

import React, { useState } from "react";
import { createClient } from "@/lib/supabase";
import { Loader2, Mail, Lock, CheckCircle2, X, ArrowLeft } from "lucide-react";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: "signin" | "signup";
}

type Mode = "signin" | "signup" | "reset";

export default function AuthModal({
  isOpen,
  onClose,
  initialMode = "signin",
}: AuthModalProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<Mode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Reset the form when the modal opens, or when the caller switches between
  // sign-in and sign-up. Adjusted during render rather than in an effect:
  // React throws this render away and re-runs immediately with the new state,
  // so there is no extra committed render and no cascading-update warning.
  const [lastOpen, setLastOpen] = useState(isOpen);
  const [lastInitialMode, setLastInitialMode] = useState(initialMode);
  if (isOpen !== lastOpen || initialMode !== lastInitialMode) {
    setLastOpen(isOpen);
    setLastInitialMode(initialMode);
    if (isOpen) {
      setMode(initialMode);
      setError(null);
      setMessage(null);
      setPassword("");
    }
  }

  if (!isOpen) return null;

  const supabase = createClient();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      if (mode === "reset") {
        // window.location.origin rather than a hardcoded host, so this also
        // works on Vercel preview deployments. Every origin used here must be
        // listed under Authentication → URL Configuration → Redirect URLs in
        // Supabase, or the link in the email will refuse to come back.
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;

        // Deliberately the same message whether or not the address exists —
        // a different response would let anyone test which emails have
        // accounts here.
        setMessage(
          "If an account exists for that address, a reset link is on its way. Check your inbox and spam folder.",
        );
        setEmail("");
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMessage("Account created. Check your email to confirm registration.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const heading =
    mode === "signup"
      ? "Create Workspace Account"
      : mode === "reset"
        ? "Reset your password"
        : "Sign In to PulseFlow AEO";

  const cta =
    mode === "signup"
      ? "Sign Up"
      : mode === "reset"
        ? "Send reset link"
        : "Sign In";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-md space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 text-slate-400 transition hover:text-white"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="space-y-1.5">
          <h3 className="text-xl font-bold text-white">{heading}</h3>
          {mode === "reset" && (
            <p className="text-xs leading-relaxed text-slate-400">
              Enter the email you signed up with and we&apos;ll send you a link
              to choose a new password. The link expires in one hour.
            </p>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-800 bg-red-950/50 p-3 text-xs text-red-300">
            {error}
          </div>
        )}

        {message && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-800 bg-emerald-950/50 p-3 text-xs leading-relaxed text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            {message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-xs font-semibold uppercase text-slate-400"
            >
              Email
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pl-9 pr-4 text-sm text-white outline-none focus:border-indigo-500"
                placeholder="name@company.com"
              />
            </div>
          </div>

          {mode !== "reset" && (
            <div>
              <div className="mb-1 flex items-baseline justify-between">
                <label
                  htmlFor="auth-password"
                  className="text-xs font-semibold uppercase text-slate-400"
                >
                  Password
                </label>
                {mode === "signin" && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("reset");
                      setError(null);
                      setMessage(null);
                    }}
                    className="text-xs font-medium text-indigo-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === "signup" ? 8 : undefined}
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pl-9 pr-4 text-sm text-white outline-none focus:border-indigo-500"
                  placeholder="••••••••"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2.5 font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : cta}
          </button>
        </form>

        <div className="border-t border-slate-800 pt-3 text-center">
          {mode === "reset" ? (
            <button
              onClick={() => {
                setMode("signin");
                setError(null);
                setMessage(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:underline"
            >
              <ArrowLeft className="h-3 w-3" />
              Back to sign in
            </button>
          ) : (
            <button
              onClick={() => {
                setMode(mode === "signup" ? "signin" : "signup");
                setError(null);
                setMessage(null);
              }}
              className="text-xs text-indigo-400 hover:underline"
            >
              {mode === "signup"
                ? "Already have an account? Sign in"
                : "Need a workspace account? Sign up"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
