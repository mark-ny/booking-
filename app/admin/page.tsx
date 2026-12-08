import Link from "next/link";
import { redirect } from "next/navigation";
import { actor } from "../../lib/auth";
import { tx } from "../../lib/db";
import { kes } from "../../lib/format";
import { Form } from "../forms";
import { Field } from "../fields";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin console · Mak’sWebsites", robots: { index: false, follow: false } };

export default async function AdminPage() {
  const user = await actor();
  if (!user) redirect("/staff");
  const overview = await tx(user, async c => {
    const platform = (await c.query("select is_admin() as allowed")).rows[0].allowed as boolean;
    const venues = (await c.query(`
      select v.id, v.name, v.slug, v.published, v.location,
        (select count(*)::int from spaces s where s.venue_id=v.id) as spaces,
        (select count(*)::int from packages p where p.venue_id=v.id) as packages,
        (select count(*)::int from bookings b where b.venue_id=v.id and b.state='enquiry received') as enquiries,
        (select count(*)::int from bookings b where b.venue_id=v.id and b.state='quoted') as quoted,
        (select count(*)::int from bookings b where b.venue_id=v.id and b.state='confirmed') as confirmed,
        (select count(*)::int from payments p where p.venue_id=v.id and p.status='reported') as pending,
        (select coalesce(sum(a.net),0) from accounts a where a.venue_id=v.id) as net
      from venues v where member_role(v.id)='owner' order by v.name
    `)).rows;
    return { platform, venues };
  });
  if (!overview.platform && !overview.venues.length) return (
    <main className="narrow" id="main"><h1>Access restricted</h1><p>Administration is available only to approved owners and platform administrators.</p><Link className="button" href="/staff">Return to staff desk</Link></main>
  );
  const sum = (key: string) => overview.venues.reduce((n, v) => n + Number(v[key] || 0), 0);
  const metrics = [
    ["Managed venues", overview.venues.length],
    ["New enquiries", sum("enquiries")],
    ["Open quotes", sum("quoted")],
    ["Confirmed bookings", sum("confirmed")],
    ["Payment reviews", sum("pending")],
    ["Net verified receipts", kes(sum("net"))],
  ];
  return (
    <>
      <header className="mast adminMast">
        <Link href="/admin" className="brand">Mak’sWebsites <small>Administration</small></Link>
        <nav><Link href="/staff">Staff desk</Link><Link href="/">Website</Link></nav>
        <Form action="signOut" label="Sign out" />
      </header>
      <main id="main" className="adminShell">
        <aside className="adminSidebar" aria-label="Administration navigation">
          <p className="kicker"><i /> Management</p>
          <a href="#overview">Overview</a>
          <a href="#venues">My venues</a><Link href="/admin/finance">Finance</Link><Link href="/admin/pricing">Pricing</Link><Link href="/admin/manage">Team &amp; marketing</Link><Link href="/staff/crm">CRM</Link><Link href="/staff/events">Event preparation</Link>
          {process.env.NEON_AUTH_BASE_URL && <a href="#security">Settings · Security</a>}
          {overview.platform && <a href="#setup">Platform setup</a>}
          <Link href="/staff#calendar">Calendar</Link>
          <Link href="/staff#notifications">Notifications</Link>
          <Link href="/staff#requests">Bookings</Link>
          <Link href="/staff#operations">Staff tools</Link>{process.env.NEON_AUTH_BASE_URL && <Link href="/admin/billing">Subscriptions</Link>}
        </aside>
        <div className="adminContent">
          <section id="overview">
            <p className="kicker"><i /> Operations console</p>
            <h1>Administration</h1>
            <p>Manage your venues, track booking activity and review verified receipts. Figures reflect only venues you own.</p>
            <div className="metricGrid">{metrics.map(([label,value]) => <article className="metricCard" key={label}><small>{label}</small><strong>{value}</strong></article>)}</div>
          </section>
          <section className="paper"><h2>Booking pipeline</h2><div className="pipelineChart">{[["Enquiries",sum("enquiries")],["Quoted",sum("quoted")],["Confirmed",sum("confirmed")]].map(([label,n])=><div key={label}><span>{label}</span><progress value={Number(n)} max={Math.max(1,sum("enquiries"),sum("quoted"),sum("confirmed"))}/><strong>{n}</strong></div>)}</div></section>
          <section id="venues">
            <h2>Your venues</h2>
            {!overview.venues.length && <p className="empty">No owner-managed venues have been assigned.</p>}
            <div className="venueGrid">{overview.venues.map(v => <article className="adminVenue" key={v.id}>
              <span className="status">{v.published ? "Published" : "Private setup"}</span>
              <h3>{v.name}</h3><p>{v.location || "Location not set"}</p>
              <p>{v.spaces} spaces · {v.packages} packages</p>
              {v.slug === "reeds-house" && v.name.includes("Demo") && <p className="demoNotice">Demonstration only. Do not enter real customer information or transfer money.</p>}
              <div className="adminActions"><Link className="button" href={"/staff?venue="+v.id+"#operations"}>Manage venue</Link><Link href={"/staff?venue="+v.id+"#requests"}>Bookings</Link>{process.env.NEON_AUTH_BASE_URL && <><Link href={"/staff/crm?venue="+v.id}>CRM</Link><Link href={"/admin/pricing?venue="+v.id}>Pricing</Link><Link href={"/admin/manage?venue="+v.id}>Team &amp; marketing</Link><Link href={"/staff/events?venue="+v.id}>Event preparation</Link></>}{process.env.NEON_AUTH_BASE_URL && <Link href={"/admin/finance?venue="+v.id}>Finance</Link>}{v.published && <Link href={"/v/"+v.slug}>View site ↗</Link>}</div>
            </article>)}</div>
          </section>
          {process.env.NEON_AUTH_BASE_URL && <section id="security" className="paper">
            <h2>Settings · Security</h2>
            <p>Change your password. Use at least 14 characters. Other devices will be signed out.</p>
            <Form action="changePassword" label="Change password" reset>
              <Field name="currentPassword" label="Current password" type="password" autoComplete="current-password" maxLength={128} />
              <Field name="newPassword" label="New password" type="password" autoComplete="new-password" maxLength={128} />
              <Field name="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" maxLength={128} />
            </Form>
            <p>If you have never set a password, use the reset code option on the staff sign-in page.</p>
          </section>}
          {overview.platform && <section id="onboarding" className="paper"><h2>Onboard a real venue</h2><p>Create a private venue for a verified registered owner. The 14-day Starter trial includes one space. Do not use fictional payment details.</p><Form action="onboardVenue" label="Create private venue" reset><Field name="slug" label="Venue URL slug"/><Field name="name" label="Official venue name"/><Field name="email" type="email" label="Verified owner email"/><Field name="location" label="Venue location"/><Field name="description" label="Venue description"/><Field name="contact" label="Public contact"/><Field name="space" label="First event space"/><Field name="capacity" label="Guest capacity" type="number" min={1}/><Field name="packageName" label="Initial package name"/><Field name="price" label="Package price (KES)" type="number" min=".01" step=".01"/></Form></section>}
          {overview.platform && <section id="setup" className="paper"><h2>Platform setup</h2><p>Create a private venue for an approved owner. The owner must add verified venue and payment information before publishing.</p><Form action="provision" label="Create venue" reset><Field name="slug" label="Venue URL slug" /><Field name="name" label="Venue name" /><Field name="owner" label="Approved owner’s authentication user ID" /></Form></section>}
        </div>
      </main>
    </>
  );
}
