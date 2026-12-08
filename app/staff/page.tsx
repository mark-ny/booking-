import { Month } from "./calendar";
import Link from "next/link";
import { actor } from "../../lib/auth";
import { workspace } from "../../lib/read";
import { stamp, kes } from "../../lib/format";
import { id } from "../../lib/input";
import { Area, Field, Dates, SpaceField, EnquiryFields } from "../fields";
import { Form, Share } from "../forms";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Venue staff desk",
  robots: { index: false, follow: false },
};
function Panel({
  name,
  children,
  open = false,
}: {
  name: string;
  children: React.ReactNode;
  open?: boolean;
}) {
  return (
    <details open={open}>
      <summary>{name}</summary>
      <div className="panelBody">{children}</div>
    </details>
  );
}
function SignIn() {
  return (
    <main className="narrow" id="main">
      <p className="kicker">
        <i />
        Mak’sWebsites
      </p>
      <h1>Staff sign-in</h1>
      <p>Use your invited email address.</p>
      {process.env.NEON_AUTH_BASE_URL && <>
        <Form action="passwordSignIn" label="Sign in with password" reset>
          <Field name="email" label="Email address" type="email" autoComplete="username" />
          <Field name="password" label="Password" type="password" autoComplete="current-password" maxLength={128} />
        </Form>
        <details>
          <summary>Set or reset your password</summary>
          <p>Use an email reset code to choose a password of at least 14 characters. Email verification is still required.</p>
          <Form action="requestPasswordCode" label="Email password reset code" refresh={false}>
            <Field name="email" label="Invited email" type="email" />
          </Form>
          <Form action="resetPassword" label="Save new password" reset refresh={false}>
            <Field name="email" label="Email address" type="email" />
            <Field name="code" label="Reset code" autoComplete="one-time-code" maxLength={10} />
            <Field name="password" label="New password" type="password" autoComplete="new-password" maxLength={128} />
            <Field name="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" maxLength={128} />
          </Form>
        </details>
        <hr /><h2>Email code sign-in</h2>
      </>}
      <Form action="requestCode" label="Email a sign-in code" refresh={false}>
        <Field name="email" label="Invited email" type="email" />
      </Form>
      <hr />
      <Form action="signIn" label="Sign in">
        <Field name="email" label="Email address" type="email" />
        <Field
          name="code"
          label="Email code"
          autoComplete="one-time-code"
          maxLength={10}
        />
      </Form>
      {process.env.NEON_AUTH_BASE_URL && <details>
        <summary>First login or email not verified?</summary>
        <p>Use this separate verification flow if you were invited but have not verified your email. After verification, request a new sign-in code above.</p>
        <Form action="requestVerification" label="Send email verification code" refresh={false}>
          <Field name="email" label="Invited email" type="email" />
        </Form>
        <Form action="verifyEmail" label="Verify email" refresh={false}>
          <Field name="email" label="Email address" type="email" />
          <Field name="code" label="Verification code" autoComplete="one-time-code" maxLength={10} />
        </Form>
      </details>}
    </main>
  );
}
function Admin() {
  return (
    <Panel name="Platform setup">
      <Form action="provision" label="Create venue">
        <Field name="slug" label="Venue URL slug" />
        <Field name="name" label="Venue name" />
        <Field name="owner" label="Approved owner’s authentication user ID" />
      </Form>
    </Panel>
  );
}
export default async function Staff({
  searchParams,
}: {
  searchParams: Promise<{ venue?: string; booking?: string; month?: string }>;
}) {
  const u = await actor();
  if (!u) return <SignIn />;
  const p = await searchParams;
  const w = await workspace(
    u,
    id.safeParse(p.venue).success ? p.venue : undefined,
    id.safeParse(p.booking).success ? p.booking : undefined,
  ).catch(() => null);
  if (!w)
    return (
      <main className="narrow" id="main">
        <h1>Venue unavailable</h1>
        <a href="/staff">Return to staff desk</a>
      </main>
    );
  const v = w.config;
  const scope = { venue: v?.id as string };
  const b = w.selected;
  const ids = { ...scope, booking: b?.id as string };
  const spaces = (w.spaces || []).map((s) => ({
    id: s.id as string,
    name: s.name as string,
  }));
  const path = (bid?: string) =>
    "/staff?venue=" + v.id + (bid ? "&booking=" + bid + "#booking" : "");
  return (
    <>
      <header className="mast">
        <a href="/staff" className="brand">
          Mak’sWebsites <small>Staff desk</small>
        </a>
        {(w.admin || v?.role === "owner") && <Link className="button" href="/admin">Administration</Link>}
        <Form action="signOut" label="Sign out" />
      </header>
      <main className="desk" id="main">
        {w.admin && <Admin />}
        {!v ? (
          <>
            <h1>Staff access</h1>
            <p>An owner must add your approved account to a venue.</p>
          </>
        ) : (
          <>
            <p className="kicker">
              <i />
              Venue operations · Nairobi time
            </p>
            <h1>{v.name}</h1>
            <nav className="deskNav">
              {w.venues.length > 1 &&
                w.venues.map((x) => (
                  <a key={x.id} href={"/staff?venue=" + x.id}>
                    {x.name}
                  </a>
                ))}
              <a href="#calendar">Calendar</a>
              <a href="#requests">Enquiries &amp; bookings</a>
              {process.env.NEON_AUTH_BASE_URL && <Link href={"/staff/crm?venue="+v.id}>CRM</Link>}
              {process.env.NEON_AUTH_BASE_URL && v.role==="owner" && <Link href={"/admin/pricing?venue="+v.id}>Pricing</Link>}
              <a href="#operations">Staff tools</a>{process.env.NEON_AUTH_BASE_URL && <Link href={"/staff/events?venue="+v.id}>Event preparation</Link>}{process.env.NEON_AUTH_BASE_URL && v.role==="owner" && <Link href={"/admin/manage?venue="+v.id}>Team &amp; marketing</Link>}
              {process.env.NEON_AUTH_BASE_URL && <a href="#notifications">Notifications</a>}
              {v.role==="owner" && process.env.NEON_AUTH_BASE_URL && <Link href={"/admin/finance?venue="+v.id}>Finance</Link>}
              <a href={"/v/" + v.slug}>Venue website ↗</a>
            </nav>
            <section id="calendar">
              <h2>Shared calendar</h2>
              <Month
                venue={v.id}
                month={p.month}
                entries={(w.calendar || []).map((s) => ({
                  id: s.id,
                  label: s.label,
                  start_at: new Date(s.start_at).toISOString(),
                  end_at: new Date(s.end_at).toISOString(),
                  space: s.space,
                  expiry: s.expiry ? new Date(s.expiry).toISOString() : null,
                  kind: s.kind,
                  booking_id: s.booking_id,
                }))}
              />
              <h3>Upcoming reservations and blocks</h3>
              {!w.calendar?.length && (
                <p className="empty">The calendar is open.</p>
              )}
              {w.calendar?.map((s) => (
                <article className="row" id={"slot-" + s.id} key={s.id}>
                  <div>
                    <strong>{s.label}</strong> · {s.space}
                    <p>
                      {stamp(s.start_at)} – {stamp(s.end_at)}
                    </p>
                    {s.expiry && <small>Hold ends {stamp(s.expiry)}</small>}
                  </div>
                  <span className="status">{s.kind}</span>
                  {s.booking_id ? (
                    <a href={path(s.booking_id)}>View</a>
                  ) : (
                    <Form
                      action="unblock"
                      values={{ ...scope, slot: s.id }}
                      label="Release block"
                    />
                  )}
                </article>
              ))}
            </section>
            {process.env.NEON_AUTH_BASE_URL && <section id="notifications"><h2>Notification centre</h2><p>Booking events are automatically queued. Send customer updates manually and mark them as sent. Automated external delivery is not configured.</p>
            {!w.notifications?.length && <p className="empty">No pending notifications.</p>}
            {w.notifications?.map(n=><article className="paper" key={n.id}><strong>{n.kind} · {n.guest}</strong><p>{n.event} · {stamp(n.start_at)}</p><a href={path(n.booking_id)}>Open booking and contact customer</a><Form action="notificationComplete" values={{...scope,notice:n.id,status:"sent"}} label="Mark sent"/><Form action="notificationComplete" values={{...scope,notice:n.id,status:"dismissed"}} label="Dismiss"/></article>)}</section>}
            <section id="requests">
              <h2>Enquiries &amp; bookings</h2>
              {!w.bookings?.length && (
                <p className="empty">New requests will appear here.</p>
              )}
              {w.bookings?.map((x) => (
                <article className="row" key={x.id}>
                  <div>
                    <a href={path(x.id)}>
                      <strong>
                        {x.guest} · {x.event}
                      </strong>
                    </a>
                    <p>
                      {stamp(x.start_at)} · {x.source}
                    </p>
                  </div>
                  <div>
                    <span className="status">{x.stage}</span>
                    <small>
                      {x.last_action?.startsWith("Duplicate payment")
                        ? "Duplicate report · review history · "
                        : ""}
                      {x.pending ? "Payment reported · " : ""}
                      {x.version
                        ? "Balance " + kes(x.total - Number(x.net))
                        : "Awaiting quote"}
                    </small>
                  </div>
                </article>
              ))}
            </section>
            {b && w.detail && (
              <section id="booking" className="paper">
                <p className="kicker">
                  <i />
                  Booking file
                </p>
                <h2>
                  {b.guest} · {b.event}
                </h2>
                <p>
                  {b.contact} · {b.guests} guests · {b.space}
                </p>
                <p>
                  {stamp(b.start_at)} – {stamp(b.end_at)}
                </p>
                <p>{b.notes}</p>
                <Link href={"/staff/document?venue="+v.id+"&booking="+b.id}>Print booking documents</Link>
                <span className="status">{b.stage}</span>{" "}
                <span>Net receipts {kes(Number(b.net))}</span>
                {["enquiry received", "quoted"].includes(b.state) && (
                  <Panel
                    name={b.version ? "Revise quote and hold" : "Issue a quote"}
                    open={!b.version}
                  >
                    <Form
                      action="issue"
                      values={{
                        ...ids,
                        expectedVersion: String(b.version || 0),
                      }}
                      label="Issue quote"
                    >
                      <label>
                        Package
                        <select name="package">
                          {w.packages?.map((x) => (
                            <option value={x.id} key={x.id}>
                              {x.name} · {kes(x.price)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {process.env.NEON_AUTH_BASE_URL && <Field name="promo" label="Optional promotional code" required={false} maxLength={24}/>}
                      <details>
                        <summary>Change to another agreed time</summary>
                        <div className="pair">
                          <Field
                            name="newStart"
                            type="datetime-local"
                            label="New start · Nairobi"
                            required={false}
                          />
                          <Field
                            name="newEnd"
                            type="datetime-local"
                            label="New end · Nairobi"
                            required={false}
                          />
                        </div>
                        <label className="check">
                          <input type="checkbox" name="agreed" value="yes" />
                          The guest agreed to this new interval. Hold it when
                          issuing the quote.
                        </label>
                      </details>
                      <Area
                        name="extras"
                        label="Optional extras · one per line, name | KES amount"
                      />
                      <Field
                        name="deposit"
                        label="Required deposit (KES)"
                        type="number"
                        min=".01"
                        step=".01"
                      />
                      <Area name="terms" label="Cancellation terms" required />
                      <Field
                        name="expiry"
                        label="Quote expiry · Nairobi"
                        type="datetime-local"
                      />
                      <label>
                        Date hold
                        <select name="hold">
                          <option value="yes">Hold until quote expiry</option>
                          <option value="no">Send quote without a hold</option>
                        </select>
                      </label>
                    </Form>
                  </Panel>
                )}
                {w.detail.quotes.map((q) => (
                  <Panel
                    name={"Quote v" + q.version + " · " + q.status}
                    key={q.version}
                    open={q.status === "current"}
                  >
                    <p>
                      {q.snapshot.package.name} · {stamp(q.snapshot.start)} –{" "}
                      {stamp(q.snapshot.end)} · Total {kes(q.total)} · Deposit{" "}
                      {kes(q.deposit)} · Expires {stamp(q.expiry)}
                    </p>
                    {q.snapshot.extras.map(
                      (x: { name: string; price: number }, i: number) => (
                        <p key={i}>
                          {x.name} · {kes(x.price)}
                        </p>
                      ),
                    )}
                    {q.snapshot.pricing?.applied?.length>0 && <p>Pricing: {q.snapshot.pricing.applied.map((r:{label:string;percent:number})=>r.label+" ("+r.percent+"%)").join(" · ")}</p>}
                    <p>{q.snapshot.terms}</p>
                    <p>Instructions at issue · {q.snapshot.instructions}</p>
                    {q.link && (
                      <>
                        <Share key={q.link} link={q.link} />
                        <Form
                          action="rotate"
                          values={ids}
                          label="Replace private link"
                        />
                      </>
                    )}
                  </Panel>
                ))}
                <Panel
                  name="Payment verification"
                  open={w.detail.payments.length > 0}
                >
                  {w.detail.payheroAttempts.length > 0 && <section className="paper">
                    <h3>PayHero payment attempts</h3>
                    {w.detail.payheroAttempts.map(p => <article className="row" key={p.id}>
                      <div><strong>{kes(p.amount)} · {p.state}</strong><p>{stamp(p.created_at)} · {p.provider_ref || "Provider reference unavailable"}</p><small>{p.receipt || p.id}</small></div>
                    </article>)}
                    <p>Review unresolved transactions in the PayHero ledger before accepting another payment. Provider success does not replace amount verification.</p>
                  </section>}
                  {!w.detail.payments.length && <p>No payment reports.</p>}
                  {w.detail.quotes[0]?.link &&
                    ["confirmed", "quoted"].includes(b.state) && (
                      <Form
                        action="report"
                        label="Record a reported payment"
                        values={{
                          token: w.detail.quotes[0].link.split("#")[1],
                        }}
                      >
                        <Field
                          name="reference"
                          label="Reported M-Pesa reference"
                        />
                        <Field
                          name="amount"
                          label="Reported amount (KES)"
                          type="number"
                          min=".01"
                          step=".01"
                        />
                      </Form>
                    )}
                  {w.detail.payments.map((p) => (
                    <article className="paper" key={p.id}>
                      <h3>
                        {p.ref} · {kes(p.reported)}
                      </h3>
                      <p>
                        {p.status} {p.verified ? "· " + kes(p.verified) : ""}{" "}
                        {p.flag ? "· Review: " + p.flag : ""}
                      </p>
                      {p.status === "reported" && (
                        <>
                          <Form
                            action="verify"
                            label="Verify against venue records"
                            values={{ ...ids, payment: p.id }}
                          >
                            <Field
                              name="reference"
                              label="Reference from venue ledger"
                            />
                            <Field
                              name="amount"
                              label="Actual received (KES)"
                              type="number"
                              min=".01"
                              step=".01"
                            />
                            <label className="check">
                              <input
                                type="checkbox"
                                name="acceptMismatch"
                                value="yes"
                              />
                              I checked an amount difference and approve the
                              actual amount.
                            </label>
                          </Form>
                          <Form
                            action="reject"
                            label="Reject report"
                            values={{ ...ids, payment: p.id }}
                          >
                            <Field name="reason" label="Rejection reason" />
                          </Form>
                        </>
                      )}
                    </article>
                  ))}
                </Panel>
                {b.state === "quoted" && (
                  <Panel name="Confirm booking" open>
                    <Form
                      action="confirm"
                      values={ids}
                      label="Confirm verified booking"
                    >
                      <label className="check">
                        <input type="checkbox" name="rebook" value="yes" />
                        If the hold ended or no hold exists, the guest agreed to
                        rebook. Recheck the calendar.
                      </label>
                    </Form>
                  </Panel>
                )}
                <Panel name="Booking actions">
                  {!["completed", "cancelled"].includes(b.state) && (
                    <Form action="cancel" values={ids} label="Cancel booking">
                      <Field name="reason" label="Cancellation reason" />
                    </Form>
                  )}
                  {b.state === "confirmed" && (
                    <Form
                      action="complete"
                      values={ids}
                      label="Mark event completed"
                    />
                  )}
                  {Number(b.net) > 0 && (
                    <Form
                      action="refund"
                      values={ids}
                      label="Log external refund"
                    >
                      <Field
                        name="amount"
                        label="Amount already refunded (KES)"
                        type="number"
                        min=".01"
                        step=".01"
                      />
                      <Field name="reason" label="Refund reason" />
                    </Form>
                  )}
                </Panel>
                <Panel name="Booking history">
                  {w.detail.history.map((h, i) => (
                    <p key={i}>
                      <strong>{h.action}</strong> {h.detail}
                      <br />
                      <small>
                        {stamp(h.created_at)} · {h.actor || "Guest"}
                      </small>
                    </p>
                  ))}
                </Panel>
              </section>
            )}
            <section id="operations">
              <h2>Staff tools</h2>
              <Panel name="Add offline enquiry">
                <Form
                  action="offline"
                  values={scope}
                  label="Create enquiry"
                  reset
                >
                  <label>
                    Source
                    <select name="source">
                      {["phone", "walk-in", "WhatsApp"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <EnquiryFields spaces={spaces} />
                </Form>
              </Panel>
              <Panel name="Block calendar time">
                <Form action="block" values={scope} label="Block space" reset>
                  <Field name="label" label="Block reason" />
                  <SpaceField spaces={spaces} />
                  <Dates />
                </Form>
              </Panel>
              {v.role === "owner" && (
                <Panel name="Owner setup">
                  <h3>Event spaces</h3>
                  <p>
                    {w.spaces
                      ?.map((s) => s.name + " (" + s.capacity + ")")
                      .join(", ")}
                  </p>
                  <Form action="space" values={scope} label="Add space" reset>
                    <Field name="name" label="Space name" />
                    <Field
                      name="capacity"
                      label="Capacity"
                      type="number"
                      min={1}
                    />
                  </Form>
                  {w.spaces?.map((s) => (
                    <Panel key={s.id} name={"Edit " + s.name}>
                      <Form
                        action="space"
                        values={{ ...scope, item: s.id }}
                        label="Save space"
                      >
                        <Field name="name" label="Space name" value={s.name} />
                        <Field
                          type="number"
                          name="capacity"
                          label="Capacity"
                          min={1}
                          value={s.capacity}
                        />
                      </Form>
                    </Panel>
                  ))}
                  <h3>Packages</h3>
                  <p>
                    {w.packages
                      ?.map((p) => p.name + " · " + kes(p.price))
                      .join(", ")}
                  </p>
                  <Form
                    action="package"
                    values={scope}
                    label="Add package"
                    reset
                  >
                    <Field name="name" label="Package name" />
                    <Field name="description" label="Package description" />
                    <Field
                      name="price"
                      type="number"
                      min=".01"
                      step=".01"
                      label="Price (KES)"
                    />
                  </Form>
                  {w.packages?.map((p) => (
                    <Panel key={p.id} name={"Edit " + p.name}>
                      <Form
                        action="package"
                        values={{ ...scope, item: p.id }}
                        label="Save package"
                      >
                        <Field
                          name="name"
                          label="Package name"
                          value={p.name}
                        />
                        <Field
                          name="description"
                          label="Package description"
                          value={p.description}
                        />
                        <Field
                          type="number"
                          min=".01"
                          step=".01"
                          name="price"
                          label="Price (KES)"
                          value={p.price / 100}
                        />
                      </Form>
                    </Panel>
                  ))}
                  {process.env.NEON_AUTH_BASE_URL && <><h3>Venue branding</h3><Form action="branding" values={scope} label="Save branding"><label>Colour theme<select name="theme" defaultValue={v.brand_theme||"forest"}>{["forest","ocean","charcoal","plum"].map(x=><option key={x}>{x}</option>)}</select></label><Field name="tagline" label="Venue tagline" value={v.tagline||""} required={false} maxLength={160}/></Form></>}
                  <h3>Website &amp; payment instructions</h3>
                  <Form
                    action="settings"
                    values={scope}
                    label="Save venue settings"
                  >
                    <Field name="name" label="Venue name" value={v.name} />
                    <Field
                      name="location"
                      label="Location"
                      value={v.location}
                    />
                    <Area
                      name="description"
                      label="Venue introduction"
                      value={v.description}
                      required
                    />
                    <Field
                      name="contact"
                      label="Public contact"
                      value={v.contact}
                    />
                    <Area
                      name="photos"
                      label="Approved photo URLs · one per line"
                      value={v.photos.join("\n")}
                      required
                    />
                    <Area
                      name="instructions"
                      label="Approved M-Pesa instructions"
                      value={v.instructions}
                      required
                    />
                    <label>
                      Public website
                      <select
                        name="published"
                        defaultValue={v.published ? "yes" : "no"}
                      >
                        <option value="no">Private setup</option>
                        <option value="yes">
                          Published on this installation
                        </option>
                      </select>
                    </label>
                  </Form>
                  <h3>Approved team</h3>
                  {w.team?.map((m) => (
                    <p key={m.user_id}>
                      {m.role} · {m.user_id}
                    </p>
                  ))}
                  <Form action="team" values={scope} label="Grant team access">
                    <Field name="user" label="Invited authentication user ID" />
                    <label>
                      Permission
                      <select name="role">
                        <option>staff</option>
                        <option>owner</option>
                      </select>
                    </label>
                  </Form>
                  <Form
                    action="removeMember"
                    values={scope}
                    label="Remove team access"
                  >
                    <Field name="user" label="User ID to remove" />
                  </Form>
                </Panel>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}
