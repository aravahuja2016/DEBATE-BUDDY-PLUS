// Server-only Supabase access. The secret/service-role key is read from the environment here
// and is never sent to the browser. Row Level Security is enabled with no public policies
// (see supabase/schema.sql), so the browser cannot read or write these tables directly.

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const dbEnabled = () => Boolean(supabaseUrl() && supabaseKey());

let cached;
function db() {
  const key = `${supabaseUrl()}|${supabaseKey().slice(-6)}`;
  if (!cached || cached.key !== key) {
    cached = {
      key,
      client: createClient(supabaseUrl(), supabaseKey(), { auth: { persistSession: false, autoRefreshToken: false } }),
    };
  }
  return cached.client;
}

const withTimeout = (promise, ms = 4000) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('Supabase request timed out')), ms))]);

function logDbError(action, error) {
  console.error(`Supabase ${action} failed:`, error?.message || error?.code || 'unknown error');
}

/** Creates the debate row if needed and keeps its round counter fresh. Never throws. */
export async function saveDebate(p, status = 'live') {
  if (!dbEnabled() || !p.debateId || !p.clientId) return false;
  try {
    const { error } = await withTimeout(
      db().from('debates').upsert(
        {
          id: p.debateId,
          client_id: p.clientId,
          topic: p.topic,
          user_name: p.userName,
          user_country: p.userCountry,
          user_stance: p.userStance,
          bots: p.bots,
          rounds: p.turn,
          status,
          ...(status === 'ended' ? { ended_at: new Date().toISOString() } : {}),
        },
        { onConflict: 'id' },
      ),
    );
    if (error) throw error;
    return true;
  } catch (error) {
    logDbError('saveDebate', error);
    return false;
  }
}

/** Saves messages with a stable sequence number so a retry cannot create duplicates. Never throws. */
export async function saveMessages(p, messages) {
  if (!dbEnabled() || !p.debateId || !p.clientId || !messages.length) return false;
  try {
    const rows = messages.map((m, i) => ({
      debate_id: p.debateId,
      seq: p.messageCount + i,
      speaker: m.who,
      country: m.country || null,
      content: String(m.text).slice(0, 1200),
      source: m.source || null,
    }));
    const { error } = await withTimeout(db().from('messages').upsert(rows, { onConflict: 'debate_id,seq' }));
    if (error) throw error;
    return true;
  } catch (error) {
    logDbError('saveMessages', error);
    return false;
  }
}

/** Most recent debates for one anonymous browser id. */
export async function listDebates(clientId, limit = 8) {
  if (!dbEnabled()) return null;
  try {
    const { data, error } = await withTimeout(
      db()
        .from('debates')
        .select('id, topic, bots, user_country, user_stance, status, rounds, created_at')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .limit(limit),
    );
    if (error) throw error;
    return data || [];
  } catch (error) {
    logDbError('listDebates', error);
    return null;
  }
}
