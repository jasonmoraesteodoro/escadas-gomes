begin;
create table public.quote_preferences (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 validity_days integer not null default 15 check(validity_days between 1 and 3650)
);
alter table public.quote_preferences enable row level security;
create policy own_quote_preferences on public.quote_preferences for all to authenticated
 using(user_id=auth.uid()) with check(user_id=auth.uid());
revoke all on public.quote_preferences from public,anon,authenticated;
grant select,insert,update on public.quote_preferences to authenticated;
alter table public.budgets
 add column validity_days integer not null default 15 check(validity_days between 1 and 3650),
 add column same_address boolean not null default true,
 add column job_address jsonb check(jsonb_typeof(job_address)='object');
create or replace function public.save_budget_composition(payload jsonb) returns uuid
language plpgsql security invoker set search_path = public, pg_temp as $$
declare bid uuid := (payload->>'id')::uuid;
begin
 if jsonb_typeof(payload->'lines') is distinct from 'array' then raise exception 'Lista inválida'; end if;
 if bid is null then
   insert into budgets(client_id,stair_type_id,stair_size_id,total,quote_number)
   values((payload->>'client_id')::uuid,(payload->>'stair_type_id')::uuid,(payload->>'stair_size_id')::uuid,(payload->>'total')::numeric,0)
   returning id into bid;
 else
   update budgets set client_id=(payload->>'client_id')::uuid,stair_type_id=(payload->>'stair_type_id')::uuid,
   stair_size_id=(payload->>'stair_size_id')::uuid,total=(payload->>'total')::numeric
   where id=bid and user_id=auth.uid();
   if not found then raise exception 'Orçamento indisponível'; end if;
   delete from budget_items where budget_id=bid;
 end if;
 insert into budget_items(budget_id,material_id,material_name,quantity,unit_price,default_quantity,material_unit,material_description)
 select bid,x.* from jsonb_to_recordset(payload->'lines') x(material_id uuid,material_name text,quantity numeric,
 unit_price numeric,default_quantity numeric,material_unit text,material_description text);
 update budgets set validity_days=coalesce((payload->>'validity_days')::integer,validity_days),
 same_address=coalesce((payload->>'same_address')::boolean,same_address),
 job_address=coalesce(payload->'job_address',job_address) where id=bid and user_id=auth.uid();
 return bid;
end $$;
commit;
