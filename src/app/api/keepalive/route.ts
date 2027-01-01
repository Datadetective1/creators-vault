import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { isSupabaseConfigured, publicEnv } from "@/lib/env";

/**
 * Keep-alive, called every 6 hours by the Vercel cron in vercel.json.
 *
 * Supabase pauses a free project after 7 days without activity, which takes
 * sign-up, sign-in and password reset down. One tiny read with the public
 * anon key counts as activity. Row Level Security still applies, so the query
 * returns no user data; only the request matters.
 *
 * When CRON_SECRET is set in Vercel, Vercel sends it as a Bearer token and
 * anything else is refused.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, reason: "not_configured" }, { status: 503 });
  }

  const supabase = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await supabase.from("assets").select("id", { head: true, count: "exact" }).limit(1);

  if (error) {
    console.error("[keepalive] query failed", error.message);
    return NextResponse.json({ ok: false }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
