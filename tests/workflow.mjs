import assert from "node:assert/strict";
import { tx, pool, keyed, digest } from "../lib/db.ts";
import { staffAction } from "../lib/workflow.ts";
export async function databaseCases(admin, [owner, clerk, support]) {
  const venue = "10000000-0000-4000-8000-000000000001",
    space = "20000000-0000-4000-8000-000000000001";
  const pkg = (
    await admin.query("select id from venue.packages order by price")
  ).rows[0].id;
  const day = (n) =>
    new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const start = day(40) + "T22:00",
    end = day(41) + "T02:00",
    expiry = day(7) + "T18:00";
  const cmd = (action, data, user = owner) =>
    tx(user, (c) => staffAction(c, user, action, { venue, ...data }));
  const book = async (name, a = start, b = end) => {
    await cmd("offline", {
      source: "walk-in",
      space,
      guest: name,
      contact: "guest@example.test",
      event: "Test dinner",
      guests: 20,
      start: a,
      end: b,
      notes: "",
    });
    return (
      await admin.query("select id from venue.bookings where guest=$1", [name])
    ).rows[0].id;
  };
  const issue = (booking, user = owner, other = {}) =>
    cmd(
      "issue",
      {
        booking,
        package: pkg,
        extras: "Flowers | 500.25",
        deposit: "1000",
        terms: "Test terms",
        expiry,
        hold: "yes",
        ...other,
      },
      user,
    );
  const lookup = async (b) =>
    (
      await admin.query(
        "select * from venue.quotes where booking_id=$1 and status='current'",
        [b],
      )
    ).rows[0];
  const report = async (q, r, amount) =>
    (
      await pool().query("select venue.report_payment($1,$2,$3) s", [
        q.token_hash,
        r,
        amount,
      ])
    ).rows[0].s;
  const view = async (q) =>
    (await pool().query("select venue.guest_view($1) q", [q.token_hash]))
      .rows[0].q;
  const check = (name) => console.log("PASS · " + name);
  const a = await book("Race A"),
    b = await book("Race B");
  const race = await Promise.allSettled([issue(a), issue(b, clerk)]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(race.find((x) => x.status === "rejected").reason.code, "23P01");
  const win = race[0].status === "fulfilled" ? a : b,
    lose = win === a ? b : a;
  assert.equal(await lookup(lose), undefined);
  check(
    "Concurrent staff holds across midnight; losing transaction rolled back",
  );
  const adj = await book("Adjacent", end, day(41) + "T03:00");
  await issue(adj);
  check("Half-open calendar admits adjacent reservations");
  const old = await lookup(win);
  await issue(win);
  const q = await lookup(win);
  assert.equal(q.version, 2);
  assert.equal(await view(old), null);
  assert.equal(await report(old, "TEST000001", 100000), "unavailable");
  assert.equal((await view(q)).total, 3550025);
  assert.equal(q.token_hash, digest(keyed("quote", q.nonce)));
  await cmd("rotate", { booking: win });
  assert.equal(await view(q), null);
  const active = await lookup(win);
  check("Versioned quote snapshots, supersession and link rotation");
  await assert.rejects(cmd("confirm", { booking: win }));
  assert.equal(await report(active, "TEST000002", 50000), "reported");
  assert.equal(await report(active, "TEST000002", 50000), "duplicate");
  assert.equal((await view(active)).state, "quote held");
  const pay = (
    await admin.query("select * from venue.payments where booking_id=$1", [win])
  ).rows[0];
  assert.match(pay.flag, /partial/);
  await cmd("verify", {
    booking: win,
    payment: pay.id,
    reference: "TEST000002",
    amount: "400",
  });
  assert.equal((await view(active)).net, 0);
  await cmd("verify", {
    booking: win,
    payment: pay.id,
    reference: "TEST000002",
    amount: "400",
    acceptMismatch: "yes",
  });
  await assert.rejects(cmd("confirm", { booking: win }));
  assert.equal((await view(active)).net, 40000);
  check("Duplicate, partial and mismatched receipts require staff review");
  // Move the test fixture clock boundaries into the past without sleeping.
  await admin.query(
    "update venue.slots set validity=tstzrange(now()-interval '1 hour',now()-interval '1 second','[)') where booking_id=$1",
    [win],
  );
  await admin.query(
    "update venue.quotes set expiry=now()-interval '1 second' where id=$1",
    [active.id],
  );
  assert.equal((await view(active)).state, "expired");
  assert.equal((await view(active)).instructions, null);
  await issue(lose);
  assert.equal(await report(active, "TEST000003", 60000), "reported");
  const late = (
    await admin.query("select * from venue.payments where ref=$1", [
      "TEST000003",
    ])
  ).rows[0];
  assert.match(late.flag, /late/);
  await cmd("verify", {
    booking: win,
    payment: late.id,
    reference: "TEST000003",
    amount: "600",
  });
  await assert.rejects(cmd("confirm", { booking: win }));
  await assert.rejects(
    cmd("confirm", { booking: win, rebook: "yes" }),
    (e) => e.code === "23P01",
  );
  assert.equal((await view(active)).state, "expired");
  await cmd("cancel", { booking: lose, reason: "Guest released date" });
  await cmd("confirm", { booking: win, rebook: "yes" });
  assert.equal((await view(active)).state, "confirmed");
  check(
    "Expiry frees slot immediately; late deposit cannot displace a newer booking; agreed rebooking rechecks space",
  );
  const refund = {
    booking: win,
    amount: "125.50",
    reason: "External reversal",
    requestKey: crypto.randomUUID(),
  };
  await cmd("refund", refund);
  await cmd("refund", refund);
  assert.equal((await view(active)).net, 87450);
  assert.equal((await view(active)).total - (await view(active)).net, 3462575);
  await assert.rejects(
    cmd("refund", {
      booking: win,
      amount: "1000",
      reason: "Too large",
      requestKey: crypto.randomUUID(),
    }),
  );
  await assert.rejects(cmd("complete", { booking: win }));
  await cmd("cancel", { booking: win, reason: "Test cancellation" });
  assert.equal(await view(active), null);
  assert.equal(await report(active, "TEST000004", 100), "unavailable");
  await assert.rejects(issue(win));
  check("Refund accounting, terminal cancellation and revoked payment access");
  await cmd("block", { space, label: "Maintenance", start, end });
  await assert.rejects(issue(await book("Blocked")), (e) => e.code === "23P01");
  await assert.rejects(
    cmd("block", { space, label: "Overlapping block", start, end }),
  );
  const block = (
    await admin.query("select id from venue.slots where kind='block'")
  ).rows[0];
  await cmd("unblock", { slot: block.id });
  check(
    "Manual blocks and staff-entered bookings use the same exclusion constraint",
  );
  await cmd(
    "provision",
    { slug: "second-test", name: "Second test", owner: clerk },
    support,
  );
  const other = (
    await admin.query("select id from venue.venues where slug='second-test'")
  ).rows[0].id;
  await assert.rejects(
    cmd(
      "block",
      { venue: other, space, label: "cross tenant", start, end },
      owner,
    ),
  );
  await assert.rejects(
    cmd(
      "package",
      { name: "Denied", price: "100", description: "Denied" },
      clerk,
    ),
  );
  for (const who of [support, null]) {
    const r = await tx(who, (c) => c.query("select * from bookings"));
    assert.equal(r.rowCount, 0);
    assert.equal(
      (await tx(who, (c) => c.query("select * from payments"))).rowCount,
      0,
    );
  }
  assert.equal(
    (
      await tx(owner, (c) =>
        c.query("select * from venues where id=$1", [other]),
      )
    ).rowCount,
    0,
  );
  check(
    "RLS and server authorization isolate venues, restrict staff setup, and deny support guest/financial access",
  );
  const setup = {
    venue: other,
    name: "Second venue",
    location: "Kisumu",
    description: "Example setup",
    contact: "desk@example.test",
    photos: "/media/tables.webp",
    instructions: "TEST ONLY",
    published: "yes",
  };
  await assert.rejects(cmd("settings", setup, clerk));
  await cmd(
    "space",
    { venue: other, name: "Second room", capacity: 42 },
    clerk,
  );
  await cmd(
    "package",
    { venue: other, name: "Hire", description: "Room", price: "3000" },
    clerk,
  );
  await cmd("settings", setup, clerk);
  const published = (
    await pool().query("select venue.storefront('second-test') data")
  ).rows[0].data;
  assert.equal(published.spaces.length, 1);
  assert.equal(published.packages[0].price, 300000);
  assert.equal(published.instructions, undefined);
  const secondBooking = (
    await pool().query(
      "select venue.web_enquiry($1,$2,$3,$4,$5,$6,$7,$8,$9) id",
      [
        "second-test",
        published.spaces[0].id,
        "Second venue guest",
        "private@example.test",
        "Dinner",
        20,
        start + "+03:00",
        end + "+03:00",
        "",
      ],
    )
  ).rows[0].id;
  await cmd(
    "issue",
    {
      venue: other,
      booking: secondBooking,
      package: published.packages[0].id,
      deposit: "1000",
      terms: "Test",
      expiry,
      hold: "yes",
    },
    clerk,
  );
  const tenantQuote = await lookup(secondBooking);
  assert.equal(await report(tenantQuote, "TEST000002", 100000), "reported");
  await cmd(
    "package",
    {
      venue: other,
      item: published.packages[0].id,
      name: "Repriced",
      description: "New",
      price: "4000",
    },
    clerk,
  );
  assert.equal((await view(tenantQuote)).package.price, 300000);
  await assert.rejects(
    cmd("cancel", { venue: other, booking: secondBooking, reason: "Denied" }),
  );
  check(
    "First-run setup, cross-venue receipt uniqueness, private projection and stable package snapshot",
  );
  const moved = await book(
    "New interval",
    day(48) + "T18:00",
    day(48) + "T22:00",
  );
  await issue(moved);
  const earlier = await lookup(moved);
  await assert.rejects(
    issue(moved, owner, {
      newStart: end,
      newEnd: day(41) + "T03:00",
      agreed: "yes",
    }),
    (e) => e.code === "23P01",
  );
  assert.equal((await view(earlier)).state, "quote held");
  await issue(moved, owner, {
    newStart: day(49) + "T18:00",
    newEnd: day(49) + "T22:00",
    agreed: "yes",
  });
  assert.equal(await view(earlier), null);
  assert.equal((await view(await lookup(moved))).start.slice(0, 10), day(49));
  check(
    "Changing the event interval rechecks availability and preserves the original quote on conflict",
  );
  const finish = await book("Complete me");
  await issue(finish, owner, { hold: "no" });
  const fq = await lookup(finish);
  assert.equal((await view(fq)).state, "quote sent");
  await report(fq, "TEST000005", 100000);
  const fp = (
    await admin.query("select id from venue.payments where booking_id=$1", [
      finish,
    ])
  ).rows[0].id;
  await cmd("reject", {
    booking: finish,
    payment: fp,
    reason: "Wrong payment",
  });
  assert.equal((await view(fq)).net, 0);
  await report(fq, "TEST000005", 100000);
  const np = (
    await admin.query(
      "select id from venue.payments where booking_id=$1 and status='reported'",
      [finish],
    )
  ).rows[0].id;
  await cmd("verify", {
    booking: finish,
    payment: np,
    reference: "TEST000005",
    amount: "1000",
  });
  await cmd("confirm", { booking: finish, rebook: "yes" });
  await admin.query(
    "update venue.bookings set start_at=now()-interval '2 hours',end_at=now()-interval '1 hour' where id=$1",
    [finish],
  );
  await cmd("complete", { booking: finish });
  assert.equal((await view(fq)).state, "completed");
  assert.equal(await report(fq, "TEST000006", 100), "unavailable");
  check(
    "Unheld quote, rejected report, manual confirmation, completed event and closed payment reporting",
  );
}
