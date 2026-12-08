import { z, ZodError } from "zod";
import { NextResponse } from "next/server";
import { actor, requestCode, signIn, signOut, requestVerification, verifyEmail, customerRegister, passwordSignIn, requestPasswordCode, resetPassword, changePassword } from "../../../lib/auth";
import { pool, tx, digest, limit } from "../../../lib/db";
import { paymentEnabled, latestPayment, startPayment, checkPayment } from "../../../lib/payhero";
import { bookingAnswer } from "../../../lib/assistant";
import { staffAction } from "../../../lib/workflow";
import { enquiry, token, slug, ref, money, Problem } from "../../../lib/input";
export const dynamic = "force-dynamic";
const reply = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
async function read(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw new Problem("Form data missing.");
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > 16384) {
      await reader.cancel();
      throw new Problem("Form is too large.", 413);
    }
    parts.push(chunk.value);
  }
  try {
    return z
      .record(z.string(), z.unknown())
      .parse(JSON.parse(Buffer.concat(parts).toString()));
  } catch {
    throw new Problem("Invalid form data.");
  }
}
export async function POST(req: Request) {
  try {
    if (
      !process.env.APP_ORIGIN ||
      req.headers.get("origin") !== process.env.APP_ORIGIN ||
      !req.headers.get("content-type")?.startsWith("application/json")
    )
      throw new Problem("Request origin rejected.", 403);
    const d = await read(req);
    const a = z.string().max(32).parse(d.action);
    const password = z.string().min(14).max(128);
    const trusted = process.env.TRUSTED_IP_HEADER;
    const ip = trusted ? req.headers.get(trusted) || "shared" : "shared";
    if (["enquire", "view", "report", "requestCode", "signIn", "requestVerification", "verifyEmail"].includes(a))
      await limit(
        "public/" + a + "/" + ip,
        a === "view" ? 180 : a === "enquire" ? 15 : 30,
        600,
      );
    if(a==="customerRegister"){
      if(!process.env.NEON_AUTH_BASE_URL)throw new Problem("Registration unavailable.",503);
      const email=z.email().max(240).parse(d.email).toLowerCase(),name=z.string().trim().min(1).max(100).parse(d.name),pass=password.parse(d.password);
      if(pass!==d.confirmPassword)throw new Problem("Passwords do not match.");
      await limit("registration/global",20,3600);await limit("registration/email/"+email,3,3600);
      return reply({message:await customerRegister(name,email,pass)});
    }
    if (["passwordSignIn", "requestPasswordCode", "resetPassword"].includes(a)) {
      if (!process.env.NEON_AUTH_BASE_URL) throw new Problem("Password sign-in is unavailable.", 503);
      const email = z.email().max(240).parse(d.email).toLowerCase();
      await limit("password/global/" + a, 30, 600);
      await limit("password/account/" + a + "/" + email, a === "requestPasswordCode" ? 4 : 5, 600);
      if (a === "passwordSignIn")
        return reply({ message: await passwordSignIn(email, z.string().min(1).max(128).parse(d.password)) });
      if (a === "requestPasswordCode")
        return reply({ message: await requestPasswordCode(email) });
      const next = password.parse(d.password);
      if (next !== d.confirmPassword) throw new Problem("Passwords do not match.");
      return reply({ message: await resetPassword(email, z.string().regex(/^\d{6,10}$/).parse(d.code), next) });
    }
    if(a==="bookingAssistant"){
      const venue=slug.parse(d.slug);const topic=z.enum(["capacity","packages","booking","payment","location"]).parse(d.topic);
      await limit("assistant/"+ip,30,600);await limit("assistant/global",100,3600);
      return reply(await bookingAnswer(venue,topic));
    }
    if(a==="guestReview"){
      const hash=digest(token.parse(d.token));await limit("review/"+hash,5,3600);await limit("review/global",30,3600);
      const ok=(await pool().query("select venue.guest_review($1,$2,$3) ok",[hash,z.coerce.number().int().min(1).max(5).parse(d.rating),z.string().trim().min(1).max(500).parse(d.comment)])).rows[0].ok;
      if(!ok)throw new Problem("Review unavailable or already submitted.",409);return reply({message:"Review submitted for moderation."});
    }
    if (a === "enquire") {
      const s = slug.parse(d.slug);
      const x = enquiry.parse(d);
      await limit("enquiry/" + s + "/" + x.contact.toLowerCase(), 5, 3600);
      await pool().query(
        process.env.NEON_AUTH_BASE_URL?"select venue.web_campaign_enquiry($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)":"select venue.web_enquiry($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          s,
          x.space,
          x.guest,
          x.contact,
          x.event,
          x.guests,
          x.start,
          x.end,
          x.notes,
          ...(process.env.NEON_AUTH_BASE_URL?[z.string().regex(/^[a-z0-9_-]{3,40}$/).safeParse(d.campaign).data||""]:[]),
        ],
      );
      return reply({
        message:
          "Enquiry received. The venue team will contact you with a quote. Your date is still open.",
      });
    }
    if (a === "payheroStart" || a === "payheroCheck") {
      const hash = digest(token.parse(d.token));
      return reply({message: a === "payheroStart"
        ? await startPayment(hash,z.string().max(30).parse(d.phone))
        : await checkPayment(hash,z.uuid().parse(d.attempt))});
    }
    if (a === "view" || a === "report") {
      const hash = digest(token.parse(d.token));
      if (a === "view") {
        const q = (await pool().query("select venue.guest_view($1) q", [hash]))
          .rows[0].q;
        if (!q)
          throw new Problem(
            "This link is unavailable. Ask the venue for the current quote.",
            404,
          );
        const enabled = await paymentEnabled(hash);
        return reply({ quote: {...q,payhero:enabled ? await latestPayment(hash) : null,payheroEnabled:enabled && q.state!=="expired" && q.state!=="completed",receipts:process.env.NEON_AUTH_BASE_URL?(await pool().query("select venue.guest_receipts($1) data",[hash])).rows[0].data:[]} });
      }
      await limit("report/" + hash, 12, 3600);
      const result = (
        await pool().query("select venue.report_payment($1,$2,$3) s", [
          hash,
          ref.parse(d.reference),
          money.parse(d.amount),
        ])
      ).rows[0].s;
      if (result === "duplicate")
        throw new Problem(
          "Reference already reported. Contact the venue for review.",
          409,
        );
      if (result !== "reported")
        throw new Problem("This quote cannot accept a payment report.", 410);
      return reply({ message: "Payment reported for staff verification." });
    }
    if (a === "requestVerification" || a === "verifyEmail") {
      const email = z.email().max(240).parse(d.email).toLowerCase();
      await limit("auth/" + a + "/" + email, a === "requestVerification" ? 4 : 8, 600);
      return reply({ message: a === "requestVerification" ? await requestVerification(email) : await verifyEmail(email, z.string().regex(/^\d{6,10}$/).parse(d.code)) });
    }
    if (a === "requestCode" || a === "signIn") {
      const email = z.email().max(240).parse(d.email);
      await limit(
        "auth/" + a + "/" + email.toLowerCase(),
        a === "requestCode" ? 4 : 8,
        600,
      );
      return reply({
        message:
          a === "requestCode"
            ? await requestCode(email)
            : await signIn(
                email,
                z
                  .string()
                  .regex(/^\d{6,10}$/)
                  .parse(d.code),
              ),
      });
    }
    if (a === "signOut") return reply({ message: await signOut() });
    const u = await actor();
    if (!u) throw new Problem("Sign in to access staff tools.", 401);
    if (a === "changePassword") {
      await limit("password/change/" + u, 5, 600);
      const next = password.parse(d.newPassword);
      const old = z.string().min(1).max(128).parse(d.currentPassword);
      if (next !== d.confirmPassword || next === old) throw new Problem("Choose a different password and confirm it correctly.");
      return reply({ message: await changePassword(old, next) });
    }
    return reply({ message: await tx(u, (c) => staffAction(c, u, a, d)) });
  } catch (e) {
    if (e instanceof Problem) return reply({ error: e.message }, e.status);
    if (e instanceof ZodError) {
      const i = e.issues[0];
      return reply(
        { error: (i.path.length ? i.path.join(".") + " — " : "") + i.message },
        422,
      );
    }
    const code = (e as { code?: string }).code;
    if (code === "23P01")
      return reply(
        { error: "That space and time are already held, blocked or booked." },
        409,
      );
    if (code === "23505")
      return reply({ error: "This record already exists." }, 409);
    if (
      ["23503", "P0002", "23514", "22000", "22007", "P0001"].includes(
        code || "",
      )
    )
      return reply(
        {
          error: "Check the selected venue, staff account, date and capacity.",
        },
        422,
      );
    return reply(
      {
        error:
          "The service could not complete this request. Refresh before retrying.",
      },
      503,
    );
  }
}
