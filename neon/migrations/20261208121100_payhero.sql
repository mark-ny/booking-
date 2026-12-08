-- PayHero attempts; provider success is a review record, not a verified receipt.
create table venue.payhero_attempts(
 id uuid primary key default gen_random_uuid(), venue_id uuid not null, booking_id uuid not null, quote_id uuid not null,
 amount int not null check(amount>0 and amount%100=0), provider_ref text unique, checkout_id text,
 state text not null default 'starting' check(state in ('starting','queued','unknown','failed','review')),
 receipt text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(venue_id,booking_id,quote_id) references venue.quotes(venue_id,booking_id,id)
);
alter table venue.payhero_attempts enable row level security;
create policy team_read on venue.payhero_attempts for select to venue_runtime using (venue.member_role(venue_id) is not null);
grant select on venue.payhero_attempts to venue_runtime;
create unique index payhero_open_attempt on venue.payhero_attempts(booking_id) where state in ('starting','queued','unknown');
CREATE OR REPLACE FUNCTION venue.payhero_callback_lookup(a uuid, allowed uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ select jsonb_build_object('id',id,'state',state,'reference',provider_ref,'checkout',checkout_id) from payhero_attempts where id=a and venue_id=allowed $function$;

CREATE OR REPLACE FUNCTION venue.payhero_latest(h text, allowed uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ select jsonb_build_object('id',p.id,'state',p.state) from payhero_attempts p join quotes q on q.booking_id=p.booking_id where q.token_hash=h and q.status='current' and p.venue_id=allowed order by p.created_at desc limit 1 $function$;

CREATE OR REPLACE FUNCTION venue.payhero_lookup(a uuid, h text, allowed uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ select jsonb_build_object('id',p.id,'state',p.state,'reference',p.provider_ref,'checkout',p.checkout_id) from payhero_attempts p join quotes q on q.booking_id=p.booking_id where p.id=a and p.venue_id=allowed and q.token_hash=h and q.status='current' $function$;

CREATE OR REPLACE FUNCTION venue.payhero_record(a uuid, r text, c text, s text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ update payhero_attempts set provider_ref=r,checkout_id=c,state=s,updated_at=now() where id=a and state='starting' and s in ('queued','unknown','failed') $function$;

CREATE OR REPLACE FUNCTION venue.payhero_result(a uuid, r text, outcome text, receipt_code text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$
declare p payhero_attempts; existing payments; bid uuid;
begin
 select booking_id into bid from payhero_attempts where id=a;
 if not found then return 'unavailable'; end if;
 perform 1 from bookings where id=bid for update;
 select * into p from payhero_attempts where id=a for update;
 if not found or p.provider_ref is distinct from r then return 'unavailable'; end if;
 if p.state in ('review','failed') then return p.state; end if;
 if outcome='FAILED' then update payhero_attempts set state='failed',updated_at=now() where id=a; return 'failed'; end if;
 if outcome<>'SUCCESS' or receipt_code is null or receipt_code !~ '^[A-Z0-9]{10}$' then return p.state; end if;
 select * into existing from payments where venue_id=p.venue_id and ref=receipt_code and status<>'rejected';
 if not found then
 insert into payments(venue_id,booking_id,quote_id,ref,reported,flag) values(p.venue_id,p.booking_id,p.quote_id,receipt_code,p.amount,'PayHero success; verify actual amount and date availability') on conflict (venue_id,ref) where status<>'rejected' do nothing;
 end if;
 update payhero_attempts set state='review',receipt=receipt_code,updated_at=now() where id=a;
 insert into history(venue_id,booking_id,action,detail) values(p.venue_id,p.booking_id,'PayHero payment returned success','Review actual amount, receipt ownership and date availability before confirming.');
 return 'review';
end $function$;

CREATE OR REPLACE FUNCTION venue.payhero_start(h text, allowed uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$
declare q quotes; b bookings; a payhero_attempts; due bigint;
begin
 select * into q from quotes where token_hash=h and status='current' and venue_id=allowed;
 if not found then return null; end if;
 select * into b from bookings where id=q.booking_id for update;
 select * into q from quotes where token_hash=h and status='current' and venue_id=allowed;
 if not found or b.state not in ('quoted','confirmed') or (b.state='quoted' and (q.expiry<=now() or not exists(select from slots where booking_id=b.id and kind='hold' and validity @> now()))) then return null; end if;
 if exists(select from venues where id=allowed and (not published or name ilike '%demo%')) then return null; end if;
 if exists(select from payments where booking_id=b.id and status='reported') then return null; end if;
 select * into a from payhero_attempts where booking_id=b.id and state in ('starting','queued','unknown');
 if found then return jsonb_build_object('id',a.id,'state',a.state,'fresh',false); end if;
 select greatest(0,case when net<q.deposit then q.deposit-net else q.total-net end) into due from accounts where id=b.id;
 if due<=0 or due%100<>0 or due>2000000000 then return null; end if;
 insert into payhero_attempts(venue_id,booking_id,quote_id,amount) values(q.venue_id,b.id,q.id,due) returning * into a;
 return jsonb_build_object('id',a.id,'amount',a.amount,'fresh',true,'state',a.state);
end $function$;

revoke all on function venue.payhero_start(text,uuid),venue.payhero_record(uuid,text,text,text),venue.payhero_lookup(uuid,text,uuid),venue.payhero_latest(text,uuid),venue.payhero_callback_lookup(uuid,uuid),venue.payhero_result(uuid,text,text,text) from public;
grant execute on function venue.payhero_start(text,uuid),venue.payhero_record(uuid,text,text,text),venue.payhero_lookup(uuid,text,uuid),venue.payhero_latest(text,uuid),venue.payhero_callback_lookup(uuid,uuid),venue.payhero_result(uuid,text,text,text) to venue_runtime;

create function venue.payhero_available(h text, allowed uuid) returns boolean language sql stable security definer set search_path=pg_catalog,venue as $$ select exists(select from quotes q join venues v on v.id=q.venue_id where q.token_hash=h and q.status='current' and q.venue_id=allowed and v.published and v.name not ilike '%demo%') $$;
revoke all on function venue.payhero_available(text,uuid) from public;
grant execute on function venue.payhero_available(text,uuid) to venue_runtime;
