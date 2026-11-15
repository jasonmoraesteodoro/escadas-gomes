/*
# Add phone and sex columns to clients table

1. Modified Tables
- `clients`
  - `phone` (text, not null, default '') — WhatsApp/phone number for direct contact
  - `sex` (text, not null, default '') — sex of the client: 'masculino', 'feminino', 'outro', or empty
2. Security
- No policy changes needed; existing RLS policies and grants on `clients` already cover the new columns
  since grants are table-level and policies use `auth.uid() = user_id` which is unaffected by new columns.
*/

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS phone text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sex text NOT NULL DEFAULT '';
