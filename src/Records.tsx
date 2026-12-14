import { createPortal } from 'react-dom';
import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Eye, Pencil, Trash2, Power, X, Search } from 'lucide-react';
import { useRegistry } from './registry';
import { supabase } from './lib/supabase';
import { preview, usePreviewState } from './lib/preview';
import './records.css';
export function Lookup({
  value,
  set,
  label,
}: {
  value: string;
  set: (x: string) => void;
  label: string;
}) {
  return (
    <div className="registry-search">
      <Search size={16} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
}
export function Repeat({ disabled }: { disabled?: boolean }) {
  return (
    <button
      className="outline-button small"
      type="submit"
      disabled={disabled}
      value="again"
    >
      <Copy size={14} />
      Salvar e duplicar novamente
    </button>
  );
}
export function ActionsBar({
  id,
  name,
  details,
  edit,
  copy,
  remove,
  active,
  change,
}: {
  id: string;
  name: string;
  details: Record<string, ReactNode>;
  edit: () => void;
  copy: () => void;
  remove: () => void;
  active?: boolean;
  change?: () => void;
}) {
  const [open, view] = useState(false);
  const { inactive, toggle, busy } = useRegistry();
  const enabled = active ?? !inactive.includes(id);
  const controls = [
    ['Visualizar', Eye, () => view(true)],
    ['Duplicar', Copy, copy],
    ['Editar', Pencil, edit],
    [
      enabled ? 'Inativar' : 'Reativar',
      Power,
      change ?? (() => toggle(id, name)),
    ],
    ['Excluir', Trash2, remove],
  ] as const;
  return (
    <div className="records-tools" onClick={(e) => e.stopPropagation()}>
      {!enabled && <small>Inativo</small>}
      {controls.map(([title, Icon, action]) => (
        <button
          key={title}
          className={'icon-button ' + (title === 'Excluir' ? 'danger' : '')}
          disabled={busy}
          type="button"
          title={title}
          aria-label={title + ' ' + name}
          onClick={action}
        >
          <Icon size={16} />
        </button>
      ))}
      {open &&
        createPortal(
          <div className="modal-backdrop">
            <div
              className="modal-card record-detail"
              role="dialog"
              aria-label={name}
            >
              <div className="modal-header">
                <h2>{name}</h2>
                <button
                  aria-label="Fechar"
                  className="icon-button"
                  onClick={() => view(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <Fields
                fields={{ ...details, Situação: enabled ? 'Ativo' : 'Inativo' }}
              />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
function Fields({ fields }: { fields: Record<string, ReactNode> }) {
  return (
    <dl className="record-fields">
      {Object.entries(fields).map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Profile({
  email,
  userId,
  mask,
}: {
  email: string;
  userId?: string;
  mask: (s: string) => string;
}) {
  const { notify } = useRegistry();
  const [profile, save] = usePreviewState('profile15', {
    full_name: '',
    phone: '',
    instagram: '',
    updated_at: '',
  });
  const [draft, edit] = useState<typeof profile | null>(null);
  const [ready, loaded] = useState(preview),
    [busy, wait] = useState(false),
    [error, report] = useState('');
  useEffect(() => {
    if (preview || !userId) return;
    let live = true;
    void supabase
      .from('profiles')
      .select('full_name,phone,instagram,updated_at')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!live) return;
        if (error) return report('Não foi possível carregar o perfil.');
        if (data) save(data);
        loaded(true);
      });
    return () => {
      live = false;
    };
  }, [userId, save]);
  return (
    <section className="registry-profile">
      <div className="panel-heading">
        <div>
          <h2>Meu perfil</h2>
          <p>{email || 'Administrador'}</p>
        </div>
        <button
          className="primary-button small"
          disabled={!ready}
          onClick={() => {
            report('');
            edit({ ...profile });
          }}
        >
          <Pencil size={15} />
          Atualizar perfil
        </button>
      </div>
      <Fields
        fields={{
          'Nome completo': profile.full_name,
          Telefone: profile.phone,
          Instagram: profile.instagram,
          'E-mail': email,
        }}
      />
      <p>
        {profile.updated_at
          ? 'Última atualização em ' +
            new Date(profile.updated_at).toLocaleString('pt-BR')
          : 'Sem atualizações registradas'}
      </p>
      {!draft && error && <p role="alert">{error}</p>}
      {draft && (
        <div className="modal-backdrop">
          <div
            className="modal-card"
            role="dialog"
            aria-label="Atualizar perfil"
          >
            <div className="modal-header">
              <h2>Atualizar perfil</h2>
              <button
                disabled={busy}
                className="icon-button"
                aria-label="Fechar"
                onClick={() => edit(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  busy ||
                  !confirm(
                    'Confirmar atualização? Deseja salvar as alterações realizadas no seu perfil?',
                  )
                )
                  return;
                wait(true);
                const next = {
                  ...draft,
                  full_name: draft.full_name.trim(),
                  updated_at: new Date().toISOString(),
                };
                try {
                  if (!preview) {
                    const { error } = await supabase
                      .from('profiles')
                      .upsert({ id: userId, ...next }, { onConflict: 'id' })
                      .select('id')
                      .single();
                    if (error) throw error;
                  }
                  save(next);
                  edit(null);
                  report('');
                  notify('Perfil atualizado com sucesso.');
                } catch {
                  report('Falha ao salvar o perfil. Confira a conexão.');
                } finally {
                  wait(false);
                }
              }}
            >
              <label>
                Nome completo
                <input
                  required
                  value={draft.full_name}
                  onChange={(e) =>
                    edit({ ...draft, full_name: e.target.value })
                  }
                />
              </label>
              <label>
                Telefone
                <input
                  value={draft.phone}
                  onChange={(e) =>
                    edit({ ...draft, phone: mask(e.target.value) })
                  }
                />
              </label>
              <label>
                Instagram
                <input
                  value={draft.instagram}
                  onChange={(e) =>
                    edit({ ...draft, instagram: e.target.value })
                  }
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <div className="modal-actions">
                <button
                  type="button"
                  className="outline-button"
                  disabled={busy}
                  onClick={() => edit(null)}
                >
                  Cancelar
                </button>
                <button
                  className="primary-button"
                  disabled={
                    busy ||
                    !draft.full_name.trim() ||
                    JSON.stringify(draft) === JSON.stringify(profile)
                  }
                >
                  Salvar alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
export function FormGuard() {
  useEffect(() => {
    function dirty(e: Event) {
      const el = e.target as HTMLElement;
      const card = el.closest<HTMLElement>('.modal-card');
      if (card) card.dataset.dirty = 'yes';
    }
    function check(e: MouseEvent) {
      const btn = (e.target as HTMLElement).closest('button');
      const card = btn?.closest<HTMLElement>('.modal-card');
      if (!btn || !card) return;
      if (
        btn.closest('.modal-header') ||
        btn.textContent?.trim() === 'Cancelar'
      ) {
        if (
          card.dataset.dirty &&
          !confirm('Descartar as alterações não salvas?')
        ) {
          e.preventDefault();
          e.stopPropagation();
        }
      } else if (
        btn.type === 'button' &&
        btn.closest('form') &&
        !btn.closest('.modal-actions')
      )
        dirty(e);
    }
    function leaving(e: BeforeUnloadEvent) {
      if (document.querySelector('.modal-card[data-dirty]')) e.preventDefault();
    }
    document.addEventListener('change', dirty, true);
    document.addEventListener('input', dirty, true);
    document.addEventListener('click', check, true);
    window.addEventListener('beforeunload', leaving);
    return () => {
      document.removeEventListener('change', dirty, true);
      document.removeEventListener('input', dirty, true);
      document.removeEventListener('click', check, true);
      window.removeEventListener('beforeunload', leaving);
    };
  }, []);
  return null;
}
