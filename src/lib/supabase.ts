import { development, preview } from './preview';
import { createClient } from '@supabase/supabase-js';

// Never fall back to the production API configuration in a Vercel preview.
const url = preview
  ? 'https://offline.invalid'
  : development
    ? import.meta.env.VITE_DEV_SUPABASE_URL
    : import.meta.env.VITE_SUPABASE_URL;
const key = preview
  ? 'offline'
  : development
    ? import.meta.env.VITE_DEV_SUPABASE_KEY
    : import.meta.env.VITE_SUPABASE_ANON_KEY;
const client = createClient(url, key);
const resource = (name: string) => (development ? 'dev_' + name : name);
export const supabase = {
  auth: client.auth,
  from: (table: string) => client.from(resource(table)),
  rpc: (fn: string, params: Record<string, unknown>) =>
    client.rpc(resource(fn), params),
};
