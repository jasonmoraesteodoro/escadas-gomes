import {
  createContext,
  useContext,
  useEffect,
  useState,
  type FormEvent,
} from 'react';
import { supabase } from './lib/supabase';
import { preview, usePreviewState } from './lib/preview';
export const Registry = createContext<ReturnType<typeof useRecords>>(null!);
export const useRegistry = () => useContext(Registry);
export function useRecords(
  owner: string | undefined,
  notify: (s: string) => void,
) {
  const [inactive, set] = usePreviewState<string[]>('inactive', []);
  const [busy, wait] = useState(false);
  useEffect(() => {
    if (preview) return;
    set([]);
    if (!owner) return;
    let valid = true;
    void supabase
      .from('inactive_records')
      .select('record_id')
      .then(({ data, error }) => {
        if (!valid) return;
        if (error) alert('Falha ao consultar a situação dos cadastros.');
        else set(data.map((x) => x.record_id));
      });
    return () => {
      valid = false;
    };
  }, [owner, set]);
  async function toggle(id: string, name: string) {
    if (busy) return;
    const restore = inactive.includes(id);
    if (
      !confirm(
        (restore ? 'Reativar' : 'Inativar') +
          ' “' +
          name +
          '”? O histórico será mantido.',
      )
    )
      return;
    wait(true);
    try {
      if (!preview) {
        const table = supabase.from('inactive_records');
        const { error } = await (
          restore
            ? table.delete().eq('record_id', id)
            : table.insert({ record_id: id })
        )
          .select()
          .single();
        if (error) throw error;
      }
      set((old) => (restore ? old.filter((x) => x !== id) : [...old, id]));
      notify(restore ? 'Cadastro reativado.' : 'Cadastro inativado.');
    } catch {
      notify('Falha ao alterar a situação.');
    } finally {
      wait(false);
    }
  }
  return { inactive, toggle, notify, busy };
}
export const copyName = (s: string) =>
  s.replace(/ \(Cópia(?: (\d+))?\)$/i, '') +
  ' (Cópia' +
  (/ \(Cópia(?: (\d+))?\)$/i.test(s)
    ? ' ' + (Number(s.match(/(\d+)\)$/)?.[1] || 1) + 1)
    : '') +
  ')';
export const again = (e: FormEvent) =>
  (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'again';
export function matches(query: string, ...fields: unknown[]) {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  return norm(fields.join(' ')).includes(norm(query));
}
