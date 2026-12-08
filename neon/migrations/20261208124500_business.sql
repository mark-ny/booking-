-- Production business schema already applied. For fresh installations.
set search_path=pg_catalog,venue;
create table venue.subscriptions(
venue_id uuid not null,
plan text not null,
status text not null,
period_end date not null,
updated_at timestamp with time zone default now() not null,
constraint subscriptions_period_end_not_null NOT NULL period_end,
constraint subscriptions_pkey PRIMARY KEY (venue_id),
constraint subscriptions_plan_check CHECK ((plan = ANY (ARRAY['starter'::text, 'professional'::text, 'business'::text]))),
constraint subscriptions_plan_not_null NOT NULL plan,
constraint subscriptions_status_check CHECK ((status = ANY (ARRAY['trial'::text, 'active'::text, 'paused'::text, 'expired'::text]))),
constraint subscriptions_status_not_null NOT NULL status,
constraint subscriptions_updated_at_not_null NOT NULL updated_at,
constraint subscriptions_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES venue.venues(id),
constraint subscriptions_venue_id_not_null NOT NULL venue_id
);
alter table venue.subscriptions enable row level security;

create table venue.subscription_receipts(
id uuid default gen_random_uuid() not null,
venue_id uuid not null,
plan text not null,
amount integer not null,
reference text not null,
period_end date not null,
recorded_by uuid not null,
created_at timestamp with time zone default now() not null,
constraint subscription_receipts_amount_check CHECK ((amount > 0)),
constraint subscription_receipts_amount_not_null NOT NULL amount,
constraint subscription_receipts_created_at_not_null NOT NULL created_at,
constraint subscription_receipts_id_not_null NOT NULL id,
constraint subscription_receipts_period_end_not_null NOT NULL period_end,
constraint subscription_receipts_pkey PRIMARY KEY (id),
constraint subscription_receipts_plan_check CHECK ((plan = ANY (ARRAY['starter'::text, 'professional'::text, 'business'::text]))),
constraint subscription_receipts_plan_not_null NOT NULL plan,
constraint subscription_receipts_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES neon_auth."user"(id),
constraint subscription_receipts_recorded_by_not_null NOT NULL recorded_by,
constraint subscription_receipts_reference_key UNIQUE (reference),
constraint subscription_receipts_reference_not_null NOT NULL reference,
constraint subscription_receipts_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES venue.venues(id),
constraint subscription_receipts_venue_id_not_null NOT NULL venue_id
);
alter table venue.subscription_receipts enable row level security;

create table venue.staff_profiles(
venue_id uuid not null,
user_id uuid not null,
display_name text not null,
department text not null,
can_manage_payments boolean default true not null,
can_manage_bookings boolean default true not null,
constraint staff_profiles_can_manage_bookings_not_null NOT NULL can_manage_bookings,
constraint staff_profiles_can_manage_payments_not_null NOT NULL can_manage_payments,
constraint staff_profiles_department_check CHECK ((department = ANY (ARRAY['Operations'::text, 'Sales'::text, 'Finance'::text, 'Events'::text, 'Management'::text]))),
constraint staff_profiles_department_not_null NOT NULL department,
constraint staff_profiles_display_name_check CHECK ((length(display_name) <= 100)),
constraint staff_profiles_display_name_not_null NOT NULL display_name,
constraint staff_profiles_pkey PRIMARY KEY (venue_id, user_id),
constraint staff_profiles_user_id_not_null NOT NULL user_id,
constraint staff_profiles_venue_id_not_null NOT NULL venue_id,
constraint staff_profiles_venue_id_user_id_fkey FOREIGN KEY (venue_id, user_id) REFERENCES venue.members(venue_id, user_id) ON DELETE CASCADE
);
alter table venue.staff_profiles enable row level security;

create table venue.event_tasks(
id uuid default gen_random_uuid() not null,
venue_id uuid not null,
booking_id uuid not null,
title text not null,
category text not null,
due_on date,
assignee uuid,
done boolean default false not null,
created_at timestamp with time zone default now() not null,
constraint event_tasks_booking_id_not_null NOT NULL booking_id,
constraint event_tasks_category_check CHECK ((category = ANY (ARRAY['Equipment'::text, 'Catering'::text, 'Decor'::text, 'Seating'::text, 'Staffing'::text, 'Other'::text]))),
constraint event_tasks_category_not_null NOT NULL category,
constraint event_tasks_created_at_not_null NOT NULL created_at,
constraint event_tasks_done_not_null NOT NULL done,
constraint event_tasks_id_not_null NOT NULL id,
constraint event_tasks_pkey PRIMARY KEY (id),
constraint event_tasks_title_check CHECK ((length(title) <= 160)),
constraint event_tasks_title_not_null NOT NULL title,
constraint event_tasks_venue_id_assignee_fkey FOREIGN KEY (venue_id, assignee) REFERENCES venue.members(venue_id, user_id) ON DELETE SET NULL (assignee),
constraint event_tasks_venue_id_booking_id_fkey FOREIGN KEY (venue_id, booking_id) REFERENCES venue.bookings(venue_id, id),
constraint event_tasks_venue_id_not_null NOT NULL venue_id
);
alter table venue.event_tasks enable row level security;

create table venue.campaigns(
id uuid default gen_random_uuid() not null,
venue_id uuid not null,
code text not null,
label text not null,
active boolean default true not null,
constraint campaigns_active_not_null NOT NULL active,
constraint campaigns_code_check CHECK ((code ~ '^[a-z0-9_-]{3,40}$'::text)),
constraint campaigns_code_not_null NOT NULL code,
constraint campaigns_id_not_null NOT NULL id,
constraint campaigns_label_check CHECK ((length(label) <= 100)),
constraint campaigns_label_not_null NOT NULL label,
constraint campaigns_pkey PRIMARY KEY (id),
constraint campaigns_venue_id_code_key UNIQUE (venue_id, code),
constraint campaigns_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES venue.venues(id),
constraint campaigns_venue_id_id_key UNIQUE (venue_id, id),
constraint campaigns_venue_id_not_null NOT NULL venue_id
);
alter table venue.campaigns enable row level security;

create table venue.campaign_attribution(
booking_id uuid not null,
venue_id uuid not null,
campaign_id uuid not null,
constraint campaign_attribution_booking_id_not_null NOT NULL booking_id,
constraint campaign_attribution_campaign_id_not_null NOT NULL campaign_id,
constraint campaign_attribution_pkey PRIMARY KEY (booking_id),
constraint campaign_attribution_venue_id_booking_id_fkey FOREIGN KEY (venue_id, booking_id) REFERENCES venue.bookings(venue_id, id),
constraint campaign_attribution_venue_id_campaign_id_fkey FOREIGN KEY (venue_id, campaign_id) REFERENCES venue.campaigns(venue_id, id),
constraint campaign_attribution_venue_id_not_null NOT NULL venue_id
);
alter table venue.campaign_attribution enable row level security;

create table venue.reviews(
booking_id uuid not null,
venue_id uuid not null,
rating integer not null,
comment text not null,
status text default 'pending'::text not null,
created_at timestamp with time zone default now() not null,
constraint reviews_booking_id_not_null NOT NULL booking_id,
constraint reviews_comment_check CHECK ((length(comment) <= 500)),
constraint reviews_comment_not_null NOT NULL comment,
constraint reviews_created_at_not_null NOT NULL created_at,
constraint reviews_pkey PRIMARY KEY (booking_id),
constraint reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5))),
constraint reviews_rating_not_null NOT NULL rating,
constraint reviews_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'hidden'::text]))),
constraint reviews_status_not_null NOT NULL status,
constraint reviews_venue_id_booking_id_fkey FOREIGN KEY (venue_id, booking_id) REFERENCES venue.bookings(venue_id, id),
constraint reviews_venue_id_not_null NOT NULL venue_id
);
alter table venue.reviews enable row level security;

create policy subscription_owner on venue.subscriptions for select to venue_runtime using(venue.member_role(venue_id)='owner');
create policy subscription_receipt_owner on venue.subscription_receipts for select to venue_runtime using(venue.member_role(venue_id)='owner');
grant select on venue.subscriptions,venue.subscription_receipts to venue_runtime;
create policy staff_profile_read on venue.staff_profiles for select to venue_runtime using(venue.member_role(venue_id) is not null);
create policy staff_profile_owner on venue.staff_profiles for all to venue_runtime using(venue.member_role(venue_id)='owner') with check(venue.member_role(venue_id)='owner');
grant select,insert,update on venue.staff_profiles to venue_runtime;
create policy event_team on venue.event_tasks to venue_runtime using(venue.member_role(venue_id) is not null) with check(venue.member_role(venue_id) is not null);
grant select,insert,update on venue.event_tasks to venue_runtime;
create policy campaign_owner on venue.campaigns to venue_runtime using(venue.member_role(venue_id)='owner') with check(venue.member_role(venue_id)='owner');
create policy attribution_owner on venue.campaign_attribution for select to venue_runtime using(venue.member_role(venue_id)='owner');
grant select,insert,update on venue.campaigns to venue_runtime;
grant select on venue.campaign_attribution to venue_runtime;
create policy review_owner on venue.reviews to venue_runtime using(venue.member_role(venue_id)='owner') with check(venue.member_role(venue_id)='owner');
grant select,update(status) on venue.reviews to venue_runtime;
CREATE OR REPLACE FUNCTION venue.billing_record(v uuid, p text, r text, e date)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ declare fee int; begin if not is_admin() or e<=(now() at time zone 'Africa/Nairobi')::date or e>(now() at time zone 'Africa/Nairobi')::date+366 or r !~ '^[A-Z0-9]{10}$' then return false; end if; fee=case p when 'starter' then 149900 when 'professional' then 349900 when 'business' then 699900 end; if fee is null then return false; end if; insert into subscription_receipts(venue_id,plan,amount,reference,period_end,recorded_by) values(v,p,fee,r,e,actor()); insert into subscriptions(venue_id,plan,status,period_end) values(v,p,'active',e) on conflict(venue_id) do update set plan=excluded.plan,status='active',period_end=excluded.period_end,updated_at=now(); return true; end $function$;

CREATE OR REPLACE FUNCTION venue.billing_status(v uuid, p text, s text, e date)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ begin if not is_admin() or s not in ('trial','paused','expired') or p not in ('starter','professional','business') then return false; end if; insert into subscriptions(venue_id,plan,status,period_end) values(v,p,s,e) on conflict(venue_id) do update set plan=p,status=s,period_end=e,updated_at=now(); return true; end $function$;

CREATE OR REPLACE FUNCTION venue.billing_admin_list()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ select case when is_admin() then coalesce(jsonb_agg(x order by x.name),'[]'::jsonb) else '[]'::jsonb end from (select v.id,v.name,s.plan,s.status,s.period_end from venues v left join subscriptions s on s.venue_id=v.id order by v.name limit 200) x $function$;

CREATE OR REPLACE FUNCTION venue.web_campaign_enquiry(s text, sp uuid, g text, c text, e text, n integer, a timestamp with time zone, b timestamp with time zone, notes text, code text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ declare bid uuid; begin bid=web_enquiry(s,sp,g,c,e,n,a,b,notes); insert into campaign_attribution(booking_id,venue_id,campaign_id) select bid,v.id,m.id from venues v join campaigns m on m.venue_id=v.id where v.slug=s and m.code=code and m.active; return bid; end $function$;

CREATE OR REPLACE FUNCTION venue.guest_review(h text, r integer, c text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ begin insert into reviews(booking_id,venue_id,rating,comment) select b.id,b.venue_id,r,c from quotes q join bookings b on b.id=q.booking_id where q.token_hash=h and q.status='current' and b.state='completed' on conflict(booking_id) do nothing; return found; end $function$;

CREATE OR REPLACE FUNCTION venue.public_reviews(s text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ select coalesce(jsonb_agg(x),'[]'::jsonb) from (select r.rating,r.comment from reviews r join venues v on v.id=r.venue_id where v.slug=s and v.published and r.status='approved' order by r.created_at desc limit 20) x $function$;

revoke all on function venue.billing_admin_list(),venue.billing_record(uuid,text,text,date),venue.billing_status(uuid,text,text,date),venue.web_campaign_enquiry(text,uuid,text,text,text,int,timestamptz,timestamptz,text,text),venue.guest_review(text,int,text),venue.public_reviews(text) from public;
grant execute on function venue.billing_admin_list(),venue.billing_record(uuid,text,text,date),venue.billing_status(uuid,text,text,date),venue.web_campaign_enquiry(text,uuid,text,text,text,int,timestamptz,timestamptz,text,text),venue.guest_review(text,int,text),venue.public_reviews(text) to venue_runtime;

reset search_path;
