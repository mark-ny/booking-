-- Booking operations extensions (production migration already applied).
alter table venue.venues add column brand_theme text not null default 'forest' check(brand_theme in ('forest','ocean','charcoal','plum'));
alter table venue.venues add column tagline text not null default '' check(length(tagline)<=160);
create table venue.expenses(id uuid primary key default gen_random_uuid(),venue_id uuid not null references venue.venues(id),amount int not null check(amount>0),category text not null check(category in ('Operations','Staff','Supplies','Marketing','Utilities','Other')),description text not null check(length(description)<=200),spent_on date not null,created_by uuid not null references neon_auth."user"(id),request_key uuid not null,created_at timestamptz not null default now(),unique(venue_id,request_key));
alter table venue.expenses enable row level security;
create policy owner_expenses on venue.expenses to venue_runtime using(venue.member_role(venue_id)='owner') with check(venue.member_role(venue_id)='owner' and created_by=venue.actor());
grant select,insert on venue.expenses to venue_runtime;
create table venue.notification_outbox(id uuid primary key default gen_random_uuid(),venue_id uuid not null references venue.venues(id),booking_id uuid not null,kind text not null check(kind in ('enquiry','quote','payment','confirmation','cancellation','reminder')),event_key text not null unique,scheduled_at timestamptz not null default now(),status text not null default 'queued' check(status in ('queued','sent','dismissed')),created_at timestamptz not null default now(),foreign key(venue_id,booking_id) references venue.bookings(venue_id,id));
alter table venue.notification_outbox enable row level security;
create policy notification_team on venue.notification_outbox for select to venue_runtime using(venue.member_role(venue_id) is not null);
grant select on venue.notification_outbox to venue_runtime;
CREATE OR REPLACE FUNCTION venue.notification_complete(v uuid, n uuid, s text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ begin if member_role(v) is null or s not in ('sent','dismissed') then return false; end if; update notification_outbox set status=s where id=n and venue_id=v and status='queued'; return found; end $function$;

CREATE OR REPLACE FUNCTION venue.queue_history_notice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ declare k text; begin if new.booking_id is null then return new; end if; k=case when new.action in ('Web enquiry received','Staff enquiry received') then 'enquiry' when new.action like 'Quote v% issued' then 'quote' when new.action='Payment verified' then 'payment' when new.action='Booking confirmed' then 'confirmation' when new.action='Booking cancelled' then 'cancellation' else null end; if k is not null then insert into notification_outbox(venue_id,booking_id,kind,event_key) values(new.venue_id,new.booking_id,k,'history:'||new.id) on conflict(event_key) do nothing; end if; return new; end $function$;

CREATE OR REPLACE FUNCTION venue.storefront(s text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ select jsonb_build_object('name',v.name,'slug',v.slug,'location',v.location,'description',v.description,'contact',v.contact,'photos',v.photos,'brand_theme',v.brand_theme,'tagline',v.tagline,'spaces',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'capacity',capacity) order by name) from spaces where venue_id=v.id),'[]'),'packages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'description',description,'price',price) order by price) from packages where venue_id=v.id),'[]')) from venues v where v.slug=s and v.published $function$;
create trigger queue_history_notice after insert on venue.history for each row execute function venue.queue_history_notice();
revoke all on function venue.queue_history_notice(),venue.notification_complete(uuid,uuid,text) from public;
grant execute on function venue.notification_complete(uuid,uuid,text) to venue_runtime;
