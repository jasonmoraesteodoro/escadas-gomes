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
export function Commissions() {
  const { f, budgets, confirm, demo } = useContext(Referrals);
  const [chosen, choose] = useState<Quote | null>(null);
  const [date, when] = useState(today()),
    [method, via] = useState('Pix');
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
  const rows = all.filter(
    (r) => r.month.startsWith(year) && (!who || r.q.partner_id === who),
  );
  type Row = (typeof rows)[number];
  const sum = (list: Row[], status: string) =>
    list.filter((r) => r.status === status).reduce((a, r) => a + r.amount, 0);
  const sales = (list: Row[]) =>
    list
      .filter((r) => r.q.status === 'aprovado')
      .reduce((a, r) => a + Number(r.q.total), 0);
  const stats = f.partners
    .map((p) => {
      const list = rows.filter((r) => r.q.partner_id === p.id);
      return {
        p,
        count: list.length,
        won: list.filter((r) => r.q.status === 'aprovado').length,
        paid: sum(list, 'Paga'),
        sales: sales(list),
      };
    })
    .filter((x) => x.count);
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
  const selected = rows.find((r) => r.q.id === chosen?.id);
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
          Valores contratados consideram orçamentos aprovados. As comissões
          pagas seguem a data de pagamento.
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
            <h2>Indicações por orçamento</h2>
            {rows.map(({ q, status, person, amount, payment }) => (
              <div className="fin-head referral-row" key={q.id}>
                <div>
                  <b>
                    #{q.quote_number} · {q.clients?.[0]?.name}
                  </b>
                  <p>
                    {person?.name} · {q.fixed ? 'Fixa' : q.rate + '%'} ·{' '}
                    {cash(amount)}
                  </p>
                </div>
                <strong>{status}</strong>
                {payment && (
                  <small>
                    {payment.occurred_on.split('-').reverse().join('/')} ·{' '}
                    {payment.method}
                  </small>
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
                      choose(q);
                      when(today());
                      via('Pix');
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
            {stats.map((x) => (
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
      {selected && (
        <Dialog
          title="Registrar pagamento de comissão"
          close={() => {
            if (!f.busy) choose(null);
          }}
        >
          <form
            className="referrals"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await f.write('entries', {
                  id: '',
                  commission_id: selected.q.id,
                  method,
                  description:
                    'Comissão por indicação · ' +
                    selected.person?.name +
                    ' · #' +
                    selected.q.quote_number,
                  amount: selected.amount,
                  kind: 'despesa',
                  occurred_on: date,
                  settled: true,
                  category_id: null,
                  subcategory_id: null,
                })
              ) {
                choose(null);
                notify('Pagamento registrado em Despesas comerciais.');
              }
            }}
          >
            <strong>
              {selected.person?.name} · #{selected.q.quote_number}
            </strong>
            <label>
              Valor acordado (R$)
              <input
                readOnly
                value={selected.amount.toFixed(2).replace('.', ',')}
              />
            </label>
            <label>
              Data do pagamento
              <input
                required
                type="date"
                max={today()}
                value={date}
                onChange={(e) => when(e.target.value)}
              />
            </label>
            <label>
              Forma de pagamento
              <select value={method} onChange={(e) => via(e.target.value)}>
                {['Pix', 'Dinheiro', 'Transferência', 'Outro'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            {method === 'Pix' && selected.person?.pix && (
              <p>Chave Pix · {selected.person.pix}</p>
            )}
            <small>
              Registre apenas após pagar. Esta ação gera uma despesa única e não
              faz transferência bancária.
            </small>
            {f.error && <p role="alert">{f.error}</p>}
            <button disabled={f.busy} className="primary-button">
              Registrar pagamento
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
