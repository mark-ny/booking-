-- Growth features: CRM, pricing and verified customer booking history.
create table venue.crm_followups(booking_id uuid primary key,venue_id uuid not null,priority text not null default 'normal' check(priority in ('normal','high','low')),next_contact date,note text not null default '' check(length(note)<=1000),updated_at timestamptz not null default now(),foreign key(venue_id,booking_id) references venue.bookings(venue_id,id));
alter table venue.crm_followups enable row level security;
create policy crm_team on venue.crm_followups to venue_runtime using(venue.member_role(venue_id) is not null) with check(venue.member_role(venue_id) is not null);
grant select,insert,update on venue.crm_followups to venue_runtime;
create table venue.pricing_rules(id uuid primary key default gen_random_uuid(),venue_id uuid not null references venue.venues(id),label text not null check(length(label)<=100),kind text not null check(kind in ('weekend','season','promo')),percent int not null check(percent between -50 and 100 and percent<>0),starts_on date,ends_on date,code text,active boolean not null default true,created_at timestamptz not null default now(),check((kind='season' and starts_on is not null and ends_on is not null and starts_on<=ends_on and code is null) or (kind='weekend' and starts_on is null and ends_on is null and code is null) or (kind='promo' and code ~ '^[A-Z0-9_-]{3,24}$' and percent<0 and starts_on is null and ends_on is null)));
alter table venue.pricing_rules enable row level security;
create policy pricing_read on venue.pricing_rules for select to venue_runtime using(venue.member_role(venue_id) is not null);
create policy pricing_owner on venue.pricing_rules for all to venue_runtime using(venue.member_role(venue_id)='owner') with check(venue.member_role(venue_id)='owner');
grant select,insert,update on venue.pricing_rules to venue_runtime;
create unique index pricing_unique_promo on venue.pricing_rules(venue_id,code) where kind='promo' and active;
create unique index pricing_unique_weekend on venue.pricing_rules(venue_id) where kind='weekend' and active;
CREATE OR REPLACE FUNCTION venue.customer_bookings()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ select coalesce(jsonb_agg(x order by x.start_at desc),'[]'::jsonb) from (select b.id,b.event,b.start_at,b.end_at,b.state,v.name venue,q.nonce,q.total,q.deposit,a.net from bookings b join venues v on v.id=b.venue_id join neon_auth."user" u on u.id=actor() and u."emailVerified" and not coalesce(u.banned,false) and lower(trim(b.contact))=lower(u.email) join accounts a on a.id=b.id left join quotes q on q.booking_id=b.id and q.status='current' order by b.start_at desc limit 100) x $function$;

CREATE OR REPLACE FUNCTION venue.guest_receipts(h text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ select coalesce(jsonb_agg(jsonb_build_object('reference',p.ref,'amount',p.verified,'verified_at',p.checked_at) order by p.checked_at),'[]'::jsonb) from quotes q join bookings b on b.id=q.booking_id join payments p on p.booking_id=b.id where q.token_hash=h and q.status='current' and b.state<>'cancelled' and p.status='verified' $function$;
revoke all on function venue.guest_receipts(text),venue.customer_bookings() from public;
grant execute on function venue.guest_receipts(text),venue.customer_bookings() to venue_runtime;
