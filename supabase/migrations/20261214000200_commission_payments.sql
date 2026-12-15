begin;
alter table public.financial_transactions
 add column cancelled_reason text,
 add column cancelled_at timestamptz,
 add column payment_note text,
 add column extra_budget_id uuid,
 add column extra_partner_id uuid,
 add column bonus boolean not null default false,
 add foreign key(user_id,extra_budget_id) references public.budgets(user_id,id),
 add foreign key(user_id,extra_partner_id) references public.partners(user_id,id),
 add constraint commission_links check(
   (extra_partner_id is null and extra_budget_id is null and not bonus)
   or (extra_partner_id is not null and extra_budget_id is not null and commission_id is null)
 );
create unique index one_primary_payment on public.financial_transactions(commission_id)
 where cancelled_at is null;
alter table public.financial_transactions drop constraint financial_transactions_commission_id_key;
create unique index one_extra_commission on public.financial_transactions(extra_budget_id, extra_partner_id)
 where cancelled_at is null and not bonus and extra_budget_id is not null;

create or replace function public.post_commission() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare q budgets%rowtype; g uuid; s uuid;
begin
 if tg_op='DELETE' then
   if coalesce(old.commission_id,old.extra_budget_id) is not null then raise exception 'Pagamento protegido'; end if;
   return old;
 end if;
 if tg_op='UPDATE' and (old.commission_id,old.extra_budget_id,old.extra_partner_id,old.bonus)
    is distinct from (new.commission_id,new.extra_budget_id,new.extra_partner_id,new.bonus)
 then raise exception 'Vínculo protegido'; end if;
 if tg_op='UPDATE' and old.cancelled_at is not null then raise exception 'Já cancelada'; end if;
 if new.cancelled_reason is not null then
   if tg_op<>'UPDATE' or coalesce(old.commission_id,old.extra_budget_id) is null or trim(new.cancelled_reason)='' then raise exception 'Cancelamento inválido'; end if;
   old.cancelled_reason:=trim(new.cancelled_reason);
   old.cancelled_at:=clock_timestamp();
   return old;
 end if;
 new.cancelled_at:=null;
 if coalesce(new.commission_id,new.extra_budget_id) is null then return new; end if;
 select * into q from budgets where id=coalesce(new.commission_id,new.extra_budget_id) and user_id=auth.uid() for update;
 if not found or q.status is distinct from 'aprovado' or not q.received or q.partner_id is null
 or new.amount<=0 or not new.settled or new.kind<>'despesa' or coalesce(trim(new.method),'')='' or new.occurred_on>current_date
 or (not new.bonus and new.extra_partner_id=q.partner_id)
 then raise exception 'Pagamento inválido'; end if;
 if tg_op='UPDATE' then
   new.category_id:=old.category_id;
   new.subcategory_id:=old.subcategory_id;
   return new;
 end if;
 if new.extra_partner_id is not null and not exists(select from partners where id=new.extra_partner_id and active and user_id=auth.uid())
 then raise exception 'Indicador inválido'; end if;
 perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
 select id into g from financial_categories where user_id=auth.uid() and name='Despesas comerciais' and kind='despesa' limit 1;
 if g is null then insert into financial_categories(name,kind) values('Despesas comerciais','despesa') returning id into g; end if;
 select id into s from financial_subcategories where user_id=auth.uid() and category_id=g and name='Comissões por indicação' limit 1;
 if s is null then insert into financial_subcategories(name,category_id) values('Comissões por indicação',g) returning id into s; end if;
 new.category_id:=g;
 new.subcategory_id:=s;
 return new;
end $$;

create policy insert_own_extra on public.financial_transactions for insert to authenticated
 with check(user_id=auth.uid() and extra_budget_id is not null and category_id is not null and subcategory_id is not null);
create or replace function public.guard_referral() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if (new.partner_id,new.rate,new.fixed,new.total,new.status,new.client_id) is distinct from
 (old.partner_id,old.rate,old.fixed,old.total,old.status,old.client_id) then
   if exists(select from financial_transactions where (commission_id=old.id or extra_budget_id=old.id) and cancelled_at is null) then raise exception 'Comissão já paga'; end if;
   new.received:=false;
 end if;
 return new;
end $$;
commit;
