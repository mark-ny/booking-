create schema venue;
revoke all on schema venue from public;
create role venue_runtime login nosuperuser nocreatedb nocreaterole nobypassrls;
grant usage on schema venue to venue_runtime;
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
set search_path = venue, extensions, pg_catalog;
alter default privileges in schema venue revoke execute on functions from public;

create table venues (
 id uuid primary key default gen_random_uuid(), slug text unique not null check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 name text not null, location text not null, description text not null, contact text not null,
 photos text[] not null default '{}', instructions text not null, published boolean not null default false
);
create table members (
 venue_id uuid references venues not null, user_id uuid references neon_auth."user"(id) not null,
 role text not null check(role in ('owner','staff')), primary key(venue_id,user_id)
);
create table platform_admins(user_id uuid primary key references neon_auth."user"(id));
create table spaces (
 id uuid primary key default gen_random_uuid(), venue_id uuid references venues not null,
 name text not null, capacity int not null check(capacity>0), unique(venue_id,id)
);
create table packages (
 id uuid primary key default gen_random_uuid(), venue_id uuid references venues not null,
 name text not null, description text not null, price int not null check(price>0), unique(venue_id,id)
);
create table bookings (
 id uuid primary key default gen_random_uuid(), venue_id uuid not null, space_id uuid not null,
 guest text not null, contact text not null, event text not null, guests int not null check(guests>0), notes text not null default '',
 start_at timestamptz not null, end_at timestamptz not null check(end_at>start_at),
 source text not null check(source in ('web','phone','walk-in','WhatsApp')),
 state text not null default 'enquiry received' check(state in ('enquiry received','quoted','confirmed','cancelled','completed')),
 created_at timestamptz not null default now(), unique(venue_id,id), foreign key(venue_id,space_id) references spaces(venue_id,id)
);
create table quotes (
 id uuid primary key default gen_random_uuid(), venue_id uuid not null, booking_id uuid not null, version int not null,
 snapshot jsonb not null, total int not null check(total>0), deposit int not null check(deposit>0 and deposit<=total),
 expiry timestamptz not null, token_hash text unique not null, nonce uuid not null default gen_random_uuid(),
 status text not null default 'current' check(status in ('current','superseded','cancelled')),
 created_at timestamptz not null default now(), unique(booking_id,version), unique(venue_id,booking_id,id),
 foreign key(venue_id,booking_id) references bookings(venue_id,id)
);
create unique index one_current on quotes(booking_id) where status='current';
create table slots (
 id uuid primary key default gen_random_uuid(), venue_id uuid not null, space_id uuid not null, booking_id uuid unique,
 kind text not null check(kind in ('hold','confirmed','block')), label text not null, period tstzrange not null,
 validity tstzrange not null, foreign key(venue_id,space_id) references spaces(venue_id,id),
 foreign key(venue_id,booking_id) references bookings(venue_id,id),
 check((kind='block')=(booking_id is null)),
 check(not isempty(period) and lower_inc(period) and not upper_inc(period) and not upper_inf(period)),
 check(not isempty(validity) and lower_inc(validity) and not upper_inc(validity) and (kind='hold')=(not upper_inf(validity))),
 exclude using gist(space_id with =, period with &&, validity with &&)
);
create table payments (
 id uuid primary key default gen_random_uuid(), venue_id uuid not null, booking_id uuid not null, quote_id uuid not null,
 ref text not null check(ref ~ '^[A-Z0-9]{10}$'), reported int not null check(reported>0), verified int check(verified>0),
 flag text not null, status text not null default 'reported' check(status in ('reported','verified','rejected')),
 checked_by uuid references neon_auth."user"(id), checked_at timestamptz, created_at timestamptz not null default now(),
 check((status='verified')=(verified is not null)), foreign key(venue_id,booking_id,quote_id) references quotes(venue_id,booking_id,id)
);
create unique index one_receipt on payments(venue_id,ref) where status<>'rejected';
create table refunds (
 id uuid primary key default gen_random_uuid(), venue_id uuid not null, booking_id uuid not null, amount int not null check(amount>0),
 request_key uuid not null, unique(booking_id,request_key), reason text not null, actor uuid not null references neon_auth."user"(id), created_at timestamptz not null default now(),
 foreign key(venue_id,booking_id) references bookings(venue_id,id)
);
create table history (
 id bigint generated always as identity primary key, venue_id uuid not null references venues, booking_id uuid,
 action text not null, detail text not null default '', actor uuid references neon_auth."user"(id), created_at timestamptz not null default clock_timestamp(),
 foreign key(venue_id,booking_id) references bookings(venue_id,id)
);
create index booking_queue on bookings(venue_id,start_at);
create index history_booking on history(booking_id,id);
create index payment_booking on payments(booking_id);
create table limits(bucket text primary key, hits int not null, until_at timestamptz not null);

create function actor() returns uuid language sql stable as $$
 select nullif(current_setting('venue.actor',true),'')::uuid
$$;
create function member_role(v uuid) returns text language sql stable security definer set search_path=pg_catalog,venue as $$
 select role from members where venue_id=v and user_id=actor()
$$;
create function is_admin() returns boolean language sql stable security definer set search_path=pg_catalog,venue as $$
 select exists(select from platform_admins where user_id=actor())
$$;
do $$declare t text;begin
 foreach t in array array['venues','members','spaces','packages','bookings','quotes','slots','payments','refunds','history','platform_admins','limits'] loop
 execute format('alter table %I enable row level security',t);
 end loop;
 foreach t in array array['bookings','quotes','slots','payments','refunds','history'] loop
 execute format('create policy team on %I to venue_runtime using (member_role(venue_id) is not null) with check(member_role(venue_id) is not null)',t);
 end loop;
 foreach t in array array['spaces','packages','members'] loop
 execute format('create policy readable on %I for select to venue_runtime using (member_role(venue_id) is not null)',t);
 execute format('create policy owner_write on %I for all to venue_runtime using (member_role(venue_id)=''owner'') with check(member_role(venue_id)=''owner'')',t);
 end loop;
end$$;
create policy read_venue on venues for select to venue_runtime using(member_role(id) is not null);
create policy edit_venue on venues for update to venue_runtime using(member_role(id)='owner') with check(member_role(id)='owner');
grant select,update on venues to venue_runtime;
grant select,insert,update on spaces,packages,members,bookings,payments to venue_runtime;
grant select,insert on history,refunds,quotes to venue_runtime;
grant update(status,nonce,token_hash) on quotes to venue_runtime;
grant delete on members to venue_runtime;
grant select,insert,update,delete on slots to venue_runtime;

create function provision(s text,n text,owner_id uuid) returns uuid language plpgsql security definer set search_path=pg_catalog,venue as $$
declare v uuid;
begin
 if not is_admin() then raise exception 'Access denied'; end if;
 insert into venues(slug,name,location,description,contact,instructions) values(s,n,'','','','') returning id into v;
 insert into members values(v,owner_id,'owner');
 return v;
end $$;

create function throttle(k text, maximum int, seconds int) returns boolean language plpgsql security definer set search_path=pg_catalog,venue as $$
declare count_hits int;
begin
 delete from limits where until_at<now() and bucket in (select bucket from limits where until_at<now() limit 32);
 insert into limits values(k,1,now()+make_interval(secs=>seconds))
 on conflict(bucket) do update set hits=case when limits.until_at<=now() then 1 else least(limits.hits+1,maximum+1) end,
 until_at=case when limits.until_at<=now() then excluded.until_at else limits.until_at end returning hits into count_hits;
 return count_hits<=maximum;
end $$;
create index limits_expiry on limits(until_at);

create function storefront(s text) returns jsonb language sql stable security definer set search_path=pg_catalog,venue as $$
 select jsonb_build_object('name',v.name,'slug',v.slug,'location',v.location,'description',v.description,'contact',v.contact,'photos',v.photos,
 'spaces',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'capacity',capacity) order by name) from spaces where venue_id=v.id),'[]'),
 'packages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'description',description,'price',price) order by price) from packages where venue_id=v.id),'[]'))
 from venues v where v.slug=s and v.published
$$;
create function web_enquiry(s text,sp uuid,g text,c text,e text,n int,a timestamptz,b timestamptz,notes text) returns uuid
language plpgsql security definer set search_path=pg_catalog,venue as $$
declare v uuid; bid uuid;
begin
 select venues.id into strict v from venues join spaces on spaces.venue_id=venues.id where venues.slug=s and published and spaces.id=sp and n<=capacity;
 if a<=now() then raise exception 'Past date'; end if;
 insert into bookings(venue_id,space_id,guest,contact,event,guests,start_at,end_at,notes,source)
 values(v,sp,g,c,e,n,a,b,notes,'web') returning id into bid;
 insert into history(venue_id,booking_id,action) values(v,bid,'Web enquiry received');
 return bid;
end $$;
create view accounts with(security_invoker=true) as select b.id,b.venue_id,
 coalesce((select sum(verified) from payments p where p.booking_id=b.id),0)-
 coalesce((select sum(amount) from refunds r where r.booking_id=b.id),0) as net
 from bookings b;
grant select on accounts to venue_runtime;
create function guest_view(h text) returns jsonb language sql stable security definer set search_path=pg_catalog,venue as $$
 select jsonb_build_object('venue',q.snapshot->>'venue','space',q.snapshot->>'space','event',b.event,'start',b.start_at,'end',b.end_at,
 'version',q.version,'package',q.snapshot->'package','extras',q.snapshot->'extras','terms',q.snapshot->'terms',
 'total',q.total,'deposit',q.deposit,'expiry',q.expiry,'net',a.net,'state',
 case when b.state in ('confirmed','completed') then b.state when q.expiry<=now() then 'expired'
 when exists(select from slots where booking_id=b.id and validity @> now()) then 'quote held' else 'quote sent' end,
 'reported',exists(select from payments where booking_id=b.id and status='reported'),
 'instructions',case when (b.state='confirmed' or q.expiry>now()) and b.state<>'completed' and a.net<q.total then v.instructions end)
 from quotes q join bookings b on b.id=q.booking_id join venues v on v.id=q.venue_id join accounts a on a.id=b.id
 where token_hash=h and q.status='current' and b.state<>'cancelled'
$$;
create function report_payment(h text,r text,amount int) returns text language plpgsql security definer set search_path=pg_catalog,venue as $$
declare q quotes; b bookings; flags text; receipt uuid;
begin
 select * into q from quotes where token_hash=h;
 if not found then return 'unavailable'; end if;
 select * into strict b from bookings where id=q.booking_id for update;
 select * into q from quotes where token_hash=h and status='current';
 if not found or b.state not in ('quoted','confirmed') then return 'unavailable'; end if;
 flags=concat_ws(', ',case when q.expiry<=clock_timestamp() and b.state<>'confirmed' then 'late' end,
 case when amount<q.deposit then 'partial' end);
 insert into payments(venue_id,booking_id,quote_id,ref,reported,flag) values(q.venue_id,b.id,q.id,r,amount,flags)
 on conflict (venue_id,ref) where status<>'rejected' do nothing returning id into receipt;
 if receipt is null then
 insert into history(venue_id,booking_id,action) values(q.venue_id,b.id,'Duplicate payment reference reported — review');
 return 'duplicate'; end if;
 insert into history(venue_id,booking_id,action,detail) values(q.venue_id,b.id,'Payment reported',flags);
 return 'reported';
end $$;
revoke all on all functions in schema venue from public;
grant execute on all functions in schema venue to venue_runtime;
reset search_path;
