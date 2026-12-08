"use client";
import { useEffect, useState, useCallback } from "react";
import { Form, submit } from "../forms";
import { Field } from "../fields";
import { kes, stamp } from "../../lib/format";
import type { Offer } from "../../lib/read";
export default function GuestQuote() {
  const [key, setKey] = useState(""),
    [q, setQ] = useState<Offer | null>(null),
    [error, setError] = useState("");
  const load = useCallback(async () => {
    const t = window.location.hash.slice(1);

    if (!/^[A-Za-z0-9_-]{43}$/.test(t)) {
      setError("Open the complete private link supplied by the venue.");
      setQ(null);
      return;
    }
    try {
      const r = await submit({ action: "view", token: t });
      if (window.location.hash.slice(1) !== t) return;
      setKey(t);
      setQ(r.quote);
      setError("");
    } catch (e) {
      if (window.location.hash.slice(1) !== t) return;
      setQ(null);
      setError(e instanceof Error ? e.message : "Quote unavailable.");
    }
  }, []);
  useEffect(() => {
    const initial = setTimeout(load, 0);
    window.addEventListener("hashchange", load);
    window.addEventListener("focus", load);
    const timer = setInterval(load, 60000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      window.removeEventListener("hashchange", load);
      window.removeEventListener("focus", load);
    };
  }, [load]);
  if (!q)
    return (
      <>
        <h1>Your quote</h1>
        <p role="status">{error || "Opening your private quote…"}</p>
      </>
    );
  return (
    <>
      <h1>{q.venue}</h1>
      <div className="status">{q.state}</div>
      <p>
        Quote v{q.version} · {q.event} · {q.space}
      </p>
      <p>
        {stamp(q.start)} – {stamp(q.end)}
      </p>
      {q.state.startsWith("quote") && (
        <p>
          {q.state === "quote held" ? "Date held until " : "Quote expires "}
          {stamp(q.expiry)}.
        </p>
      )}
      {q.state === "expired" && (
        <p>
          The quote has expired. Contact the venue to agree a new date hold.
        </p>
      )}
      <section className="paper">
        <h2>{q.package.name}</h2>
        <p>{q.package.description}</p>
        <dl>
          <dt>Package</dt>
          <dd>{kes(q.package.price)}</dd>
          {q.extras.map((e, i) => (
            <div className="dlrow" key={i}>
              <dt>{e.name}</dt>
              <dd>{kes(e.price)}</dd>
            </div>
          ))}
          <dt>Quote total</dt>
          <dd>{kes(q.total)}</dd>
          <dt>Required deposit</dt>
          <dd>{kes(q.deposit)}</dd>
          <dt>Verified payments less refunds</dt>
          <dd>{kes(q.net)}</dd>
          <dt>Payment status</dt>
          <dd>
            {q.net >= q.total
              ? "Paid in full"
              : q.net >= q.deposit
                ? "Deposit verified"
                : q.net > 0
                  ? "Partially paid"
                  : "Awaiting verified payment"}
          </dd>
          <dt>Balance due</dt>
          <dd>{kes(q.total - q.net)}</dd>
        </dl>
        <h3>Cancellation terms</h3>
        <p>{q.terms}</p>
      </section>
      {!!q.receipts?.length && <section className="paper"><h2>Verified payment history</h2>{q.receipts.map(p=><p key={p.reference}>{p.reference} · {kes(p.amount)} · {p.verified_at?stamp(p.verified_at):"Verified"}</p>)}</section>}
      <p><a href="/customer">View all my bookings with a verified account</a></p>
      {q.instructions && (
        <section className="paper">
          <h2>Venue payment instructions</h2>
          <p>{q.instructions}</p>
        </section>
      )}
      {q.payheroEnabled && q.net < q.total && (q.state === "quote held" || q.state === "confirmed") && (
        <section className="paper">
          <h2>Pay with M-Pesa</h2>
          <p>Pay the outstanding deposit or balance using PayHero. A successful prompt is not a confirmed booking.</p>
          {q.payhero && ["starting","queued","unknown"].includes(q.payhero.state) ? (
            <Form action="payheroCheck" label="Check payment status" values={{token:key,attempt:q.payhero.id}} onDone={load} refresh={false}>
              <p>Payment pending or uncertain. Do not pay twice.</p>
            </Form>
          ) : !q.reported && (
            <Form action="payheroStart" label="Send M-Pesa prompt" values={{token:key}} onDone={load} refresh={false} reset>
              <Field name="phone" label="M-Pesa phone number" type="tel" autoComplete="tel" maxLength={30}/>
            </Form>
          )}
        </section>
      )}
      {q.reported && (
        <p className="status">Payment reported · awaiting staff verification</p>
      )}
      {q.state !== "completed" && q.net < q.total && (
        <section className="paper">
          <h2>Report a payment</h2>
          <p>
            {q.state === "expired"
              ? "Already paid? Staff will review the late payment. Your date is open."
              : "Staff will check the reference and amount against the venue’s records."}
          </p>
          <Form
            action="report"
            label="Report payment"
            values={{ token: key }}
            onDone={load}
            refresh={false}
            reset
          >
            <Field name="reference" label="M-Pesa reference" maxLength={10} />
            <Field
              name="amount"
              label="Amount paid (KES)"
              type="number"
              min="0.01"
              step=".01"
            />
          </Form>
        </section>
      )}
      {q.state==="completed"&&<section className="paper printHide"><h2>Review your event</h2><Form action="guestReview" values={{token:key}} label="Submit review" refresh={false} reset><Field name="rating" label="Rating (1–5)" type="number" min={1} max={5}/><Field name="comment" label="Review (no personal details)" maxLength={500}/></Form></section>}
      <button className="quiet printHide" onClick={()=>window.print()}>Print quote / save PDF</button>
      <button className="quiet printHide" onClick={load}>
        Refresh quote status
      </button>
    </>
  );
}
