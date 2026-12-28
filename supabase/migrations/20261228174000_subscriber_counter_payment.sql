set local lock_timeout = '2s';
alter table public.dinner_registrations add constraint dinner_counter_subscriber_only
  check (not pay_at_dinner or (card is not null and meal = 'Non-veg'));
