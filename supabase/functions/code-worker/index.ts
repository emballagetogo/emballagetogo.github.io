import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// Admin-only: read or change the shared code that non-staff workers use to sign in.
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
function newCode() {
  const a = new Uint32Array(1); crypto.getRandomValues(a);
  return String(10000000 + (a[0] % 90000000)); // 8 digits
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return json({ error: "not_signed_in" }, 401);
  const { data: me } = await admin.from("profiles").select("role").eq("id", caller.user.id).maybeSingle();
  if (!me || me.role !== "admin") return json({ error: "admins_only" }, 403);

  let body: Record<string, string>;
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }

  // make a unique code and store only its hash
  const issue = async (userId: string) => {
    for (let i = 0; i < 6; i++) {
      const code = newCode(); const hash = await sha256(code);
      await admin.from("access_codes").delete().eq("user_id", userId);
      const { error } = await admin.from("access_codes").insert({ user_id: userId, code_hash: hash, created_by: caller.user.id });
      if (!error) return code;
    }
    throw new Error("code");
  };

  // one shared code for everyone who is not admin / editor / designer (read-only "viewer")
  if (body.action === "shared_get") {
    const { data } = await admin.from("shared_access").select("code,updated_at,user_id").eq("id", 1).maybeSingle();
    return json({ ok: true, code: data?.user_id ? data.code : null, updated_at: data?.updated_at ?? null });
  }

  if (body.action === "shared_new") {
    const { data: old } = await admin.from("shared_access").select("user_id").eq("id", 1).maybeSingle();
    // deleting the old shared account signs out every phone that used the old code
    if (old?.user_id) await admin.auth.admin.deleteUser(old.user_id);
    const email = "shared-" + crypto.randomUUID().slice(0, 12) + "@code.emballagetogo.app";
    const pw = crypto.randomUUID() + crypto.randomUUID();
    const { data: u, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: { by_code: true } });
    if (error || !u?.user) return json({ error: "create_failed" }, 500);
    const { error: pe } = await admin.from("profiles").upsert({
      id: u.user.id, email, full_name: "عامل", phone: "", role: "viewer", by_code: true, job: "",
      approved_by: caller.user.id, approved_at: new Date().toISOString(),
    });
    if (pe) { await admin.auth.admin.deleteUser(u.user.id); return json({ error: "profile_failed" }, 500); }
    const code = await issue(u.user.id);
    await admin.from("shared_access").upsert({ id: 1, user_id: u.user.id, code, updated_at: new Date().toISOString() });
    return json({ ok: true, code });
  }

  return json({ error: "bad_request" }, 400);
});
