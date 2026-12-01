import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/**
 * Server-side Supabase clients.
 *
 * Two distinct things live here and they must not be confused:
 *
 *  - createUserScopedClient() reads the caller's session from the request
 *    cookies and is subject to row-level security. Use it to find out WHO is
 *    asking.
 *  - createAdminClient() uses the service-role key, bypasses RLS entirely and
 *    must never be reachable from the browser. Use it to change entitlements.
 *
 * The admin client throws on a missing key rather than falling back to the
 * anon key. The previous code did `SERVICE_ROLE || ANON || ""`, which meant a
 * misconfigured environment silently ran privileged writes with the wrong
 * credentials — or an empty string — instead of failing loudly.
 */

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;

export async function createUserScopedClient() {
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!SUPABASE_URL || !anonKey) {
    throw new Error(
      "Supabase URL or anon key is not configured on the server.",
    );
  }

  const cookieStore = await cookies();

  return createServerClient(SUPABASE_URL, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      // Route handlers here only read the session; they never refresh it, so
      // there is nothing to write back.
      setAll: () => {},
    },
  });
}

export function createAdminClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !serviceKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is not configured. Refusing to fall back to " +
        "the anon key for a privileged operation.",
    );
  }

  return createSupabaseClient(SUPABASE_URL, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * The authenticated user, verified against the auth server rather than
 * trusted from the cookie. getSession() would decode whatever the browser
 * sent; getUser() validates it.
 */
export async function getVerifiedUser() {
  const supabase = await createUserScopedClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}
