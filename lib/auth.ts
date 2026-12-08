import { cookies } from "next/headers";
import { Problem } from "./input";
const cookieName = "venue_staff";
// Neon managed Better Auth uses its signed session cookie, not Supabase bearer tokens.
const neonCookie = "venue_neon_staff";
const neonNames = ["__Secure-neon-auth.session_token", "neon-auth.session_token"];
async function neon(path: string, body?: object, session?: string) {
  const url = process.env.NEON_AUTH_BASE_URL;
  const origin = process.env.APP_ORIGIN;
  if (!url || !origin) throw new Problem("Staff sign-in is unavailable.", 503);
  return fetch(url.replace(/\/$/, "") + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    redirect: "error",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(session ? { Cookie: session } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
}
function validSessionCookie(value: string) {
  return neonNames.some(name => value.startsWith(name + "=")) &&
    /^[^;\r\n\s]+$/.test(value) && value.length < 3000;
}
async function neonActor() {
  const session = (await cookies()).get(neonCookie)?.value;
  if (!session || !validSessionCookie(session)) return null;
  const res = await neon("/get-session?disableCookieCache=true", undefined, session);
  if (!res.ok) return null;
  const data = await res.json();
  return data?.user?.emailVerified === true &&
    typeof data.user.id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.user.id)
      ? data.user.id as string : null;
}
async function neonCode(email: string, type: "sign-in" | "email-verification" = "sign-in") {
  let res: Response;
  try {
    res = await neon("/email-otp/send-verification-otp", { email: email.trim().toLowerCase(), type });
  } catch {
    console.warn("Neon OTP request could not reach authentication service");
    throw new Problem("Could not reach the email sign-in service. Please retry.", 503);
  }
  // Log status only: never log addresses, codes, or authentication payloads.
  console.info("Neon OTP request status", type, res.status);
  if (res.status === 429)
    throw new Problem("Too many code requests. Try again later.", 429);
  if (!res.ok)
    throw new Problem("The email sign-in service could not accept the request. Please retry or contact support.", 503);
  return "Code request accepted. If this is an invited account, check your inbox and spam folder.";
}
export async function customerRegister(name:string,email:string,password:string){
  const res=await neon("/sign-up/email",{name,email:email.trim().toLowerCase(),password});
  if(res.status===429)throw new Problem("Too many registration requests. Try again later.",429);
  if(res.status>=500)throw new Problem("Registration service unavailable.",503);
  // Do not expose whether an email already exists. No staff membership is created.
  return "If registration is available for your email, request a verification code below. You must verify your email before signing in.";
}
export async function requestVerification(email: string) {
  if (!process.env.NEON_AUTH_BASE_URL) throw new Problem("Use the regular sign-in code.", 400);
  await neonCode(email, "email-verification");
  return "Verification request accepted. If the account is invited, check your inbox and spam folder.";
}
export async function verifyEmail(email: string, otp: string) {
  if (!process.env.NEON_AUTH_BASE_URL) throw new Problem("Use the regular sign-in code.", 400);
  const res = await neon("/email-otp/verify-email", { email: email.trim().toLowerCase(), otp });
  if (!res.ok) throw new Problem("Verification code invalid or expired.", 401);
  // Verification alone does not grant a local staff session.
  return "Email verified. Request a fresh sign-in code above to enter the staff desk.";
}
async function acceptNeonSession(res: Response) {
  if (!res.ok) throw new Problem("Sign-in failed. Check your credentials and email verification.", 401);
  const session = res.headers.getSetCookie().map(value => value.split(";")[0])
    .find(validSessionCookie);
  if (!session) throw new Problem("Staff session could not be created.", 503);
  const verified = await neon("/get-session?disableCookieCache=true", undefined, session);
  const data = verified.ok ? await verified.json() : null;
  if (!data?.user?.emailVerified || !data?.user?.id)
    throw new Problem("Staff session could not be verified.", 401);
  (await cookies()).set(neonCookie, session, {
    httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 3600,
  });
  return "Signed in.";
}

async function neonSignIn(email: string, otp: string) {
  return acceptNeonSession(await neon("/sign-in/email-otp", { email: email.trim().toLowerCase(), otp }));
}
export async function passwordSignIn(email: string, password: string) {
  return acceptNeonSession(await neon("/sign-in/email", { email: email.trim().toLowerCase(), password, rememberMe: false }));
}
export async function requestPasswordCode(email: string) {
  const res = await neon("/email-otp/send-verification-otp", { email: email.trim().toLowerCase(), type: "forget-password" });
  if (res.status === 429) throw new Problem("Too many requests. Try again later.", 429);
  if (!res.ok) throw new Problem("Password reset service unavailable. Try again later.", 503);
  return "If the account is eligible, a password reset code will be sent to its email.";
}
export async function resetPassword(email: string, otp: string, password: string) {
  const res = await neon("/email-otp/reset-password", { email: email.trim().toLowerCase(), otp, password });
  if (!res.ok) throw new Problem("Password reset failed. Check the code or request a new one.", 400);
  (await cookies()).delete(neonCookie);
  return "Password saved. Sign in with the new password after verifying your email.";
}
export async function changePassword(currentPassword: string, newPassword: string) {
  const session = (await cookies()).get(neonCookie)?.value;
  if (!session || !validSessionCookie(session) || !(await neonActor())) throw new Problem("Sign in first.", 401);
  const res = await neon("/change-password", { currentPassword, newPassword, revokeOtherSessions: true }, session);
  if (!res.ok) throw new Problem("Password change failed. Check the current password.", 400);
  const rotated = res.headers.getSetCookie().map(v => v.split(";")[0]).find(validSessionCookie);
  const jar = await cookies();
  if (rotated) jar.set(neonCookie, rotated, {httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:3600});
  else {
    jar.delete(neonCookie);
    await neon("/sign-out", {}, session).catch(() => null);
  }
  return "Password changed. Other sessions have been revoked.";
}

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
  if (process.env.NEON_AUTH_BASE_URL) return neonActor();
  const t = (await cookies()).get(cookieName)?.value;
  if (!t) return null;
  const res = await auth("/user", undefined, t);
  if (!res.ok) return null;
  const u = await res.json();
  return typeof u.id === "string" ? (u.id as string) : null;
}
export async function requestCode(email: string) {
  if (process.env.NEON_AUTH_BASE_URL) return neonCode(email);
  const r = await auth("/otp", { email, create_user: false });
  if (!r.ok && r.status >= 500)
    throw new Problem("Email service unavailable.", 503);
  return "If this is an invited account, check your email for a sign-in code.";
}
export async function signIn(email: string, code: string) {
  if (process.env.NEON_AUTH_BASE_URL) return neonSignIn(email, code);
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
  if (process.env.NEON_AUTH_BASE_URL) {
    const session = jar.get(neonCookie)?.value;
    jar.delete(neonCookie);
    if (session && validSessionCookie(session)) await neon("/sign-out", {}, session);
    return "Signed out.";
  }
  const t = jar.get(cookieName)?.value;
  jar.delete(cookieName);
  if (t) await auth("/logout?scope=local", {}, t);
  return "Signed out.";
}
