// GET /api/debates?clientId=<uuid>  → the visitor's most recent saved debates (for the sidebar).
// Returns { configured: false } when Supabase isn't set up, so the browser falls back to local history.

import { getQuery, rateLimited, send } from '../server/http.js';
import { dbEnabled, listDebates } from '../server/supabase.js';
import { UUID_RE } from '../server/validate.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, { error: 'Use GET to list debates.' });
  }
  if (!dbEnabled()) return send(res, 200, { configured: false, debates: [] });
  if (rateLimited(req, 'debates', 30)) return send(res, 429, { error: 'Please wait a moment and try again.' });

  const { clientId } = getQuery(req);
  if (!UUID_RE.test(clientId || '')) return send(res, 400, { error: 'A valid clientId is required.' });

  const debates = await listDebates(clientId);
  if (debates === null) return send(res, 200, { configured: true, error: true, debates: [] });
  return send(res, 200, {
    configured: true,
    debates: debates.map((d) => ({
      id: d.id,
      topic: d.topic,
      bots: d.bots,
      userCountry: d.user_country,
      userStance: d.user_stance,
      status: d.status,
      rounds: d.rounds,
      createdAt: d.created_at,
    })),
  });
}
