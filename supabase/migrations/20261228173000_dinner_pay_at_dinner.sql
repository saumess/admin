-- Keep the existing fee calculation and historical rows. Bound lock waits during registration.
set local lock_timeout = '2s';
alter table public.dinner_registrations
  add column pay_at_dinner boolean not null default false,
  drop constraint dinner_registrations_check1,
  add constraint dinner_payment_evidence check (
    case
      when amount_inr = 0 then not pay_at_dinner and reference is null and receipt_path is null
      when pay_at_dinner then reference is null and receipt_path is null
      else reference is not null and receipt_path is not null
    end
  );
grant select (pay_at_dinner), insert (pay_at_dinner)
  on public.dinner_registrations to service_role;
notify pgrst, 'reload schema';
