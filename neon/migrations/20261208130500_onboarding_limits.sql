CREATE OR REPLACE FUNCTION venue.check_plan_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ declare lim int; existing int; p text; st text; ends date; begin if tg_table_name='members' then if exists(select from members where venue_id=new.venue_id and user_id=new.user_id) then return new; end if; end if; perform 1 from venues where id=new.venue_id for update; select plan,status,period_end into p,st,ends from subscriptions where venue_id=new.venue_id; if not found then return new; end if; if st not in ('active','trial') or ends<(now() at time zone 'Africa/Nairobi')::date then raise exception 'Subscription renewal required for new resources' using errcode='P0001'; end if; if tg_table_name='spaces' then lim=case p when 'starter' then 1 when 'professional' then 5 else 20 end; select count(*) into existing from spaces where venue_id=new.venue_id; elsif tg_table_name='members' then lim=case p when 'starter' then 2 when 'professional' then 10 else 30 end; select count(*) into existing from members where venue_id=new.venue_id; else lim=case p when 'starter' then 3 when 'professional' then 20 else 100 end; select count(*) into existing from packages where venue_id=new.venue_id; end if; if existing>=lim then raise exception 'Subscription resource limit reached' using errcode='P0001'; end if; return new; end $function$;

CREATE OR REPLACE FUNCTION venue.onboard_venue(s text, n text, owner_email text, loc text, description text, contact text, space_name text, capacity integer, package_name text, price integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ declare u uuid; v uuid; begin if not is_admin() then raise exception 'Access denied'; end if; select id into u from neon_auth."user" where lower(email)=lower(owner_email) and "emailVerified" and not coalesce(banned,false); if not found then raise exception 'Owner must verify their email'; end if; insert into venues(slug,name,location,description,contact,instructions,published) values(s,n,loc,description,contact,'',false) returning id into v; insert into members values(v,u,'owner'); insert into spaces(venue_id,name,capacity) values(v,space_name,capacity); insert into packages(venue_id,name,description,price) values(v,package_name,'Venue hire',price); insert into subscriptions(venue_id,plan,status,period_end) values(v,'starter','trial',(now() at time zone 'Africa/Nairobi')::date+14); insert into history(venue_id,action,actor) values(v,'Private venue onboarding completed',actor()); return v; end $function$;

CREATE OR REPLACE FUNCTION venue.plan_limits(v uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'venue'
AS $function$ select case when s.venue_id is null then jsonb_build_object('plan','pilot','status','unassigned','spaces',20,'staff',30,'packages',100,'advanced',true) else jsonb_build_object('plan',s.plan,'status',case when s.period_end<(now() at time zone 'Africa/Nairobi')::date then 'expired' else s.status end,'spaces',case s.plan when 'starter' then 1 when 'professional' then 5 else 20 end,'staff',case s.plan when 'starter' then 2 when 'professional' then 10 else 30 end,'packages',case s.plan when 'starter' then 3 when 'professional' then 20 else 100 end,'advanced',s.plan<>'starter' and s.status in ('trial','active') and s.period_end>=(now() at time zone 'Africa/Nairobi')::date) end from venues v0 left join subscriptions s on s.venue_id=v0.id where v0.id=v and member_role(v) is not null $function$;

create trigger subscription_space_cap before insert on venue.spaces for each row execute function venue.check_plan_capacity();
create trigger subscription_member_cap before insert on venue.members for each row execute function venue.check_plan_capacity();
create trigger subscription_package_cap before insert on venue.packages for each row execute function venue.check_plan_capacity();
revoke all on function venue.plan_limits(uuid),venue.check_plan_capacity(),venue.onboard_venue(text,text,text,text,text,text,text,int,text,int) from public;
grant execute on function venue.plan_limits(uuid),venue.onboard_venue(text,text,text,text,text,text,text,int,text,int) to venue_runtime;
