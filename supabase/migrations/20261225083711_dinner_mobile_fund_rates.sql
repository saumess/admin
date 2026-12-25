-- This event is still closed. Abort if any real data has arrived.
lock table public.dinner_events, public.dinner_registrations, public.dinner_resend_requests in access exclusive mode;
do $guard$
begin
 if not exists (select 1 from public.dinner_events where event='sau-2026-12-30' and not registration_open and not resend_requests_open and not scanning_open)
    or exists (select 1 from public.dinner_registrations)
    or exists (select 1 from public.dinner_resend_requests)
 then raise exception 'Dinner is active or already has submissions'; end if;
end $guard$;

drop index public.dinner_student_once;
drop index public.dinner_staff_once;
drop index public.dinner_pending_resend;
alter table public.dinner_registrations
 drop column enrolment, drop column amount_inr,
 add column mobile text not null check(mobile ~ '^[+][1-9][0-9]{7,14}$' and (mobile not like '+91%' or mobile ~ '^[+]91[6-9][0-9]{9}$'));
alter table public.dinner_registrations add column amount_inr integer generated always as (
 case when card is null then case when meal='Veg' then 80 else 150 end
      when meal='Veg' then 0 else 50 end
) stored;
alter table public.dinner_resend_requests
 drop column enrolment,
 add column mobile text not null check(mobile ~ '^[+][1-9][0-9]{7,14}$' and (mobile not like '+91%' or mobile ~ '^[+]91[6-9][0-9]{9}$'));
create unique index dinner_email_once on public.dinner_registrations(event,email) where status <> 'rejected';
create unique index dinner_pending_resend on public.dinner_resend_requests(event,email,category,mobile) where handled_at is null;
update public.dinner_events set upi='2581427620001972023@cnrb' where event='sau-2026-12-30';

CREATE OR REPLACE FUNCTION public.dinner_admin_action(p_actor uuid, p_event text, p_action text, p_id uuid DEFAULT NULL::uuid, p_request uuid DEFAULT NULL::uuid, p_open boolean DEFAULT NULL::boolean, p_provider text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not exists(select 1 from public.dinner_operators where user_id=p_actor and active and role='admin') then return false; end if;
 if p_action in ('registration','resends','scanning') and p_open is not null then
   update public.dinner_events set
    registration_open=case when p_action='registration' then p_open else registration_open end,
    resend_requests_open=case when p_action='resends' then p_open else resend_requests_open end,
    scanning_open=case when p_action='scanning' then p_open else scanning_open end
    where event=p_event and (p_action<>'registration' or not p_open or upi is not null);
   return found;
 elsif p_action='dismiss' then
   update public.dinner_resend_requests set handled_by=p_actor,handled_at=now()
   where event=p_event and id=p_request and handled_at is null;
   return found;
 elsif p_action='log' and p_provider is not null then
   if not exists(select 1 from public.dinner_registrations where event=p_event and id=p_id and status='approved') then return false; end if;
   if p_request is not null then
     update public.dinner_resend_requests q set handled_by=p_actor,handled_at=now()
     from public.dinner_registrations r
     where q.id=p_request and q.event=p_event and q.handled_at is null
       and r.id=p_id and r.email=q.email and r.category=q.category and r.mobile=q.mobile;
     if not found then return false; end if;
   end if;
   insert into public.dinner_mail_log(registration_id,request_id,operator_id,provider_id) values(p_id,p_request,p_actor,p_provider);
   return true;
 end if;
 return false;
end $function$;
notify pgrst,'reload schema';
