import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// Public: exchange a worker's personal 8-digit code for a one-time sign-in token.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return keys.default ?? Object.values(keys)[0] ?? ""; }
  catch { return ""; }
}
async function sha256(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count } = await admin.from("code_attempts").select("id", { count: "exact", head: true }).eq("ip", ip).gte("at", since);
  if ((count ?? 0) >= 10) return json({ error: "too_many" }, 429);

  let body: { code?: string };
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const code = String(body.code ?? "").replace(/\D/g, "");
  const fail = async () => { await admin.from("code_attempts").insert({ ip }); return json({ error: "wrong_code" }, 401); };
  if (code.length !== 8) return fail();

  const { data: row } = await admin.from("access_codes").select("user_id").eq("code_hash", await sha256(code)).maybeSingle();
  if (!row) return fail();
  const { data: p } = await admin.from("profiles").select("email,role,by_code").eq("id", row.user_id).maybeSingle();
  if (!p || !p.by_code) return fail();
  if (!["viewer", "driver", "operator"].includes(p.role)) return json({ error: "disabled" }, 403);

  const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: p.email });
  if (error || !link?.properties?.hashed_token) return json({ error: "server" }, 500);
  // clean old attempts once in a while
  if (Math.random() < 0.05) await admin.from("code_attempts").delete().lt("at", since);
  return json({ ok: true, token_hash: link.properties.hashed_token });
});
