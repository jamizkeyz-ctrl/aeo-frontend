import type { Metadata } from "next";
import React from "react";

import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import ResetPasswordForm from "@/components/ResetPasswordForm";

/**
 * Server component so the page can carry metadata. The token handling lives
 * in the client child.
 *
 * noindex because the URL only ever arrives by email, carries a recovery
 * token in its query string, and has nothing a search engine should hold.
 */

export const metadata: Metadata = {
  title: "Reset your password",
  robots: { index: false, follow: false },
  alternates: { canonical: "/reset-password" },
};

export default function ResetPasswordPage() {
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-[#030712] font-sans text-slate-100 antialiased">
      <SiteHeader />
      <main id="main" className="flex-1">
        <ResetPasswordForm />
      </main>
      <SiteFooter />
    </div>
  );
}
