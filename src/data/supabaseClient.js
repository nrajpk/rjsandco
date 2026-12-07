// The full Supabase client, for the signed-in editing page only (/rjs/admin).
// Public pages read cards with plain fetch (cards.js) so they stay small.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './cards.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
