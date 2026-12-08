import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { PoolClient } from "pg";
import { audit, member, keyed, digest } from "./db";
import {
  id,
  line,
  enquiry,
  localTime,
  optionalText,
  money,
  ref,
  Problem,
  photo,
  slug,
} from "./input";
type Data = Record<string, unknown>;
async function booking(c: PoolClient, v: string, b: string) {
  const r = await c.query(
    "select * from bookings where venue_id=$1 and id=$2 for update",
    [v, b],
  );
  if (!r.rowCount) throw new Problem("Booking unavailable.", 404);
  return r.rows[0];
}
async function current(c: PoolClient, b: string) {
  const r = await c.query(
    "select *,expiry>clock_timestamp() as live from quotes where booking_id=$1 and status='current'",
    [b],
  );
  if (!r.rowCount) throw new Problem("Issue a current quote first.");
  return r.rows[0];
}
async function net(c: PoolClient, b: string) {
  return Number(
    (await c.query("select net from accounts where id=$1", [b])).rows[0].net,
  );
}
export async function staffAction(
  c: PoolClient,
  user: string,
  action: string,
  d: Data,
) {
  if(action==="onboardVenue"){
    const x=z.object({slug,name:line(),email:z.email().max(240),location:line(),description:line(1000),contact:line(),space:line(),capacity:z.coerce.number().int().min(1).max(100000),packageName:line(),price:money}).parse(d);
    if(!(await c.query("select is_admin() ok")).rows[0].ok)throw new Problem("Platform administrator access required.",403);
    await c.query("select onboard_venue($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",[x.slug,x.name,x.email,x.location,x.description,x.contact,x.space,x.capacity,x.packageName,x.price]);
    return "Private venue and 14-day Starter trial created. Owner must add approved photos and payment details before publishing.";
  }
  if (action === "provision") {
    const x = z.object({ slug, name: line(), owner: id }).parse(d);
    if (!(await c.query("select is_admin() ok")).rows[0].ok)
      throw new Problem("Platform administrator access required.", 403);
    await c.query("select provision($1,$2,$3)", [x.slug, x.name, x.owner]);
    return "Venue created. Its owner can now configure it.";
  }
  if(action==="billingRecord"||action==="billingStatus"){
    const x=z.object({venue:id,plan:z.enum(["starter","professional","business"]),end:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).parse(d);
    const ok=action==="billingRecord"?(await c.query("select billing_record($1,$2,$3,$4) ok",[x.venue,x.plan,ref.parse(d.reference),x.end])).rows[0].ok:(await c.query("select billing_status($1,$2,$3,$4) ok",[x.venue,x.plan,z.enum(["trial","paused","expired"]).parse(d.status),x.end])).rows[0].ok;
    if(!ok)throw new Problem("Subscription action rejected.",403);return "Subscription record saved.";
  }
  const v = id.parse(d.venue);
  await member(
    c,
    v,
    ["settings", "space", "package", "team", "removeMember", "branding", "expense", "priceRule", "priceToggle", "staffProfile", "campaign", "campaignToggle", "reviewModerate"].includes(action),
  );
  if(process.env.NEON_AUTH_BASE_URL){
    const caps=(await c.query("select plan_limits($1) data",[v])).rows[0].data;
    if(caps && !caps.advanced && ["priceRule","campaign"].includes(action))throw new Problem("This feature requires an active Professional or Business plan.",403);
    const access=(await c.query("select member_role($1) role,coalesce((select can_manage_payments from staff_profiles where venue_id=$1 and user_id=actor()),true) payments,coalesce((select can_manage_bookings from staff_profiles where venue_id=$1 and user_id=actor()),true) bookings",[v])).rows[0];
    if(access.role!=="owner" && ((!access.payments&&["verify","reject","refund"].includes(action))||(!access.bookings&&["issue","rotate","confirm","cancel","complete","offline","block","unblock"].includes(action))))throw new Problem("Your assigned responsibilities do not permit this action.",403);
  }
  if(action==="staffProfile"){
    const x=z.object({user:id,name:line(100),department:z.enum(["Operations","Sales","Finance","Events","Management"]),payments:z.enum(["yes","no"]),bookings:z.enum(["yes","no"])}).parse(d);
    await c.query("insert into staff_profiles(venue_id,user_id,display_name,department,can_manage_payments,can_manage_bookings) values($1,$2,$3,$4,$5,$6) on conflict(venue_id,user_id) do update set display_name=excluded.display_name,department=excluded.department,can_manage_payments=excluded.can_manage_payments,can_manage_bookings=excluded.can_manage_bookings",[v,x.user,x.name,x.department,x.payments==="yes",x.bookings==="yes"]);await audit(c,v,null,"Staff responsibilities updated");return "Staff profile saved.";
  }
  if(action==="eventTask"){
    const x=z.object({booking:id,title:line(160),category:z.enum(["Equipment","Catering","Decor","Seating","Staffing","Other"]),due:z.string().optional(),assignee:z.string().optional()}).parse(d);
    await booking(c,v,x.booking);
    await c.query("insert into event_tasks(venue_id,booking_id,title,category,due_on,assignee) values($1,$2,$3,$4,$5,$6)",[v,x.booking,x.title,x.category,x.due?z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(x.due):null,x.assignee?id.parse(x.assignee):null]);await audit(c,v,x.booking,"Event task added");return "Task created.";
  }
  if(action==="eventTaskDone"){
    const x=z.object({task:id,done:z.enum(["yes","no"])}).parse(d);
    const result=await c.query("update event_tasks set done=$3 where venue_id=$1 and id=$2 returning booking_id",[v,x.task,x.done==="yes"]);if(!result.rowCount)throw new Problem("Task unavailable.");await audit(c,v,result.rows[0].booking_id,"Event task updated");return "Task updated.";
  }
  if(action==="campaign"){
    const x=z.object({code:z.string().regex(/^[a-z0-9_-]{3,40}$/),label:line(100)}).parse(d);
    await c.query("insert into campaigns(venue_id,code,label) values($1,$2,$3)",[v,x.code,x.label]);await audit(c,v,null,"Campaign created");return "Campaign saved.";
  }
  if(action==="campaignToggle"){
    await c.query("update campaigns set active=$3 where venue_id=$1 and id=$2",[v,id.parse(d.campaign),z.enum(["yes","no"]).parse(d.active)==="yes"]);return "Campaign updated.";
  }
  if(action==="reviewModerate"){
    await c.query("update reviews set status=$3 where venue_id=$1 and booking_id=$2",[v,id.parse(d.booking),z.enum(["approved","hidden"]).parse(d.status)]);await audit(c,v,null,"Review moderation updated");return "Review updated.";
  }
  if (action === "priceRule") {
    const x=z.object({label:line(100),kind:z.enum(["weekend","season","promo"]),percent:z.coerce.number().int().min(-50).max(100).refine(n=>n!==0),starts:z.string().optional(),ends:z.string().optional(),code:z.string().optional()}).parse(d);
    const code=x.kind==="promo"?z.string().regex(/^[A-Z0-9_-]{3,24}$/).parse((x.code||"").trim().toUpperCase()):null;
    if(x.kind==="promo"&&x.percent>=0)throw new Problem("Promo codes must give a discount.");
    const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    const starts=x.kind==="season"?date.parse(x.starts):null,ends=x.kind==="season"?date.parse(x.ends):null;
    if(starts&&ends&&starts>ends)throw new Problem("Season end must follow start.");
    await c.query("insert into pricing_rules(venue_id,label,kind,percent,starts_on,ends_on,code) values($1,$2,$3,$4,$5,$6,$7)",[v,x.label,x.kind,x.percent,starts,ends,code]);
    await audit(c,v,null,"Pricing rule created",x.label);return "Pricing rule saved.";
  }
  if(action==="priceToggle"){
    const x=z.object({rule:id,active:z.enum(["yes","no"])}).parse(d);
    const result=await c.query("update pricing_rules set active=$3 where venue_id=$1 and id=$2",[v,x.rule,x.active==="yes"]);
    if(!result.rowCount)throw new Problem("Rule unavailable.");
    await audit(c,v,null,"Pricing rule status updated");return "Pricing rule updated.";
  }
  if(action==="crmFollowup"){
    const x=z.object({booking:id,priority:z.enum(["low","normal","high"]),next:z.string().optional(),note:z.string().trim().max(1000)}).parse(d);
    await booking(c,v,x.booking);
    const next=x.next?z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(x.next):null;
    await c.query("insert into crm_followups(booking_id,venue_id,priority,next_contact,note) values($1,$2,$3,$4,$5) on conflict(booking_id) do update set priority=excluded.priority,next_contact=excluded.next_contact,note=excluded.note,updated_at=now()",[x.booking,v,x.priority,next,x.note]);
    await audit(c,v,x.booking,"CRM follow-up updated");return "Follow-up saved.";
  }
  if (action === "branding") {
    const x=z.object({theme:z.enum(["forest","ocean","charcoal","plum"]),tagline:z.string().trim().max(160)}).parse(d);
    await c.query("update venues set brand_theme=$2,tagline=$3 where id=$1",[v,x.theme,x.tagline]);
    await audit(c,v,null,"Venue branding updated"); return "Branding saved.";
  }
  if (action === "expense") {
    const x=z.object({amount:money,category:z.enum(["Operations","Staff","Supplies","Marketing","Utilities","Other"]),description:line(200),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),requestKey:id}).parse(d);
    if(x.date>new Date(Date.now()+10800000).toISOString().slice(0,10)) throw new Problem("Expense date cannot be in the future.");
    const result=await c.query("insert into expenses(venue_id,amount,category,description,spent_on,created_by,request_key) values($1,$2,$3,$4,$5,$6,$7) on conflict(venue_id,request_key) do nothing",[v,x.amount,x.category,x.description,x.date,user,x.requestKey]);
    if(result.rowCount) await audit(c,v,null,"Expense recorded",x.category);
    return "Expense saved.";
  }
  if (action === "notificationComplete") {
    const x=z.object({notice:id,status:z.enum(["sent","dismissed"])}).parse(d);
    if(!(await c.query("select notification_complete($1,$2,$3) ok",[v,x.notice,x.status])).rows[0].ok) throw new Problem("Notification unavailable.");
    await audit(c,v,null,"Notification marked "+x.status);
    return "Notification updated.";
  }
  if (action === "settings") {
    const x = z
      .object({
        name: line(),
        location: line(),
        description: line(1000),
        contact: line(),
        photos: z
          .string()
          .max(3000)
          .transform((s) =>
            s
              .split(/\r?\n/)
              .map((v) => v.trim())
              .filter(Boolean),
          )
          .pipe(z.array(photo).min(1).max(6)),
        instructions: line(1000),
        published: z.enum(["yes", "no"]),
      })
      .parse(d);
    if (
      x.published === "yes" &&
      !(
        await c.query(
          "select exists(select from spaces where venue_id=$1) and exists(select from packages where venue_id=$1) ok",
          [v],
        )
      ).rows[0].ok
    )
      throw new Problem("Add a space and a package before publishing.");
    await c.query(
      "update venues set name=$2,location=$3,description=$4,contact=$5,photos=$6,instructions=$7,published=$8 where id=$1",
      [
        v,
        x.name,
        x.location,
        x.description,
        x.contact,
        x.photos,
        x.instructions,
        x.published === "yes",
      ],
    );
    await audit(c, v, null, "Venue settings and approved instructions updated");
    return "Venue settings saved.";
  }
  if (action === "space" || action === "package") {
    const name = line().parse(d.name);
    const item = d.item ? id.parse(d.item) : null;
    let result;
    if (action === "space") {
      const capacity = z.coerce
        .number()
        .int()
        .positive()
        .max(100000)
        .parse(d.capacity);
      result = item
        ? await c.query(
            "update spaces set name=$2,capacity=$3 where venue_id=$1 and id=$4",
            [v, name, capacity, item],
          )
        : await c.query(
            "insert into spaces(venue_id,name,capacity) values($1,$2,$3)",
            [v, name, capacity],
          );
    } else {
      const details = [
        v,
        name,
        line(500).parse(d.description),
        money.parse(d.price),
      ];
      result = item
        ? await c.query(
            "update packages set name=$2,description=$3,price=$4 where venue_id=$1 and id=$5",
            [...details, item],
          )
        : await c.query(
            "insert into packages(venue_id,name,description,price) values($1,$2,$3,$4)",
            details,
          );
    }
    if (!result.rowCount) throw new Problem("Item unavailable.", 404);
    await audit(c, v, null, action + " settings saved", name);
    return "Saved to venue.";
  }
  if (action === "team" || action === "removeMember") {
    await c.query("select id from venues where id=$1 for update", [v]);
    await member(c, v, true);
    const uid = id.parse(d.user);
    if (uid === user)
      throw new Problem("Another owner must change your access.");
    if (action === "team")
      await c.query(
        "insert into members values($1,$2,$3) on conflict(venue_id,user_id) do update set role=excluded.role",
        [v, uid, z.enum(["owner", "staff"]).parse(d.role)],
      );
    else
      await c.query("delete from members where venue_id=$1 and user_id=$2", [
        v,
        uid,
      ]);
    await audit(c, v, null, "Team access updated", uid);
    return "Team access updated.";
  }
  if (action === "offline") {
    const x = enquiry.parse(d);
    const source = z.enum(["phone", "walk-in", "WhatsApp"]).parse(d.source);
    const r = await c.query(
      "insert into bookings(venue_id,space_id,guest,contact,event,guests,start_at,end_at,notes,source) select $1,id,$3,$4,$5,$6,$7,$8,$9,$10 from spaces where venue_id=$1 and id=$2 and capacity>=$6 returning id",
      [
        v,
        x.space,
        x.guest,
        x.contact,
        x.event,
        x.guests,
        x.start,
        x.end,
        x.notes,
        source,
      ],
    );
    if (!r.rowCount) throw new Problem("Check the space and its capacity.");
    await audit(c, v, r.rows[0].id, "Staff enquiry received", source);
    return "Enquiry received.";
  }
  if (action === "block") {
    const x = z
      .object({ space: id, start: localTime, end: localTime, label: line() })
      .parse(d);
    if (x.end <= x.start || +new Date(x.end) <= Date.now())
      throw new Problem("Choose a valid future calendar interval.");
    await c.query(
      "insert into slots(venue_id,space_id,kind,label,period,validity) values($1,$2,'block',$3,tstzrange($4,$5,'[)'),tstzrange(clock_timestamp(),null,'[)'))",
      [v, x.space, x.label, x.start, x.end],
    );
    await audit(c, v, null, "Manual block created", x.label);
    return "Calendar blocked.";
  }
  if (action === "unblock") {
    const r = await c.query(
      "delete from slots where venue_id=$1 and id=$2 and kind='block' returning label",
      [v, id.parse(d.slot)],
    );
    if (!r.rowCount) throw new Problem("Block unavailable.");
    await audit(c, v, null, "Manual block removed", r.rows[0].label);
    return "Block removed.";
  }
  const b = id.parse(d.booking);
  const rec = await booking(c, v, b);
  if (action === "issue") {
    const x = z
      .object({
        package: id,
        extras: optionalText,
        deposit: money,
        terms: line(1800),
        expiry: localTime,
        hold: z.enum(["yes", "no"]),
      })
      .parse(d);
    if (!["quoted", "enquiry received"].includes(rec.state))
      throw new Problem("This booking cannot be quoted.");
    const changed = Boolean(d.newStart || d.newEnd);
    const start = changed
      ? new Date(localTime.parse(d.newStart))
      : rec.start_at;
    const end = changed ? new Date(localTime.parse(d.newEnd)) : rec.end_at;
    if (changed && (end <= start || x.hold !== "yes" || d.agreed !== "yes"))
      throw new Problem(
        "An agreed date change needs a valid interval and a new hold.",
      );
    if (+new Date(x.expiry) <= Date.now() || +new Date(x.expiry) > +start)
      throw new Problem(
        "Expiry must be in the future and no later than the event start.",
      );
    const extras = x.extras
      ? x.extras.split("\n").map((row) => {
          const i = row.lastIndexOf("|");
          if (i < 1)
            throw new Problem("Enter each extra as name | KES amount.");
          return {
            name: line(100).parse(row.slice(0, i)),
            price: money.parse(row.slice(i + 1).trim()),
          };
        })
      : [];
    const p = (
      await c.query(
        "select name,description,price from packages where id=$1 and venue_id=$2",
        [x.package, v],
      )
    ).rows[0];
    if (!p) throw new Problem("Package unavailable.");
    const base=Number(p.price);
    let adjustment=0;const applied:{label:string;percent:number}[]=[];
    if(process.env.NEON_AUTH_BASE_URL){
      const code=z.string().trim().max(24).optional().parse(d.promo)?.toUpperCase()||"";
      const local=new Date(+start+10800000).toISOString().slice(0,10);
      const day=new Date(local+"T12:00:00Z").getUTCDay();
      const rules=(await c.query("select label,kind,percent,code from pricing_rules where venue_id=$1 and active and ((kind='weekend' and $2) or (kind='season' and $3::date between starts_on and ends_on) or (kind='promo' and code=$4)) order by created_at,id",[v,day===0||day===6,local,code])).rows;
      if(code&&!rules.some(x=>x.kind==="promo"))throw new Problem("Invalid promotional code.");
      const seasonal=rules.filter(x=>x.kind==="season");
      if(seasonal.length>1)throw new Problem("Overlapping seasonal rules. Ask the owner to resolve them.");
      for(const rule of rules){adjustment+=Number(rule.percent);applied.push({label:rule.label,percent:rule.percent});}
      if(adjustment < -50 || adjustment > 100)throw new Problem("Combined pricing adjustment exceeds permitted limits.");
      p.price=Math.round(base*(100+adjustment)/100);
    }
    const total = extras.reduce((sum, e) => sum + e.price, Number(p.price));
    if (x.deposit > total || total > 2000000000)
      throw new Problem("Check quote total and required deposit.");
    const details = (
      await c.query(
        "select spaces.name,venues.name as venue_name,venues.instructions from spaces join venues on venues.id=spaces.venue_id where spaces.id=$1",
        [rec.space_id],
      )
    ).rows[0];
    if (!details.instructions)
      throw new Problem("An owner must approve payment instructions first.");
    const snapshot = {
      venue: details.venue_name,
      event: rec.event,
      guests: rec.guests,
      package: p,
      pricing: {base,adjustment,applied},
      extras,
      terms: x.terms,
      space: details.name,
      instructions: details.instructions,
      start,
      end,
    };
    await c.query(
      "update quotes set status='superseded' where booking_id=$1 and status='current'",
      [b],
    );
    await c.query("delete from slots where booking_id=$1", [b]);
    const nonce = randomUUID();
    const hash = digest(keyed("quote", nonce));
    const q = await c.query(
      "insert into quotes(venue_id,booking_id,version,snapshot,total,deposit,expiry,token_hash,nonce) select $1,$2,coalesce(max(version),0)+1,$3,$4,$5,$6,$7,$8 from quotes where booking_id=$2 returning version",
      [v, b, JSON.stringify(snapshot), total, x.deposit, x.expiry, hash, nonce],
    );
    if (
      d.expectedVersion !== undefined &&
      Number(d.expectedVersion) !== q.rows[0].version - 1
    )
      throw new Problem(
        "Another team member revised this quote. Refresh before issuing a new version.",
        409,
      );
    if (x.hold === "yes")
      await c.query(
        "insert into slots(venue_id,space_id,booking_id,kind,label,period,validity) values($1,$2,$3,'hold',$4,tstzrange($5,$6,'[)'),tstzrange(clock_timestamp(),$7,'[)'))",
        [v, rec.space_id, b, rec.event, start, end, x.expiry],
      );
    await c.query(
      "update bookings set state='quoted',start_at=$2,end_at=$3 where id=$1",
      [b, start, end],
    );
    await audit(
      c,
      v,
      b,
      "Quote v" + q.rows[0].version + " issued",
      x.hold === "yes" ? "Hold until " + x.expiry : "No date hold",
    );
    return "Quote ready to share. Total KES "+(total/100).toFixed(2)+(adjustment?" (pricing adjustment "+adjustment+"%).":".");
  }
  if (action === "rotate") {
    const q = await current(c, b);
    const n = randomUUID();
    await c.query("update quotes set nonce=$2,token_hash=$3 where id=$1", [
      q.id,
      n,
      digest(keyed("quote", n)),
    ]);
    await audit(c, v, b, "Private link replaced");
    return "Previous link revoked.";
  }
  if (action === "verify" || action === "reject") {
    const p = (
      await c.query(
        "select * from payments where id=$1 and booking_id=$2 and status='reported' for update",
        [id.parse(d.payment), b],
      )
    ).rows[0];
    if (!p) throw new Problem("Report already reviewed or unavailable.");
    if (action === "reject") {
      const reason = line(400).parse(d.reason);
      await c.query(
        "update payments set status='rejected',checked_by=$2,checked_at=now(),flag=$3 where id=$1",
        [p.id, user, reason],
      );
      await audit(c, v, b, "Payment report rejected", reason);
      return "Report rejected.";
    }
    const actual = money.parse(d.amount);
    const reference = ref.parse(d.reference);
    if (
      reference !== p.ref ||
      (actual !== p.reported && d.acceptMismatch !== "yes")
    ) {
      await c.query(
        "update payments set flag=concat_ws(', ',nullif(flag,''),'mismatch') where id=$1",
        [p.id],
      );
      await audit(c, v, b, "Payment mismatch flagged");
      return "Mismatch flagged. Check the venue ledger again before verifying.";
    }
    await c.query(
      "update payments set status='verified',verified=$2,checked_by=$3,checked_at=now(),flag=concat_ws(', ',nullif(flag,''),$4::text) where id=$1",
      [p.id, actual, user, actual !== p.reported ? "amount corrected" : null],
    );
    await audit(c, v, b, "Payment verified", "KES " + actual / 100);
    return "Payment verified. Review the date before confirming.";
  }
  if (action === "confirm") {
    const q = await current(c, b);
    if (
      rec.state !== "quoted" ||
      +rec.start_at <= Date.now() ||
      (await net(c, b)) < q.deposit
    )
      throw new Problem(
        "An upcoming quoted event and a verified deposit are required.",
      );
    const held = (
      await c.query(
        "select id from slots where booking_id=$1 and kind='hold' and validity @> clock_timestamp()",
        [b],
      )
    ).rowCount;
    if ((!held || !q.live) && d.rebook !== "yes")
      throw new Problem(
        "No active hold. Agree a rebooking with the guest and recheck availability.",
      );
    await c.query("delete from slots where booking_id=$1", [b]);
    await c.query(
      "insert into slots(venue_id,space_id,booking_id,kind,label,period,validity) values($1,$2,$3,'confirmed',$4,tstzrange($5,$6,'[)'),tstzrange(clock_timestamp(),null,'[)'))",
      [v, rec.space_id, b, rec.event, rec.start_at, rec.end_at],
    );
    await c.query("update bookings set state='confirmed' where id=$1", [b]);
    await audit(
      c,
      v,
      b,
      "Booking confirmed",
      held
        ? "Verified deposit and hold"
        : "Agreed rebooking, availability checked",
    );
    return "Booking confirmed.";
  }
  if (action === "cancel") {
    if (["completed", "cancelled"].includes(rec.state))
      throw new Problem("Booking is already closed.");
    const reason = line(400).parse(d.reason);
    await c.query("delete from slots where booking_id=$1", [b]);
    await c.query(
      "update quotes set status='cancelled' where booking_id=$1 and status='current'",
      [b],
    );
    await c.query("update bookings set state='cancelled' where id=$1", [b]);
    await audit(c, v, b, "Booking cancelled", reason);
    return "Booking cancelled and link revoked.";
  }
  if (action === "complete") {
    if (rec.state !== "confirmed" || +rec.end_at > Date.now())
      throw new Problem(
        "Only a confirmed event that has ended can be completed.",
      );
    await c.query("update bookings set state='completed' where id=$1", [b]);
    await audit(c, v, b, "Event completed");
    return "Event completed.";
  }
  if (action === "refund") {
    const amount = money.parse(d.amount);
    const reason = line(400).parse(d.reason);
    const requestKey = id.parse(d.requestKey);
    if (
      (
        await c.query(
          "select id from refunds where booking_id=$1 and request_key=$2",
          [b, requestKey],
        )
      ).rowCount
    )
      return "External refund already recorded.";
    if (amount > (await net(c, b)))
      throw new Problem("Refund exceeds net verified receipts.");
    await c.query(
      "insert into refunds(venue_id,booking_id,amount,reason,actor,request_key) values($1,$2,$3,$4,$5,$6)",
      [v, b, amount, reason, user, requestKey],
    );
    await audit(c, v, b, "External refund logged", reason);
    return "External refund recorded.";
  }
  throw new Problem("Unknown action.");
}
