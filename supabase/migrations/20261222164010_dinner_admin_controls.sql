create unique index dinner_first_mail on public.dinner_mail_log(registration_id) where request_id is null;

create function public.dinner_admin_action(p_actor uuid,p_event text,p_action text,p_id uuid default null,p_request uuid default null,p_open boolean default null,p_provider text default null)
returns boolean language plpgsql security definer set search_path='' as $$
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
       and r.id=p_id and r.email=q.email and r.category=q.category and r.enrolment=q.enrolment;
     if not found then return false; end if;
   end if;
   insert into public.dinner_mail_log(registration_id,request_id,operator_id,provider_id) values(p_id,p_request,p_actor,p_provider);
   return true;
 end if;
 return false;
end $$;
revoke all on function public.dinner_admin_action(uuid,text,text,uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.dinner_admin_action(uuid,text,text,uuid,uuid,boolean,text) to service_role;
revoke insert(registration_id,request_id,operator_id,provider_id) on public.dinner_mail_log from service_role;
