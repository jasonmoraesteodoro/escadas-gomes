begin;
create unique index appointment_client_key on public.clients(user_id,id);
create unique index appointment_budget_key on public.budgets(user_id,id);
create table public.appointments (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 client_id uuid, budget_id uuid,
 foreign key(user_id,client_id) references public.clients(user_id,id),
 foreign key(user_id,budget_id) references public.budgets(user_id,id),
 kind smallint not null check(kind between 0 and 5),
 status smallint not null default 0 check(status between 0 and 5),
 first_day date not null, last_day date not null,
 starts time not null, ends time not null, all_day boolean not null default false,
 site jsonb not null default '{}' check(jsonb_typeof(site)='object'),
 notes text not null default '', reminder integer not null default 60 check(reminder between 0 and 525600),
 check(last_day>=first_day and (all_day or ends>starts)),
 check(kind=5 or client_id is not null)
);
create index appointments_period on public.appointments(user_id,first_day,last_day);
alter table public.appointments enable row level security;
create policy own_schedule on public.appointments for all to authenticated
 using(user_id=auth.uid()) with check(user_id=auth.uid() and
 (budget_id is null or exists(select 1 from public.budgets b where b.id=appointments.budget_id and b.client_id=appointments.client_id and b.user_id=auth.uid())));
revoke all on public.appointments from public,anon,authenticated;
grant select,insert,update,delete on public.appointments to authenticated;
commit;
