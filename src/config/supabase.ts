import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from './env.js';

// Cliente único do backend. Service-role: bypassa RLS,
// portanto TODO filtro de tenant é responsabilidade do repository.

// Timeout de rede: uma query travada/lenta aborta após 10s em vez de
// prender o event loop do Node indefinidamente (rotas públicas sem limite).
const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(10_000) });

export const supabase: SupabaseClient = createClient(
  env.supabaseUrl,
  env.supabaseServiceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      fetch: fetchWithTimeout,
    },
  },
);
