import { cookies } from "next/headers";
import { Problem } from "./input";
const cookieName = "venue_staff";
async function auth(path: string, body?: object, access?: string) {
  const url = process.env.SUPABASE_AUTH_URL,
    key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Problem("Staff sign-in is unavailable.", 503);
  return fetch(url.replace(/\/$/, "") + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    redirect: "error",
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(access ? { Authorization: "Bearer " + access } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
}
export async function actor() {
  const t = (await cookies()).get(cookieName)?.value;
  if (!t) return null;
  const res = await auth("/user", undefined, t);
  if (!res.ok) return null;
  const u = await res.json();
  return typeof u.id === "string" ? (u.id as string) : null;
}
export async function requestCode(email: string) {
  const r = await auth("/otp", { email, create_user: false });
  if (!r.ok && r.status >= 500)
    throw new Problem("Email service unavailable.", 503);
  return "If this is an invited account, check your email for a sign-in code.";
}
export async function signIn(email: string, code: string) {
  const r = await auth("/verify", { type: "email", email, token: code });
  if (!r.ok)
    throw new Problem("Code invalid or expired. Request a new code.", 401);
  const s = await r.json();
  (await cookies()).set(cookieName, s.access_token, {
    httpOnly: true,
    secure: process.env.APP_ORIGIN?.startsWith("https://"),
    sameSite: "strict",
    path: "/",
    maxAge: Math.min(3600, s.expires_in),
  });
  return "Signed in.";
}
export async function signOut() {
  const jar = await cookies();
  const t = jar.get(cookieName)?.value;
  jar.delete(cookieName);
  if (t) await auth("/logout?scope=local", {}, t);
  return "Signed out.";
}
