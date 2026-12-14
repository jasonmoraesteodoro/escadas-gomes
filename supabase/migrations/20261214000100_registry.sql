begin;
create table public.inactive_records (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 record_id uuid not null,
 primary key(user_id,record_id)
);
alter table public.inactive_records enable row level security;
create policy own_inactive on public.inactive_records for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
revoke all on public.inactive_records from public,anon;
grant select,insert,delete on public.inactive_records to authenticated;
grant delete on public.partners to authenticated;

-- Keep legacy records intact while validating new and renamed records.
create function public.check_registry_duplicate() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare k text;
begin
 if tg_table_name='clients' then
   k:=regexp_replace(new.cpf_cnpj,'[^0-9]','','g');
   if k='' or (tg_op='UPDATE' and k=regexp_replace(old.cpf_cnpj,'[^0-9]','','g')) then return new; end if;
   perform pg_advisory_xact_lock(hashtext(new.user_id::text||k));
   if exists(select from clients where user_id=new.user_id and id<>new.id and regexp_replace(cpf_cnpj,'[^0-9]','','g')=k) then
    raise exception 'Documento já cadastrado' using errcode='23505';
   end if;
 else
   k:=lower(regexp_replace(trim(new.name),'[[:space:]]+',' ','g'));
   if tg_op='UPDATE' and new.name=old.name then return new; end if;
   perform pg_advisory_xact_lock(hashtext(new.user_id::text||k));
   if exists(select from materials where user_id=new.user_id and id<>new.id and lower(regexp_replace(trim(name),'[[:space:]]+',' ','g'))=k) then
    raise exception 'Material já cadastrado' using errcode='23505';
   end if;
 end if;
 return new;
end $$;
create trigger check_client_doc before insert or update of cpf_cnpj on public.clients for each row execute function public.check_registry_duplicate();
create trigger check_material_name before insert or update of name on public.materials for each row execute function public.check_registry_duplicate();

create function public.copy_category(source_id uuid,new_name text,with_children boolean,include_dre boolean) returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare g financial_categories%rowtype;
begin
 insert into financial_categories(name,kind,in_dre)
 select btrim(new_name),kind,include_dre from financial_categories where id=source_id and user_id=auth.uid() and length(btrim(new_name))>0 returning * into strict g;
 if with_children then
  insert into financial_subcategories(category_id,name)
  select g.id,name from financial_subcategories where category_id=source_id and user_id=auth.uid();
 end if;
 return jsonb_build_object('group',to_jsonb(g),'subs',coalesce((select jsonb_agg(to_jsonb(s)) from financial_subcategories s where category_id=g.id),'[]'::jsonb));
end $$;
revoke execute on function public.copy_category(uuid,text,boolean,boolean) from public,anon;
grant execute on function public.copy_category(uuid,text,boolean,boolean) to authenticated;
commit;
