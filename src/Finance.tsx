import { Commissions, type Partner } from './Commissions';
import { useEffect, useState, Fragment } from 'react';
import {
  Plus,
  Copy,
  Eye,
  Pencil,
  Trash2,
  ChevronRight,
  ChevronDown,
  Download,
  X,
  Printer,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
type Kind = 'receita' | 'despesa';
type Group = { id: string; name: string; kind: Kind; in_dre: boolean };
type Sub = { id: string; name: string; category_id: string };
type Entry = {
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
const monthNames = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];
const period = (e: Entry) => Number(e.occurred_on.slice(5, 7)) - 1;
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(
    new Date(),
  );
const fmt = (n: number) =>
  (n / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (s: string) => s.split('-').reverse().join('/');
const cents = (e: Entry) => Math.round(Number(e.amount) * 100);
const sum = (rows: Entry[], kind?: Kind) =>
  rows.reduce(
    (n, e) =>
      kind && e.kind !== kind
        ? n
        : n + cents(e) * (!kind && e.kind === 'despesa' ? -1 : 1),
    0,
  );
const status = (t: Entry) =>
  t.settled
    ? t.kind === 'receita'
      ? 'Recebido'
      : 'Pago'
    : t.occurred_on < today()
      ? 'Atrasado'
      : t.kind === 'receita'
        ? 'A receber'
        : 'A pagar';
const kinds: Kind[] = ['receita', 'despesa'];
const label = (k: Kind) => (k === 'receita' ? 'Receitas' : 'Despesas');
const groupName = (g: Group[], id: string | null) =>
  g.find((x) => x.id === id)?.name || 'Sem grupo';
const subName = (g: Sub[], id: string | null) =>
  g.find((x) => x.id === id)?.name || 'Sem subgrupo';
const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'pt-BR');
type Data = {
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
  const [data, set] = useState<Data>(demo || empty);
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
        'id,description,kind,category_id,subcategory_id,amount,occurred_on,settled,commission_id,method',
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
  }, [owner, demo]);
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
    if (remove && !window.confirm('Excluir este registro definitivamente?'))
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
      if ('commission_id' in saved && saved.commission_id) {
        if (data.entries.some((x) => x.commission_id === saved.commission_id))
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
  return {
    ...data,
    isPaid: (id: string) => data.entries.some((t) => t.commission_id === id),
    write,
    busy,
    error,
    report,
    ready,
  };
}
type Ledger = ReturnType<typeof useLedger>;
function Popup({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="modal-backdrop">
      <div role="dialog" aria-label={title} className="modal-card fin-popup">
        <div className="modal-header">
          <h2>{title}</h2>
          <button aria-label="Fechar" className="icon-button" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function Actions({ edit, remove }: { edit: () => void; remove: () => void }) {
  return (
    <div className="fin-actions">
      <button title="Editar" onClick={edit}>
        <Pencil />
      </button>
      <button title="Excluir" onClick={remove}>
        <Trash2 />
      </button>
    </div>
  );
}
export function Groups({ f }: { f: Ledger }) {
  const [kind, pick] = useState<Kind>('receita');
  const [draft, edit] = useState<Group | Sub | null>(null);
  const [warning, warn] = useState('');
  function start(x: Group | Sub | null) {
    if (!f.busy) {
      warn('');
      f.report('');
      edit(x);
    }
  }
  const list = f.groups.filter((g) => g.kind === kind).sort(byName);
  return (
    <div className="fin">
      <div className="fin-head">
        <h2>Categorias financeiras</h2>
        <button
          disabled={!f.ready}
          className="primary-button"
          onClick={() => start({ id: '', name: '', kind, in_dre: true })}
        >
          <Plus size={16} />
          Novo grupo
        </button>
      </div>
      <div className="kit-tabs">
        {kinds.map((k) => (
          <button key={k} aria-pressed={kind === k} onClick={() => pick(k)}>
            {label(k)}
          </button>
        ))}
      </div>
      {!draft && f.error && <p role="alert">{f.error}</p>}
      {!list.length && f.ready && <p>Nenhum grupo cadastrado.</p>}
      {list.map((g) => (
        <section className="fin-group" key={g.id}>
          <div className="fin-head">
            <strong>
              {g.name} {!g.in_dre && ' · Fora da DRE'}
            </strong>
            <Actions
              edit={() => start(g)}
              remove={() => void f.write('groups', g, true)}
            />
          </div>
          {f.subs
            .filter((x) => x.category_id === g.id)
            .sort(byName)
            .map((x) => (
              <div className="fin-head fin-child" key={x.id}>
                {x.name}
                <Actions
                  edit={() => start(x)}
                  remove={() => void f.write('subs', x, true)}
                />
              </div>
            ))}
          <button
            className="text-button"
            onClick={() => start({ id: '', category_id: g.id, name: '' })}
          >
            + Novo subgrupo
          </button>
        </section>
      ))}
      {draft && (
        <Popup
          title={
            (draft.id ? 'Editar ' : 'Novo ') +
            ('kind' in draft ? 'grupo' : 'subgrupo')
          }
          close={() => start(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const name = draft.name.trim();
              const peers =
                'kind' in draft
                  ? list
                  : f.subs.filter((x) => x.category_id === draft.category_id);
              if (
                !name ||
                peers.some(
                  (x) =>
                    x.id !== draft.id &&
                    x.name.toLowerCase() === name.toLowerCase(),
                )
              ) {
                warn('Informe um nome único.');
                return;
              }
              if (
                await f.write('kind' in draft ? 'groups' : 'subs', {
                  ...draft,
                  name,
                })
              )
                edit(null);
            }}
          >
            <p>
              {'kind' in draft
                ? label(kind)
                : groupName(f.groups, draft.category_id)}
            </p>
            <label>
              Nome
              <input
                required
                autoFocus
                value={draft.name}
                onChange={(e) => edit({ ...draft, name: e.target.value })}
              />
            </label>
            {'kind' in draft && (
              <>
                <label className="site-switch">
                  <input
                    type="checkbox"
                    checked={draft.in_dre}
                    onChange={(e) =>
                      edit({ ...draft, in_dre: e.target.checked })
                    }
                  />
                  Incluir na DRE gerencial
                </label>
                <small>
                  Desmarque para transferências, aportes ou empréstimos. Vale
                  para todo o histórico do grupo.
                </small>
              </>
            )}
            {(warning || f.error) && <p role="alert">{warning || f.error}</p>}
            <button className="primary-button" disabled={f.busy}>
              Salvar
            </button>
          </form>
        </Popup>
      )}
    </div>
  );
}
function EntryForm({
  f,
  initial,
  close,
  copy,
  done,
}: {
  f: Ledger;
  initial: Entry;
  close: () => void;
  copy: boolean;
  done: (row: Entry) => void;
}) {
  const [t, update] = useState(initial);
  const patch = (p: Partial<Entry>) => update({ ...t, ...p });
  const groups = f.groups.filter((g) => g.kind === t.kind).sort(byName);
  const subs = f.subs
    .filter((x) => x.category_id === t.category_id)
    .sort(byName);
  return (
    <Popup
      title={
        copy
          ? 'Duplicar movimentação'
          : t.id
            ? 'Editar movimentação'
            : 'Nova movimentação'
      }
      close={close}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!t.description.trim()) {
            f.report('Informe a descrição.');
            return;
          }
          if (
            await f.write('entries', {
              ...t,
              description: t.description.trim(),
            })
          )
            done(t);
        }}
      >
        <div className="person-toggle">
          {kinds.map((k) => (
            <button
              type="button"
              key={k}
              className={k === t.kind ? 'active' : ''}
              onClick={() => {
                if (k !== t.kind)
                  patch({ kind: k, category_id: null, subcategory_id: null });
              }}
            >
              {k === 'receita' ? 'Receita' : 'Despesa'}
            </button>
          ))}
        </div>
        <div className="form-grid">
          <label className="wide">
            Descrição
            <input
              required
              value={t.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </label>
          <label>
            Grupo
            <select
              required
              value={t.category_id || ''}
              onChange={(e) =>
                patch({
                  category_id: e.target.value || null,
                  subcategory_id: null,
                })
              }
            >
              <option value="">Selecione o grupo</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Subgrupo
            <select
              disabled={!subs.length}
              value={t.subcategory_id || ''}
              onChange={(e) =>
                patch({ subcategory_id: e.target.value || null })
              }
            >
              <option value="">Sem subgrupo</option>
              {subs.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Valor (R$)
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={t.amount || ''}
              onChange={(e) => patch({ amount: Number(e.target.value) })}
            />
          </label>
          <label>
            Status
            <select
              value={t.settled ? 'yes' : 'no'}
              onChange={(e) => patch({ settled: e.target.value === 'yes' })}
            >
              <option value="yes">
                {t.kind === 'receita' ? 'Recebido' : 'Pago'}
              </option>
              <option value="no">
                {t.kind === 'receita' ? 'A receber' : 'A pagar'}
              </option>
            </select>
          </label>
          <label className="wide">
            {t.settled ? 'Data da movimentação' : 'Vencimento'}
            <input
              type="date"
              required
              value={t.occurred_on}
              onChange={(e) => patch({ occurred_on: e.target.value })}
            />
          </label>
        </div>
        {!groups.length && (
          <p>
            Cadastre um grupo em Configurações → Categorias → {label(t.kind)}.
          </p>
        )}
        {f.error && <p role="alert">{f.error}</p>}
        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={close}>
            Cancelar
          </button>
          <button
            disabled={f.busy || !groups.length}
            className="primary-button"
          >
            {copy ? 'Salvar cópia' : 'Salvar movimentação'}
          </button>
        </div>
      </form>
    </Popup>
  );
}
type Report = { rows: Entry[]; f: Ledger; cols: number[] };
const sign = (v: number) => (v < 0 ? 'minus' : v > 0 ? 'plus' : '');
function Matrix({ rows, f, cols, dre = false }: { dre?: boolean } & Report) {
  const [open, toggle] = useState<string[]>([]);
  const [sort, order] = useState('name');
  const [asc, direction] = useState(true);
  const bucket = (t: Entry) => t.kind + '-' + (t.category_id || '');
  const keys = Array.from(new Set(rows.map(bucket)));
  const expanded = keys.length > 0 && keys.every((k) => open.includes(k));
  function line(
    key: string,
    title: React.ReactNode,
    data: Entry[],
    style = '',
    factor = 1,
  ) {
    const val = (n: number) => (
      <span className={sign(n)}>{n ? fmt(n) : '–'}</span>
    );
    return (
      <tr key={key} className={style}>
        <th scope="row">{title}</th>
        {cols.map((i) => (
          <td key={i}>
            {val(sum(data.filter((t) => period(t) === i)) * factor)}
          </td>
        ))}
        <td>
          <b>{val(sum(data) * factor)}</b>
        </td>
      </tr>
    );
  }
  function sortBy(key: string) {
    direction(sort === key ? !asc : key === 'name');
    order(key);
  }
  return (
    <section className="fin-box">
      <div className="fin-head">
        <h2>
          {dre
            ? 'DRE gerencial · Regime de caixa'
            : 'Resumo por categoria e mês'}
        </h2>
        <div className="kit-actions">
          {['name', 'total'].map((k) => (
            <button key={k} className="text-button" onClick={() => sortBy(k)}>
              {k === 'name' ? 'Nome' : 'Total'}{' '}
              {sort === k ? (asc ? '↑' : '↓') : '↕'}
            </button>
          ))}
          <button
            className="outline-button small"
            onClick={() => toggle(expanded ? [] : keys)}
          >
            {expanded ? 'Recolher tudo' : 'Expandir tudo'}
          </button>
        </div>
      </div>
      {dre && (
        <p>
          Somente recebimentos e pagamentos dos grupos incluídos na DRE. Os
          filtros também afetam o resultado.
        </p>
      )}
      <div className="fin-scroll">
        <table>
          <thead>
            <tr>
              <th>Grupos e subgrupos</th>
              {cols.map((i) => (
                <th key={i}>{monthNames[i].slice(0, 3)}</th>
              ))}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {kinds.map((kind) => {
              const part = rows.filter((t) => t.kind === kind);
              const groups = Array.from(
                new Set(part.map((t) => t.category_id)),
              ).map((id) => ({
                id,
                name: groupName(f.groups, id),
                data: part.filter((t) => t.category_id === id),
              }));
              groups.sort(
                (a, b) =>
                  (asc ? 1 : -1) *
                  (sort === 'name'
                    ? byName(a, b)
                    : Math.abs(sum(a.data)) - Math.abs(sum(b.data))),
              );
              return (
                <Fragment key={kind}>
                  {line(kind, label(kind), part, 'fin-subtotal')}
                  {groups.map((g) => {
                    const key = bucket(g.data[0]),
                      show = open.includes(key);
                    const children = Array.from(
                      new Set(g.data.map((t) => t.subcategory_id)),
                    );
                    return (
                      <Fragment key={key}>
                        {line(
                          key,
                          <button
                            aria-expanded={show}
                            onClick={() =>
                              toggle(
                                show
                                  ? open.filter((k) => k !== key)
                                  : [...open, key],
                              )
                            }
                          >
                            {show ? <ChevronDown /> : <ChevronRight />}
                            {g.name}
                          </button>,
                          g.data,
                        )}
                        {show &&
                          children.map((id) =>
                            line(
                              id || 'none',
                              subName(f.subs, id),
                              g.data.filter((t) => t.subcategory_id === id),
                              'fin-indent',
                            ),
                          )}
                      </Fragment>
                    );
                  })}
                </Fragment>
              );
            })}
            {line(
              'result',
              dre ? 'Resultado gerencial' : 'Saldo do período',
              rows,
              'fin-total',
            )}
            {dre && (
              <tr>
                <th>Margem sobre receitas</th>
                {[...cols, -1].map((i) => {
                  const part = rows.filter((t) => i === -1 || period(t) === i),
                    revenue = sum(part, 'receita');
                  return (
                    <td key={i}>
                      {revenue
                        ? (sum(part) / revenue).toLocaleString('pt-BR', {
                            style: 'percent',
                            maximumFractionDigits: 1,
                          })
                        : '–'}
                    </td>
                  );
                })}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>Sem lançamentos para os filtros selecionados.</p>}
    </section>
  );
}
function Charts({ rows, f, cols, year }: Report & { year: string }) {
  const [focus, select] = useState(cols[0]);
  const data = cols.map((i) => {
    const part = rows.filter((t) => period(t) === i);
    return {
      i,
      receita: sum(part, 'receita'),
      despesa: sum(part, 'despesa'),
      balance: sum(part),
    };
  });
  const max = Math.max(1, ...data.flatMap((m) => [m.receita, m.despesa]));
  const chosen = data.find((m) => m.i === focus) || data[0];
  return (
    <>
      <section className="fin-box">
        <div className="fin-head">
          <h2>Receitas e despesas (R$) · {year}</h2>
          <span className="fin-legend">
            <b className="plus">● Receitas</b>　
            <b className="minus">● Despesas</b>
          </span>
        </div>
        <div className="fin-scroll">
          <div className="fin-bars">
            {data.map((m) => (
              <button
                key={m.i}
                aria-pressed={m === chosen}
                onClick={() => select(m.i)}
                title={
                  monthNames[m.i] +
                  ' · ' +
                  fmt(m.receita) +
                  ' / ' +
                  fmt(m.despesa)
                }
              >
                <span>
                  {kinds.map((k) => (
                    <i
                      key={k}
                      style={{
                        height: (m[k] / max) * 100 + '%',
                        background: k === 'receita' ? '#088264' : '#d74a4f',
                      }}
                    />
                  ))}
                </span>
                {monthNames[m.i].slice(0, 3)}
                {kinds.map((k) => (
                  <b key={k} className={k === 'receita' ? 'plus' : 'minus'}>
                    {(m[k] / 100).toLocaleString('pt-BR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </b>
                ))}
              </button>
            ))}
          </div>
        </div>
        <div className="fin-head fin-read">
          <strong>{monthNames[chosen.i]}</strong>
          <span className="plus">Receitas {fmt(chosen.receita)}</span>
          <span className="minus">Despesas {fmt(chosen.despesa)}</span>
          <strong>Saldo {fmt(chosen.balance)}</strong>
        </div>
      </section>
      <div className="fin-split">
        {kinds.map((k) => {
          const set = rows.filter((t) => t.kind === k);
          const rank = Array.from(new Set(set.map((t) => t.category_id)))
            .map((id) => ({
              id,
              value: sum(
                set.filter((x) => x.category_id === id),
                k,
              ),
            }))
            .sort((a, b) => b.value - a.value);
          return (
            <section key={k} className="fin-box">
              <h2>{label(k)} por grupo</h2>
              {!rank.length && <p>Sem lançamentos.</p>}
              {rank.map((g) => (
                <div className="fin-rank" key={g.id || 'none'}>
                  <div className="fin-head">
                    {groupName(f.groups, g.id)}
                    <b>{fmt(g.value)}</b>
                  </div>
                  <div>
                    <i
                      style={{
                        width: (g.value / (sum(set, k) || 1)) * 100 + '%',
                        background: k === 'receita' ? '#088264' : '#d74a4f',
                      }}
                    />
                  </div>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
function download(rows: Entry[], f: Ledger, year: string) {
  const quote = (v: string) =>
    '"' + (/^[\s]*[=+@-]/.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"';
  const data = [
    ['Data', 'Descrição', 'Tipo', 'Grupo', 'Subgrupo', 'Status', 'Valor (R$)'],
    ...rows.map((t) => [
      date(t.occurred_on),
      t.description,
      t.kind,
      groupName(f.groups, t.category_id),
      subName(f.subs, t.subcategory_id),
      status(t),
      Number(t.amount).toFixed(2).replace('.', ','),
    ]),
  ];
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob(
      ['\ufeff' + data.map((row) => row.map(quote).join(';')).join('\r\n')],
      { type: 'text/csv;charset=utf-8' },
    ),
  );
  link.download = 'Escadas-Gomes-' + year + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
export function Finance({ f, demo }: { f: Ledger; demo: boolean }) {
  const [tab, view] = useState('Visão mensal');
  const [year, setYear] = useState(today().slice(0, 4)),
    [month, setMonth] = useState(''),
    [kind, type] = useState(''),
    [group, choose] = useState(''),
    [sub, child] = useState(''),
    [search, find] = useState(''),
    [basis, scope] = useState('done');
  const [draft, edit] = useState<Entry | null>(null),
    [copy, duplicate] = useState(false),
    [detail, see] = useState<Entry | null>(null);
  const [sort, order] = useState('Data'),
    [asc, dir] = useState(false);
  const [note, notify] = useState('');
  const years = Array.from(
    new Set([
      today().slice(0, 4),
      ...f.entries.map((t) => t.occurred_on.slice(0, 4)),
    ]),
  )
    .sort()
    .reverse();
  const cols = month === '' ? monthNames.map((_, i) => i) : [+month];
  const groups = f.groups.filter((g) => !kind || g.kind === kind).sort(byName);
  const subs = f.subs.filter((x) => x.category_id === group).sort(byName);
  const dre = tab === 'DRE';
  const include = (t: Entry) =>
    f.groups.find((g) => g.id === t.category_id)?.in_dre !== false;
  const filtered = f.entries.filter(
    (t) =>
      cols.includes(period(t)) &&
      (!kind || kind === t.kind) &&
      (!group || group === (t.category_id || 'none')) &&
      (!sub || sub === (t.subcategory_id || 'none')) &&
      t.description.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const matches = (t: Entry) =>
    dre
      ? t.settled && include(t)
      : basis === 'all' || (basis === 'done' ? t.settled : !t.settled);
  const within = filtered.filter((t) => t.occurred_on.startsWith(year));
  const rows = within.filter(matches);
  const excluded = within.filter((t) => t.settled && !include(t));
  const labelGroup = (t: Entry) => groupName(f.groups, t.category_id);
  const ordered = [...rows].sort(
    (a, b) =>
      (asc ? 1 : -1) *
      (sort === 'Valor'
        ? a.amount - b.amount
        : sort === 'Grupo'
          ? labelGroup(a).localeCompare(labelGroup(b))
          : sort === 'Descrição'
            ? a.description.localeCompare(b.description)
            : a.occurred_on.localeCompare(b.occurred_on)),
  );
  function start(t?: Entry, isCopy = false) {
    notify('');
    f.report('');
    duplicate(isCopy);
    edit(
      t
        ? { ...t, id: isCopy ? '' : t.id }
        : {
            id: '',
            kind: kind === 'despesa' ? 'despesa' : 'receita',
            category_id: null,
            subcategory_id: null,
            description: '',
            amount: 0,
            occurred_on: today(),
            settled: basis !== 'pending',
          },
    );
  }
  function reset() {
    setMonth('');
    type('');
    choose('');
    child('');
    find('');
    scope('done');
    setYear(today().slice(0, 4));
  }
  function done(t: Entry) {
    edit(null);
    reset();
    setYear(t.occurred_on.slice(0, 4));
    scope(t.settled ? 'done' : 'pending');
    view('Visão mensal');
    notify(copy ? 'Cópia salva.' : 'Movimentação salva.');
  }
  const amount = sum(rows);
  return (
    <div className="fin">
      <div className="page-intro">
        <div>
          <p className="eyebrow">Gestão</p>
          <h1>Financeiro</h1>
        </div>
        <button
          className="primary-button"
          disabled={!f.ready}
          onClick={() => start()}
        >
          <Plus size={16} /> Nova movimentação
        </button>
      </div>
      <div className="fin-head fin-tools">
        <div className="ag-tabs">
          {['Visão mensal', 'Visão gerencial', 'DRE', 'Comissões'].map((k) => (
            <button
              key={k}
              aria-pressed={tab === k}
              onClick={() => {
                view(k);
                notify('');
              }}
            >
              {k}
            </button>
          ))}
        </div>
        {tab !== 'Comissões' && (
          <div className="kit-actions">
            <button
              className="outline-button small"
              disabled={!rows.length}
              onClick={() => download(rows, f, year)}
            >
              <Download size={14} /> CSV
            </button>
            {dre && (
              <button
                className="outline-button small"
                onClick={() => window.print()}
              >
                <Printer size={15} /> Imprimir / PDF
              </button>
            )}
          </div>
        )}
      </div>
      {demo && <small className="fin-demo">Dados fictícios para teste</small>}
      {!draft && f.error && <p role="alert">{f.error}</p>}
      {note && <p role="status">{note}</p>}
      {!f.ready ? (
        !f.error && <p>Carregando movimentações…</p>
      ) : tab === 'Comissões' ? (
        <Commissions />
      ) : (
        <>
          <section className="fin-box fin-filters">
            <div className="fin-head">
              <h2>Filtros</h2>
              <button className="text-button" onClick={reset}>
                Limpar filtros
              </button>
            </div>
            <div className="fin-fields">
              <label>
                Ano
                <select value={year} onChange={(e) => setYear(e.target.value)}>
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </label>
              <label>
                Mês
                <select
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                >
                  <option value="">Todos os meses</option>
                  {monthNames.map((n, i) => (
                    <option key={n} value={i}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Tipo
                <select
                  value={kind}
                  onChange={(e) => {
                    type(e.target.value);
                    choose('');
                    child('');
                  }}
                >
                  <option value="">Todos</option>
                  <option value="receita">Receitas</option>
                  <option value="despesa">Despesas</option>
                </select>
              </label>
              <label>
                Grupo
                <select
                  value={group}
                  onChange={(e) => {
                    choose(e.target.value);
                    child('');
                  }}
                >
                  <option value="">Todos os grupos</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} · {g.kind}
                    </option>
                  ))}
                  <option value="none">Sem grupo</option>
                </select>
              </label>
              <label>
                Subgrupo
                <select
                  disabled={!group}
                  value={sub}
                  onChange={(e) => child(e.target.value)}
                >
                  <option value="">Todos os subgrupos</option>
                  {subs.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                  <option value="none">Sem subgrupo</option>
                </select>
              </label>
              {!dre && (
                <label>
                  Situação
                  <select value={basis} onChange={(e) => scope(e.target.value)}>
                    <option value="done">Realizado</option>
                    <option value="pending">Pendente</option>
                    <option value="all">Tudo + previstos</option>
                  </select>
                </label>
              )}
              <label>
                Descrição
                <input
                  placeholder="Pesquisar…"
                  value={search}
                  onChange={(e) => find(e.target.value)}
                />
              </label>
            </div>
          </section>
          <div className="fin-print">
            Escadas Gomes · {month ? monthNames[+month] + ' ' : ''}
            {year} · {kind || 'Receitas e despesas'}{' '}
            {group && ' · ' + groupName(f.groups, group)}{' '}
            {sub && ' · ' + subName(f.subs, sub)} {search && ' · ' + search}
          </div>
          <div className="fin-kpis">
            {[
              ['Receitas', sum(rows, 'receita')],
              ['Despesas', -sum(rows, 'despesa')],
              [
                dre
                  ? 'Resultado gerencial'
                  : basis === 'done'
                    ? 'Saldo realizado'
                    : basis === 'all'
                      ? 'Saldo projetado'
                      : 'Saldo pendente',
                amount,
              ],
            ].map(([name, value], i) => (
              <div key={name}>
                <span>
                  {i === 0 ? (
                    <ArrowUpRight />
                  ) : i === 1 ? (
                    <ArrowDownRight />
                  ) : null}
                  {name}
                </span>
                <strong className={sign(+value)}>{fmt(+value)}</strong>
              </div>
            ))}
          </div>
          {tab === 'Visão gerencial' ? (
            <Charts rows={rows} cols={cols} year={year} f={f} />
          ) : (
            <Matrix rows={rows} cols={cols} dre={dre} f={f} />
          )}
          {dre && (
            <p className="fin-note">
              Excluídos da DRE por grupo · {excluded.length} movimentações ·
              efeito no caixa {fmt(sum(excluded))}. Lançamentos sem grupo entram
              no resultado até serem classificados.
            </p>
          )}
          {tab === 'Visão mensal' && (
            <section className="fin-box">
              <div className="fin-head">
                <h2>Transações detalhadas</h2>
                <span>{rows.length} movimentações</span>
              </div>
              {!rows.length && <p>Sem movimentações neste período.</p>}
              {[...cols].reverse().map((i) => {
                const part = ordered.filter((t) => period(t) === i);
                if (!part.length) return null;
                return (
                  <section key={i}>
                    <div className="fin-head fin-band">
                      <strong>
                        {monthNames[i]} de {year}
                      </strong>
                      <span>
                        {part.length} lançamentos ·{' '}
                        <b className={sign(sum(part))}>{fmt(sum(part))}</b>
                      </span>
                    </div>
                    <div className="fin-scroll">
                      <table className="fin-detail">
                        <thead>
                          <tr>
                            {['Descrição', 'Grupo', 'Data', 'Valor'].map(
                              (k) => (
                                <th key={k}>
                                  <button
                                    onClick={() => {
                                      dir(k === sort ? !asc : k !== 'Valor');
                                      order(k);
                                    }}
                                  >
                                    {k} {k === sort ? (asc ? '↑' : '↓') : '↕'}
                                  </button>
                                </th>
                              ),
                            )}
                            <th>Status</th>
                            <th>Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {part.map((t) => (
                            <tr key={t.id}>
                              <td>
                                <b>{t.description}</b>
                                <small>
                                  {t.kind === 'receita' ? 'Receita' : 'Despesa'}
                                </small>
                              </td>
                              <td>
                                {labelGroup(t)}
                                <small>
                                  {subName(f.subs, t.subcategory_id)}
                                </small>
                              </td>
                              <td>{date(t.occurred_on)}</td>
                              <td className={sign(sum([t]))}>
                                {fmt(sum([t]))}
                              </td>
                              <td>
                                <span
                                  className={
                                    'fin-badge ' + (t.settled ? 'paid' : 'due')
                                  }
                                >
                                  {status(t)}
                                </span>
                              </td>
                              <td>
                                <div className="fin-actions">
                                  <button
                                    title="Visualizar"
                                    onClick={() => see(t)}
                                  >
                                    <Eye />
                                  </button>
                                  {!t.commission_id && (
                                    <>
                                      <button
                                        title="Duplicar"
                                        onClick={() => start(t, true)}
                                      >
                                        <Copy />
                                      </button>
                                      <Actions
                                        edit={() => start(t)}
                                        remove={() =>
                                          void f.write('entries', t, true)
                                        }
                                      />
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
            </section>
          )}
        </>
      )}
      {draft && (
        <EntryForm
          f={f}
          initial={draft}
          copy={copy}
          close={() => {
            if (!f.busy) {
              edit(null);
              f.report('');
            }
          }}
          done={done}
        />
      )}
      {detail && (
        <Popup title="Detalhes da movimentação" close={() => see(null)}>
          <h2>{detail.description}</h2>
          <p>
            {date(detail.occurred_on)} · {status(detail)}
          </p>
          <h2 className={sign(sum([detail]))}>{fmt(sum([detail]))}</h2>
          <p>
            {labelGroup(detail)} / {subName(f.subs, detail.subcategory_id)}
          </p>
          {detail.commission_id ? (
            <p>Comissão paga · {detail.method}</p>
          ) : (
            <button
              className="primary-button"
              onClick={() => {
                start(detail);
                see(null);
              }}
            >
              Editar movimentação
            </button>
          )}
        </Popup>
      )}
    </div>
  );
}
