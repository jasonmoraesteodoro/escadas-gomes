begin;
-- Mantém o efeito dos lançamentos antigos no saldo.
alter table public.financial_transactions add column settled boolean not null default true;
alter table public.financial_categories add column in_dre boolean not null default true;
create unique index fin_group_owner_kind on public.financial_categories(user_id,id,kind);
create unique index fin_sub_owner_group on public.financial_subcategories(user_id,category_id,id);
-- Registros antigos ficam intactos. Novas gravações exigem vínculos coerentes.
alter table public.financial_transactions
 add constraint fin_valid_group foreign key(user_id,category_id,kind) references public.financial_categories(user_id,id,kind) on delete restrict not valid,
 add constraint fin_valid_sub foreign key(user_id,category_id,subcategory_id) references public.financial_subcategories(user_id,category_id,id) on delete restrict not valid,
 add constraint fin_sub_requires_parent check(subcategory_id is null or category_id is not null) not valid;
create index fin_by_group on public.financial_transactions(user_id,category_id,subcategory_id);
commit;
