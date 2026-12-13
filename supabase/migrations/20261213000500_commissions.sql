begin;
create unique index commission_client_owner on public.clients(user_id,id);
create table public.partners(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 name text not null check(length(trim(name))>0),
 role text not null, phone text, pix text, active boolean not null default true,
 client_id uuid, fixed boolean not null, rate numeric(12,2) not null check(rate>=0 and (fixed or rate<=100)),
 unique(user_id,id), unique(user_id,client_id),
 foreign key(user_id,client_id) references public.clients(user_id,id)
);
alter table public.partners enable row level security;
revoke all on public.partners from public,anon,authenticated;
grant select,insert,update on public.partners to authenticated;
create policy own_partners on public.partners for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

alter table public.budgets
 add column partner_id uuid,
 add column fixed boolean not null default false,
 add column rate numeric(12,2) not null default 0,
 add column received boolean not null default false,
 add foreign key(user_id,partner_id) references public.partners(user_id,id),
 add constraint valid_commission check(partner_id is null or (rate>0 and rate<=case when fixed then total else 100 end)),
 add unique(user_id,id);
alter table public.financial_transactions
 add column commission_id uuid unique,
 add column method text,
 add foreign key(user_id,commission_id) references public.budgets(user_id,id);

create function public.save_referred_budget(payload jsonb) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare bid uuid;
begin
 bid:=save_budget_composition(payload);
 update budgets set partner_id=(payload->>'partner_id')::uuid,
 fixed=coalesce((payload->>'fixed')::boolean,false),rate=coalesce((payload->>'rate')::numeric,0)
 where id=bid and user_id=auth.uid();
 return bid;
end $$;
grant execute on function public.save_referred_budget(jsonb) to authenticated;

create function public.guard_referral() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if (new.partner_id,new.rate,new.fixed,new.total,new.status,new.client_id) is distinct from
 (old.partner_id,old.rate,old.fixed,old.total,old.status,old.client_id) then
   if exists(select from financial_transactions where commission_id=old.id) then raise exception 'Comissão já paga'; end if;
   new.received:=false;
 end if;
 return new;
end $$;
create trigger guard_referral before update on public.budgets for each row execute function public.guard_referral();

-- Uma única despesa liquidada por proposta. A classificação é criada na mesma transação.
create function public.post_commission() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare q budgets%rowtype; g uuid; s uuid;
begin
 if tg_op<>'INSERT' and old.commission_id is not null then raise exception 'Pagamento protegido'; end if;
 if tg_op='DELETE' then return old; end if;
 if new.commission_id is null then return new; end if;
 select * into q from budgets where id=new.commission_id and user_id=auth.uid() for update;
 if not found or q.status<>'aprovado' or not q.received or q.partner_id is null or
 new.amount<>(case when q.fixed then q.rate else round(q.total*q.rate/100,2) end)
 or not new.settled or new.kind<>'despesa' or coalesce(new.method,'')='' or new.occurred_on>current_date then
 raise exception 'Pagamento inválido'; end if;
 perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
 select id into g from financial_categories where user_id=auth.uid() and name='Despesas comerciais' and kind='despesa' limit 1;
 if g is null then insert into financial_categories(name,kind) values('Despesas comerciais','despesa') returning id into g; end if;
 select id into s from financial_subcategories where user_id=auth.uid() and category_id=g and name='Comissões por indicação' limit 1;
 if s is null then insert into financial_subcategories(name,category_id) values('Comissões por indicação',g) returning id into s; end if;
 new.category_id:=g;
 new.subcategory_id:=s;
 return new;
end $$;
create trigger post_commission before insert or update or delete on public.financial_transactions for each row execute function public.post_commission();
-- A classificação criada no gatilho só fica visível após o INSERT. As chaves compostas validam o proprietário do grupo, subgrupo e orçamento.
create policy insert_own_commission on public.financial_transactions for insert to authenticated
 with check(user_id=auth.uid() and commission_id is not null and category_id is not null and subcategory_id is not null);
commit;
