// GET /api/status → which optional services are connected. Returns booleans only; never any key material.

import { send } from '../server/http.js';
import { openAiEnabled } from '../server/openai.js';
import { dbEnabled } from '../server/supabase.js';

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, { error: 'Use GET.' });
  }
  return send(res, 200, { ai: openAiEnabled(), db: dbEnabled() });
}
