import type { Entry } from './ledger';
import { ActionsBar, Lookup, Repeat } from './Records';
import { useRegistry, again, matches } from './registry';
import {
  Referrals,
  initial,
  type Referral,
  type Partner,
  type Quote,
  type Terms,
} from './referrals';
import { useContext, useState } from 'react';
import { supabase } from '@/lib/supabase';
import './commissions.css';

const cash = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(
    new Date(),
  );
const fee = (q: Partial<Referral> & { total: number }) =>
  q.fixed
    ? Number(q.rate)
    : Math.round(
        (Math.round(q.total * 100) * Math.round((q.rate || 0) * 100)) / 10000,
      ) / 100;
function Rate<T extends Terms>({
  value: v,
  set,
}: {
  value: T;
  set: (v: T) => void;
}) {
  return (
    <>
      <label>
        Comissão
        <select
          value={v.fixed ? 'fixed' : 'percent'}
          onChange={(e) =>
            set({ ...v, fixed: e.target.value === 'fixed', rate: 0 })
          }
        >
          <option value="percent">Percentual</option>
          <option value="fixed">Valor fixo</option>
        </select>
      </label>
      <label>
        {v.fixed ? 'Valor (R$)' : 'Percentual (%)'}
        <input
          required
          type="number"
          step=".01"
          min=".01"
          max={v.fixed ? undefined : 100}
          value={v.rate || ''}
          onChange={(e) => set({ ...v, rate: +e.target.value })}
        />
      </label>
    </>
  );
}
function Dialog({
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
      <div className="modal-card fin-popup" role="dialog">
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Fechar" onClick={close}>
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export function Partners() {
  const { f, clients, budgets } = useContext(Referrals);
  const [p, set] = useState<Partner | null>(null);
  const [query, search] = useState('');
  const { notify, inactive } = useRegistry();
  const clone = (x: Partner): Partner => ({
    id: '',
    active: true,
    rate: x.rate,
    fixed: x.fixed,
    role: x.role,
    name: '',
    phone: '',
    pix: '',
    client_id: null,
  });
  async function remove(x: Partner) {
    if (budgets.some((b) => b.partner_id === x.id))
      return notify('Existe um orçamento vinculado. Inative o indicador.');
    if (await f.write('partners', x, true)) notify('Indicador excluído.');
  }
  return (
    <section className="fin referrals">
      <div className="fin-head">
        <h2>Indicadores e parceiros</h2>
        <button
          disabled={!f.ready}
          className="primary-button"
          onClick={() => {
            f.report('');
            set({
              id: '',
              role: 'Outro',
              name: '',
              phone: '',
              pix: '',
              active: true,
              client_id: null,
              fixed: false,
              rate: 0,
            });
          }}
        >
          + Novo indicador
        </button>
      </div>
      {!p && f.error && <p role="alert">{f.error}</p>}
      {!f.partners.length && (
        <p>
          Cadastre quem indica clientes para definir a comissão padrão de cada
          orçamento.
        </p>
      )}
      <Lookup label="Pesquisar indicadores" value={query} set={search} />
      {f.partners
        .filter((x) => matches(query, x.name, x.phone, x.role))
        .map((x) => (
          <div key={x.id} className="fin-head fin-box">
            <strong>{x.name}</strong>
            <span>
              {x.role} · {x.active ? 'Ativo' : 'Inativo'} ·{' '}
              {x.fixed ? cash(x.rate) : x.rate + '%'}
            </span>
            <ActionsBar
              id={x.id}
              name={x.name}
              active={x.active}
              change={async () => {
                if (
                  confirm(
                    (x.active ? 'Inativar' : 'Reativar') + ' “' + x.name + '”?',
                  ) &&
                  (await f.write('partners', { ...x, active: !x.active }))
                )
                  notify('Situação atualizada.');
              }}
              details={{
                Tipo: x.role,
                Telefone: x.phone,
                Pix: x.pix,
                Comissão: x.fixed ? cash(x.rate) : x.rate + '%',
              }}
              edit={() => {
                f.report('');
                set(x);
              }}
              copy={() => {
                f.report('');
                set(clone(x));
              }}
              remove={() => remove(x)}
            />
          </div>
        ))}
      {p && (
        <Dialog title="Cadastro do indicador" close={() => set(null)}>
          <form
            className="form-grid"
            onSubmit={async (e) => {
              e.preventDefault();
              const repeat = again(e);
              if (!p.name.trim())
                return f.report('Informe o nome do indicador.');
              if (await f.write('partners', p)) {
                notify('Indicador salvo com sucesso.');
                set(repeat ? clone(p) : null);
              }
            }}
          >
            <label>
              Tipo
              <select
                value={p.role}
                onChange={(e) =>
                  set({ ...p, role: e.target.value, client_id: null })
                }
              >
                {[
                  'Cliente',
                  'Funcionário',
                  'Arquiteto',
                  'Parceiro',
                  'Outro',
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {p.role === 'Cliente' && (
              <label>
                Usar cadastro
                <select
                  value={p.client_id || ''}
                  onChange={(e) => {
                    const c = clients.find((c) => c.id === e.target.value);
                    set({
                      ...p,
                      client_id: c?.id || null,
                      name: c?.name || '',
                      phone: c?.phone || '',
                    });
                  }}
                >
                  <option value="">Preencher manualmente</option>
                  {clients
                    .filter(
                      (c) => !inactive.includes(c.id) || p.client_id === c.id,
                    )
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label>
              Nome
              <input
                required
                value={p.name}
                onChange={(e) => set({ ...p, name: e.target.value })}
              />
            </label>
            <label>
              WhatsApp
              <input
                value={p.phone}
                onChange={(e) => set({ ...p, phone: e.target.value })}
              />
            </label>
            <label>
              Chave Pix (opcional)
              <input
                value={p.pix}
                onChange={(e) => set({ ...p, pix: e.target.value })}
              />
            </label>
            <Rate value={p} set={set} />
            <label>
              Situação
              <select
                value={+p.active}
                onChange={(e) => set({ ...p, active: !!+e.target.value })}
              >
                <option value="1">Ativo</option>
                <option value="0">Inativo</option>
              </select>
            </label>
            {f.error && <p role="alert">{f.error}</p>}
            <button className="primary-button" disabled={f.busy}>
              Salvar indicador
            </button>
            <button
              type="button"
              className="outline-button"
              disabled={f.busy}
              onClick={() => set(null)}
            >
              Cancelar
            </button>
            {!p.id && <Repeat disabled={f.busy} />}
          </form>
        </Dialog>
      )}
    </section>
  );
}
export function ReferralFields({
  value: v,
  set,
  total,
  id,
}: {
  value: Referral;
  set: (v: Referral) => void;
  total: number;
  id?: string;
}) {
  const { f } = useContext(Referrals);
  const [enabled, toggle] = useState(!!v.partner_id);
  const amount = fee({ ...v, total });
  return (
    <fieldset className="referral" disabled={!!id && f.isPaid(id)}>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            toggle(e.target.checked);
            set(initial());
          }}
        />{' '}
        Este orçamento possui indicação?
      </label>
      {enabled && (
        <>
          <div className="form-grid">
            <label>
              Indicador
              <select
                required
                value={v.partner_id || ''}
                onChange={(e) => {
                  const p = f.partners.find((x) => x.id === e.target.value);
                  set(
                    p
                      ? { partner_id: p.id, rate: p.rate, fixed: p.fixed }
                      : initial(),
                  );
                }}
              >
                <option value="">Selecione</option>
                {f.partners
                  .filter((x) => x.active || x.id === v.partner_id)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <Rate value={v} set={set} />
          </div>
          {!f.partners.length && <p>Cadastre um indicador em Configurações.</p>}
          <p>
            Comissão {cash(amount)} · Após comissão {cash(total - amount)}
          </p>
          <small>Uso interno · Informação omitida no PDF do cliente.</small>
        </>
      )}
    </fieldset>
  );
}
function Bars({ title, items }: { title: string; items: [string, number][] }) {
  const max = Math.max(1, ...items.map((i) => i[1]));
  return (
    <section className="fin-box">
      <h2>{title}</h2>
      {items.map(([name, n], i) => (
        <div className="fin-rank" key={i}>
          <div className="fin-head">
            {name}
            <b>{cash(n)}</b>
          </div>
          <div>
            <i
              style={{ width: (n / max) * 100 + '%', background: '#088264' }}
            />
          </div>
        </div>
      ))}
    </section>
  );
}
export type PaymentRequest = {
  quote?: Quote;
  entry?: Entry;
  bonus?: boolean;
  person?: string;
  cancel?: boolean;
};
export function PaymentDialog({
  request,
  close,
  done,
}: {
  request: PaymentRequest;
  close: () => void;
  done: (row: Entry) => void;
}) {
  const { f, budgets } = useContext(Referrals);
  const { entry, cancel } = request;
  const [id, setId] = useState(
    entry?.commission_id || entry?.extra_budget_id || request.quote?.id || '',
  );
  const [bonus, setBonus] = useState(entry?.bonus ?? request.bonus ?? false);
  const [partner, pick] = useState(
    entry?.extra_partner_id || request.person || '',
  );
  const [value, setAmount] = useState<string | null>(
    entry ? String(entry.amount) : null,
  );
  const [date, when] = useState(entry?.occurred_on || today());
  const [method, via] = useState(entry?.method || 'Pix');
  const [note, reason] = useState('');
  const eligible = budgets.filter(
    (q) => q.partner_id && q.received && q.status === 'aprovado',
  );
  const q = eligible.find((x) => x.id === id);
  const recipient = partner || q?.partner_id;
  const person = f.partners.find((x) => x.id === recipient);
  const primary = recipient === q?.partner_id && !bonus;
  const agreed = q && primary ? fee(q) : null;
  const actual = value ?? (agreed === null ? '' : String(agreed));
  const duplicate = f.entries.some(
    (t) =>
      t.id !== entry?.id &&
      !t.bonus &&
      (primary
        ? t.commission_id === id
        : t.extra_budget_id === id && t.extra_partner_id === recipient),
  );
  const title = cancel
    ? 'Cancelar pagamento'
    : entry
      ? bonus
        ? 'Editar bônus'
        : 'Editar comissão'
      : bonus
        ? 'Novo bônus'
        : 'Nova comissão';
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!q || !person || f.busy) return;
    if ((entry || bonus) && !note.trim()) {
      f.report('Informe o motivo.');
      return;
    }
    if (!cancel && !bonus && duplicate) {
      f.report('Comissão já registrada. Edite o pagamento ou selecione Bônus.');
      return;
    }
    const label = bonus ? 'Bônus' : 'Comissão por indicação';
    const row: Entry =
      cancel && entry
        ? {
            ...entry,
            cancelled_reason: note.trim(),
            cancelled_at: new Date().toISOString(),
          }
        : {
            id: entry?.id || '',
            commission_id: primary ? id : null,
            extra_budget_id: primary ? null : id,
            extra_partner_id: primary ? null : person.id,
            bonus,
            method,
            description: label + ' · ' + person.name + ' · #' + q.quote_number,
            amount: Number(actual),
            kind: 'despesa',
            occurred_on: date,
            settled: true,
            category_id: entry?.category_id || null,
            subcategory_id: entry?.subcategory_id || null,
            payment_note: note.trim() || null,
          };
    const text = cancel
      ? 'Cancelar o registro de ' + cash(Number(row.amount)) + '?'
      : entry
        ? 'Corrigir de ' +
          cash(Number(entry.amount)) +
          ' para ' +
          cash(row.amount) +
          '?'
        : 'Registrar ' + label.toLowerCase() + ' de ' + cash(row.amount) + '?';
    if (
      !window.confirm(
        person.name +
          ' · #' +
          q.quote_number +
          '\n' +
          text +
          '\nEsta ação só altera o controle financeiro.',
      )
    )
      return;
    if (await f.write('entries', row)) done(row);
  }
  return (
    <Dialog
      title={title}
      close={() => {
        if (!f.busy) close();
      }}
    >
      <form className="referrals" onSubmit={save}>
        {entry ? (
          <strong>
            {entry.description} · {cash(Number(entry.amount))}
          </strong>
        ) : (
          <>
            <div className="person-toggle">
              {['Comissão', 'Bônus'].map((x, i) => (
                <button
                  key={x}
                  type="button"
                  className={bonus === !!i ? 'active' : ''}
                  onClick={() => {
                    setBonus(!!i);
                    setAmount(null);
                    f.report('');
                  }}
                >
                  {x}
                </button>
              ))}
            </div>
            <label>
              Orçamento
              <select
                required
                value={id}
                onChange={(e) => {
                  setId(e.target.value);
                  pick('');
                  setAmount(null);
                  f.report('');
                }}
              >
                <option value="">Selecione o orçamento</option>
                {eligible.map((b) => (
                  <option key={b.id} value={b.id}>
                    #{b.quote_number} · {b.clients?.[0]?.name} ·{' '}
                    {cash(Number(b.total))}
                  </option>
                ))}
              </select>
            </label>
            <small>
              Somente orçamentos aprovados com indicador e recebimento
              confirmado na aba Comissões.
            </small>
            {q && (
              <label>
                Quem recebeu
                <select
                  required
                  value={recipient || ''}
                  onChange={(e) => {
                    pick(e.target.value);
                    setAmount(null);
                    f.report('');
                  }}
                >
                  {f.partners
                    .filter((p) => p.active || p.id === q.partner_id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.id === q.partner_id ? ' · Indicador principal' : ''}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </>
        )}
        {cancel ? (
          <p>
            O pagamento ficará no histórico e sairá do resultado financeiro.
            Nenhum dinheiro será estornado.
          </p>
        ) : (
          <>
            {agreed !== null && (
              <small>Valor acordado no orçamento · {cash(agreed)}</small>
            )}
            {duplicate && !bonus && (
              <p role="alert">
                Já existe uma comissão para esta pessoa. Edite o pagamento,
                escolha outra pessoa ou selecione Bônus.
              </p>
            )}
            <div className="form-grid">
              <label>
                Valor pago (R$)
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={actual}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <label>
                Data do pagamento
                <input
                  type="date"
                  required
                  max={today()}
                  value={date}
                  onChange={(e) => when(e.target.value)}
                />
              </label>
            </div>
            <label>
              Forma de pagamento
              <select value={method} onChange={(e) => via(e.target.value)}>
                {['Pix', 'Dinheiro', 'Transferência', 'Outro'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            {method === 'Pix' && person?.pix && (
              <small>Chave Pix · {person.pix}</small>
            )}
            <small>
              Registre apenas valores já pagos. O sistema não faz
              transferências.
            </small>
          </>
        )}
        {entry?.payment_note && (
          <small>Registro anterior · {entry.payment_note}</small>
        )}
        <label>
          {cancel
            ? 'Motivo do cancelamento'
            : entry
              ? 'Motivo da correção'
              : bonus
                ? 'Motivo do bônus'
                : 'Observação (opcional)'}
          <input
            required={!!entry || bonus}
            value={note}
            onChange={(e) => reason(e.target.value)}
          />
        </label>
        {f.error && <p role="alert">{f.error}</p>}
        <button
          className="primary-button"
          disabled={f.busy || !q || !person || (!bonus && duplicate)}
        >
          {cancel
            ? 'Confirmar cancelamento'
            : entry
              ? 'Salvar alterações'
              : 'Registrar pagamento'}
        </button>
        <button
          type="button"
          className="outline-button"
          disabled={f.busy}
          onClick={close}
        >
          Voltar
        </button>
      </form>
    </Dialog>
  );
}

export function Commissions() {
  const { f, budgets, confirm, demo } = useContext(Referrals);
  const [request, open] = useState<PaymentRequest | null>(null);
  function show(r: PaymentRequest) {
    f.report('');
    open(r);
  }
  const [year, filter] = useState(''),
    [who, pick] = useState('');
  const [message, notify] = useState('');
  const all = budgets
    .filter((b) => b.partner_id)
    .map((q) => {
      const payment = f.entries.find((t) => t.commission_id === q.id);
      const person = f.partners.find((p) => p.id === q.partner_id);
      const status = payment
        ? 'Paga'
        : q.status === 'recusado'
          ? 'Cancelada'
          : q.status !== 'aprovado'
            ? 'Prevista'
            : q.received
              ? 'A pagar'
              : 'Aguardando recebimento';
      return {
        q,
        payment,
        person,
        status,
        amount: payment ? Number(payment.amount) : fee(q),
        month: q.created_at.slice(0, 7),
      };
    });
  const extras = f.entries.flatMap((payment) => {
    if (!payment.extra_budget_id) return [];
    const original = all.find((x) => x.q.id === payment.extra_budget_id);
    if (!original) return [];
    const person = f.partners.find((x) => x.id === payment.extra_partner_id);
    return [
      {
        ...original,
        person,
        payment,
        status: 'Paga',
        amount: Number(payment.amount),
      },
    ];
  });
  const rows = [...all, ...extras].filter(
    (r) => r.month.startsWith(year) && (!who || r.person?.id === who),
  );
  type Row = (typeof rows)[number];
  const sum = (list: Row[], status: string) =>
    list.filter((r) => r.status === status).reduce((a, r) => a + r.amount, 0);
  const sales = (list: Row[]) =>
    list
      .filter((r) => !r.payment?.extra_budget_id && r.q.status === 'aprovado')
      .reduce((a, r) => a + Number(r.q.total), 0);
  const stats = f.partners
    .map((p) => {
      const payments = rows.filter((r) => r.person?.id === p.id);
      const list = payments.filter((r) => !r.payment?.extra_budget_id);
      return {
        p,
        count: list.length,
        won: list.filter(
          (r) => !r.payment?.extra_budget_id && r.q.status === 'aprovado',
        ).length,
        paid: sum(payments, 'Paga'),
        sales: sales(list),
      };
    })
    .filter((x) => x.count || x.paid);
  const rank = (field: 'paid' | 'sales'): [string, number][] =>
    [...stats]
      .sort((a, b) => b[field] - a[field])
      .map((x) => [x.p.name, x[field]]);
  const months = [
    ...new Set(
      rows.flatMap((r) =>
        r.payment ? [r.payment.occurred_on.slice(0, 7)] : [],
      ),
    ),
  ].sort();

  async function release(q: Quote) {
    if (
      !window.confirm(
        'O cliente já realizou o pagamento combinado? Esta confirmação libera a comissão e não lança receita.',
      )
    )
      return;
    if (!demo) {
      const { error } = await supabase
        .from('budgets')
        .update({ received: true })
        .eq('id', q.id)
        .eq('status', 'aprovado')
        .select('id')
        .single();
      if (error) {
        f.report('Não foi possível confirmar. Atualize os dados.');
        return;
      }
    }
    confirm(q.id);
  }
  return (
    <div className="referrals">
      <div className="fin-box">
        <div className="form-grid">
          <label>
            Ano do orçamento
            <select value={year} onChange={(e) => filter(e.target.value)}>
              <option value="">Todos os anos</option>
              {[...new Set(all.map((r) => r.month.slice(0, 4)))]
                .sort()
                .reverse()
                .map((y) => (
                  <option key={y}>{y}</option>
                ))}
            </select>
          </label>
          <label>
            Indicador
            <select value={who} onChange={(e) => pick(e.target.value)}>
              <option value="">Todos</option>
              {f.partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p>
          Cada obra aprovada conta uma vez no valor contratado. Os pagamentos
          incluem bônus e comissões adicionais. O gráfico mensal usa a data do
          pagamento.
        </p>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="fin-kpis">
        {[
          'Prevista',
          'Aguardando recebimento',
          'A pagar',
          'Paga',
          'Valor contratado',
        ].map((k) => (
          <div key={k}>
            <span>{k}</span>
            <strong>
              {cash(k === 'Valor contratado' ? sales(rows) : sum(rows, k))}
            </strong>
          </div>
        ))}
      </div>
      {!rows.length ? (
        <p>
          Vincule um indicador ao criar ou editar um orçamento para acompanhar
          suas comissões.
        </p>
      ) : (
        <>
          <section className="fin-box">
            <h2>Comissões e bônus por orçamento</h2>
            {rows.map(({ q, status, person, amount, payment }) => (
              <div className="fin-head referral-row" key={payment?.id || q.id}>
                <div>
                  <b>
                    #{q.quote_number} · {q.clients?.[0]?.name}
                  </b>
                  <p>
                    {person?.name} ·{' '}
                    {payment?.bonus
                      ? 'Bônus'
                      : payment?.extra_partner_id
                        ? 'Comissão adicional'
                        : q.fixed
                          ? 'Fixa'
                          : q.rate + '%'}{' '}
                    · {cash(amount)}
                  </p>
                </div>
                <strong>{status}</strong>
                {payment && (
                  <small>
                    {payment.occurred_on.split('-').reverse().join('/')} ·{' '}
                    {payment.method}{' '}
                    {payment.payment_note && ' · ' + payment.payment_note}
                  </small>
                )}
                {payment && (
                  <div className="fin-head">
                    <button
                      className="outline-button small"
                      onClick={() => show({ entry: payment })}
                    >
                      Editar
                    </button>
                    <button
                      className="outline-button small"
                      onClick={() =>
                        show({ quote: q, person: person?.id, bonus: true })
                      }
                    >
                      + Bônus
                    </button>
                    <button
                      className="outline-button small"
                      onClick={() => show({ entry: payment, cancel: true })}
                    >
                      Cancelar pagamento
                    </button>
                  </div>
                )}
                {q.received && !payment?.extra_budget_id && (
                  <button
                    className="outline-button small"
                    onClick={() => {
                      const next = f.partners.find(
                        (p) =>
                          p.active &&
                          p.id !== q.partner_id &&
                          !f.entries.some(
                            (t) =>
                              t.extra_budget_id === q.id &&
                              !t.bonus &&
                              t.extra_partner_id === p.id,
                          ),
                      );
                      if (!next) {
                        window.alert(
                          'Nenhum outro indicador disponível. Cadastre ou reative uma pessoa em Configurações → Indicadores e parceiros. Para quem já recebeu, use + Bônus.',
                        );
                        return;
                      }
                      show({ quote: q, person: next.id });
                    }}
                  >
                    + Outra pessoa
                  </button>
                )}
                {payment &&
                  !payment.extra_budget_id &&
                  Number(payment.amount) !== fee(q) && (
                    <small>Acordado · {cash(fee(q))}</small>
                  )}
                {status === 'Aguardando recebimento' && (
                  <button
                    className="outline-button small"
                    onClick={() => release(q)}
                  >
                    Confirmar recebimento
                  </button>
                )}
                {status === 'A pagar' && (
                  <button
                    className="primary-button"
                    onClick={() => {
                      show({ quote: q });
                      f.report('');
                    }}
                  >
                    Pagar comissão
                  </button>
                )}
              </div>
            ))}
          </section>
          <div className="fin-split">
            <Bars title="Comissões pagas por indicador" items={rank('paid')} />
            <Bars
              title="Valor contratado por indicador"
              items={rank('sales')}
            />
            <Bars
              title="Pagas e pendentes"
              items={['Paga', 'A pagar', 'Aguardando recebimento'].map((s) => [
                s,
                sum(rows, s),
              ])}
            />
            <Bars
              title="Evolução mensal dos pagamentos"
              items={
                months.length
                  ? months.map((m) => [
                      m.split('-').reverse().join('/'),
                      sum(
                        rows.filter((r) =>
                          r.payment?.occurred_on.startsWith(m),
                        ),
                        'Paga',
                      ),
                    ])
                  : [['Sem pagamentos', 0]]
              }
            />
          </div>
          <section className="fin-box">
            <h2>Conversão de indicações</h2>
            {stats
              .filter((x) => x.count)
              .map((x) => (
                <div className="fin-head referral-row" key={x.p.id}>
                  <b>{x.p.name}</b>
                  <span>
                    {x.won} de {x.count} aprovados ·{' '}
                    {Math.round((100 * x.won) / x.count)}%
                  </span>
                  <span>
                    Contratado menos comissões pagas · {cash(x.sales - x.paid)}
                  </span>
                </div>
              ))}
          </section>
        </>
      )}

      <details className="fin-box">
        <summary>Histórico de cancelamentos</summary>
        {f.cancelled
          .filter((t) => {
            const q = budgets.find(
              (b) => b.id === (t.commission_id || t.extra_budget_id),
            );
            return (
              (!year || q?.created_at.startsWith(year)) &&
              (!who || (t.extra_partner_id || q?.partner_id) === who)
            );
          })
          .map((t) => (
            <p key={t.id}>
              {t.description} · {cash(Number(t.amount))} · Cancelado em{' '}
              {new Date(t.cancelled_at!).toLocaleDateString('pt-BR')} ·{' '}
              {t.cancelled_reason}
            </p>
          ))}
      </details>
      {request && (
        <PaymentDialog
          request={request}
          close={() => {
            open(null);
            f.report('');
          }}
          done={() => {
            open(null);
            notify(
              request.cancel
                ? 'Pagamento cancelado.'
                : 'Pagamento salvo em Despesas comerciais.',
            );
          }}
        />
      )}
    </div>
  );
}
