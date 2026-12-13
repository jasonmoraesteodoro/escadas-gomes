begin;
create unique index materials_owner_key on public.materials(user_id,id);
create unique index stair_types_owner_key on public.stair_types(user_id,id);
create unique index stair_sizes_owner_key on public.stair_sizes(user_id,id);

create table public.material_groups (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 name text not null check (btrim(name) <> ''),
 description text not null default '',
 stair_type_id uuid,
 stair_size_id uuid,
 unique(user_id,id),
 foreign key(user_id,stair_type_id) references public.stair_types(user_id,id),
 foreign key(user_id,stair_size_id) references public.stair_sizes(user_id,id)
);
create unique index material_group_names on public.material_groups(user_id,lower(btrim(name)));
create table public.material_group_items (
 user_id uuid not null default auth.uid(),
 group_id uuid not null,
 material_id uuid not null,
 quantity numeric(12,2) not null check(quantity > 0 and quantity <> 'NaN'),
 primary key(group_id,material_id),
 foreign key(user_id,group_id) references public.material_groups(user_id,id) on delete cascade,
 foreign key(user_id,material_id) references public.materials(user_id,id)
);
create index group_materials_owner on public.material_group_items(user_id,material_id);
alter table public.material_groups enable row level security;
alter table public.material_group_items enable row level security;
create policy own_groups on public.material_groups for all to authenticated
 using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy own_group_items on public.material_group_items for all to authenticated
 using(user_id=auth.uid()) with check(user_id=auth.uid());
revoke all on public.material_groups,public.material_group_items from public,anon,authenticated;
grant select,insert,update,delete on public.material_groups,public.material_group_items to authenticated;

alter table public.budget_items add column default_quantity numeric(12,2),
 add column material_unit text, add column material_description text;

create function public.save_material_group(payload jsonb) returns uuid
language plpgsql security invoker set search_path = public, pg_temp as $$
declare gid uuid := (payload->>'id')::uuid;
begin
 if coalesce(jsonb_array_length(payload->'items'),0)=0 then raise exception 'Grupo vazio'; end if;
 if gid is null then
   insert into material_groups(name,description,stair_type_id,stair_size_id)
   values(btrim(payload->>'name'),coalesce(payload->>'description',''),(payload->>'stair_type_id')::uuid,(payload->>'stair_size_id')::uuid) returning id into gid;
 else
   update material_groups set name=btrim(payload->>'name'),description=coalesce(payload->>'description',''),
   stair_type_id=(payload->>'stair_type_id')::uuid,stair_size_id=(payload->>'stair_size_id')::uuid
   where id=gid and user_id=auth.uid();
   if not found then raise exception 'Grupo indisponível'; end if;
   delete from material_group_items where group_id=gid;
 end if;
 insert into material_group_items(group_id,material_id,quantity)
 select gid,x.material_id,x.quantity from jsonb_to_recordset(payload->'items') x(material_id uuid,quantity numeric);
 return gid;
end $$;

-- O orçamento guarda a composição aplicada, sem vínculo mutável com o grupo.
create function public.save_budget_composition(payload jsonb) returns uuid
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
 return bid;
end $$;
revoke execute on function public.save_material_group(jsonb), public.save_budget_composition(jsonb) from public,anon;
grant execute on function public.save_material_group(jsonb), public.save_budget_composition(jsonb) to authenticated;
commit;
