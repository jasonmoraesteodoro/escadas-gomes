import { useEffect, useState } from 'react';
import { usePreviewState } from './lib/preview';
import type { Partner } from './referrals';
import { supabase } from '@/lib/supabase';
export type Kind = 'receita' | 'despesa';
export type Group = { id: string; name: string; kind: Kind; in_dre: boolean };
export type Sub = { id: string; name: string; category_id: string };
export type Entry = {
  cancelled_reason?: string | null;
  cancelled_at?: string | null;
  payment_note?: string | null;
  extra_budget_id?: string | null;
  extra_partner_id?: string | null;
  bonus?: boolean;
  commission_id?: string | null;
  method?: string;
  id: string;
  description: string;
  kind: Kind;
  category_id: string | null;
  subcategory_id: string | null;
  amount: number;
  occurred_on: string;
  settled: boolean;
};
export type Data = {
  partners: Partner[];
  groups: Group[];
  subs: Sub[];
  entries: Entry[];
};
const empty: Data = { partners: [], groups: [], subs: [], entries: [] };
async function readAll(table: string, columns: string) {
  const rows: unknown[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order('id')
      .range(rows.length, rows.length + 499);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}
export function useLedger(owner?: string, demo?: Data) {
  const [data, set] = usePreviewState<Data>('ledger', demo || empty);
  const [error, report] = useState('');
  const [busy, wait] = useState(false);
  const [ready, loaded] = useState(!!demo);
  useEffect(() => {
    if (demo) return;
    let active = true;
    set(empty);
    loaded(false);
    report('');
    if (!owner) return;
    void Promise.all([
      readAll('financial_categories', 'id,name,kind,in_dre'),
      readAll('financial_subcategories', 'id,name,category_id'),
      readAll(
        'financial_transactions',
        'id,description,kind,category_id,subcategory_id,amount,occurred_on,settled,commission_id,method,extra_budget_id,extra_partner_id,bonus,cancelled_reason,cancelled_at,payment_note',
      ),
      readAll('partners', 'id,name,phone,role,pix,client_id,rate,fixed,active'),
    ])
      .then(([groups, subs, entries, partners]) => {
        if (active) {
          set({ groups, subs, entries, partners } as Data);
          loaded(true);
        }
      })
      .catch(() => {
        if (active)
          report(
            'Não foi possível carregar o financeiro. Confira a migração e a conexão.',
          );
      });
    return () => {
      active = false;
    };
  }, [owner, demo, set]);
  async function write<K extends keyof Data>(
    key: K,
    row: Data[K][number],
    remove = false,
  ) {
    if (busy || !ready) return false;
    if (
      remove &&
      key !== 'entries' &&
      (data.entries.some((t) =>
        key === 'groups'
          ? t.category_id === row.id
          : t.subcategory_id === row.id,
      ) ||
        (key === 'groups' && data.subs.some((x) => x.category_id === row.id)))
    ) {
      report(
        'Este cadastro tem vínculos. Reclassifique as movimentações e remova os subgrupos antes de excluir.',
      );
      return false;
    }
    if (
      remove &&
      !window.confirm(
        'Excluir “' + ('name' in row ? row.name : row.description) + '”?',
      )
    )
      return false;
    wait(true);
    report('');
    try {
      let saved = {
        ...row,
        id:
          row.id ||
          (crypto.randomUUID?.() ?? 'demo-' + Date.now() + Math.random()),
      };
      if (!demo) {
        const { id, ...payload } = row;
        const table = supabase.from(
          {
            partners: 'partners',
            entries: 'financial_transactions',
            groups: 'financial_categories',
            subs: 'financial_subcategories',
          }[key],
        );
        const { data: result, error } = await (
          remove
            ? table.delete().eq('id', id)
            : id
              ? table.update(payload).eq('id', id)
              : table.insert(payload)
        )
          .select()
          .single();
        if (error || !result) throw error;
        saved = result;
      }
      if (
        'kind' in saved &&
        'amount' in saved &&
        (saved.commission_id || saved.extra_budget_id)
      ) {
        if (
          demo &&
          saved.commission_id &&
          data.entries.some(
            (x) =>
              !x.cancelled_at &&
              x.id !== saved.id &&
              x.commission_id === saved.commission_id,
          )
        )
          throw Error();
        const group = {
          name: 'Despesas comerciais',
          id: saved.category_id || 'commission',
          kind: 'despesa' as const,
          in_dre: true,
        };
        const sub = {
          name: 'Comissões por indicação',
          id: saved.subcategory_id || 'referral',
          category_id: group.id,
        };
        saved.category_id = group.id;
        saved.subcategory_id = sub.id;
        set((old) => ({
          ...old,
          groups: old.groups.some((x) => x.id === group.id)
            ? old.groups
            : [...old.groups, group],
          subs: old.subs.some((x) => x.id === sub.id)
            ? old.subs
            : [...old.subs, sub],
        }));
      }
      set((old) => ({
        ...old,
        [key]: [
          ...old[key].filter((x) => x.id !== row.id),
          ...(remove ? [] : [saved]),
        ],
      }));
      return true;
    } catch {
      report('Falha ao gravar. Confira os vínculos e tente novamente.');
      return false;
    } finally {
      wait(false);
    }
  }
  async function copyCategory(
    source: string,
    name: string,
    children: boolean,
    in_dre: boolean,
  ) {
    if (busy || !ready) return false;
    wait(true);
    report('');
    try {
      const original = data.groups.find((g) => g.id === source);
      if (!original) return false;
      let group = { ...original, name, in_dre, id: crypto.randomUUID() };
      let subs = children
        ? data.subs
            .filter((x) => x.category_id === source)
            .map((x) => ({
              id: crypto.randomUUID(),
              name: x.name,
              category_id: group.id,
            }))
        : [];
      if (!demo) {
        const { data: result, error } = await supabase.rpc('copy_category', {
          source_id: source,
          new_name: name,
          with_children: children,
          include_dre: in_dre,
        });
        if (error || !result) throw error;
        group = result.group;
        subs = result.subs;
      }
      set((old) => ({
        ...old,
        groups: [...old.groups, group],
        subs: [...old.subs, ...subs],
      }));
      return true;
    } catch {
      report(
        'Não foi possível duplicar a categoria. Confira o nome e tente novamente.',
      );
      return false;
    } finally {
      wait(false);
    }
  }
  return {
    ...data,
    entries: data.entries.filter((x) => !x.cancelled_at),
    cancelled: data.entries.filter((x) => x.cancelled_at),
    copyCategory,
    isPaid: (id: string) =>
      data.entries.some(
        (t) =>
          !t.cancelled_at &&
          (t.commission_id === id || t.extra_budget_id === id),
      ),
    write,
    busy,
    error,
    report,
    ready,
  };
}
export type Ledger = ReturnType<typeof useLedger>;
