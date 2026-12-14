import { createContext, useContext } from 'react';
import type { useLedger } from './ledger';
export type Terms = { fixed: boolean; rate: number };
export type Partner = Terms & {
  id: string;
  name: string;
  role: string;
  phone: string;
  pix: string;
  active: boolean;
  client_id: string | null;
};
export type Referral = Terms & {
  partner_id: string | null;
  received?: boolean;
};
export type Quote = Partial<Referral> & {
  id: string;
  quote_number: number;
  status: string;
  total: number;
  created_at: string;
  clients: { name: string }[] | null;
};
type State = {
  f: ReturnType<typeof useLedger>;
  clients: { id: string; name: string; phone?: string }[];
  budgets: Quote[];
  demo: boolean;
  confirm: (id: string) => void;
};
export const Referrals = createContext<State>(null!);
export const initial = (q?: Partial<Referral> | null): Referral => ({
  partner_id: q?.partner_id || null,
  fixed: q?.fixed || false,
  rate: q?.rate || 0,
});
export function usePaid(id?: string) {
  const { f } = useContext(Referrals);
  return !!id && f.isPaid(id);
}
