import { COUNTRIES, MAX_BOTS, MAX_MESSAGE_LENGTH, MAX_TOPIC_LENGTH, countryByName } from '../shared/countries.js';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_HISTORY = 14;

/** Collapse whitespace, drop control characters, cap length. */
export function clean(value, max) {
  return String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * Validates the body of POST /api/debate. Returns { ok: true, value } or { ok: false, error }.
 * Nothing from the browser is trusted: countries must be on our list, text is capped, roles are re-derived.
 */
export function validateDebatePayload(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Send a JSON body.' };

  const mode = ['open', 'turn', 'close'].includes(body.mode) ? body.mode : 'turn';
  const topic = clean(body.topic, MAX_TOPIC_LENGTH);
  if (!topic) return { ok: false, error: 'Pick or type a debate topic first.' };

  const bots = [...new Set((Array.isArray(body.bots) ? body.bots : []).map((b) => clean(b, 40)))]
    .filter((name) => countryByName(name))
    .slice(0, MAX_BOTS);
  if (!bots.length) return { ok: false, error: 'Choose at least one country to debate against.' };

  const userCountry = countryByName(clean(body.userCountry, 40)) ? clean(body.userCountry, 40) : COUNTRIES[4].name;
  const text = clean(body.text, MAX_MESSAGE_LENGTH);
  if (mode === 'turn' && !text) return { ok: false, error: 'Write a message to send.' };

  const history = (Array.isArray(body.history) ? body.history : [])
    .slice(-MAX_HISTORY)
    .map((m) => {
      const who = m?.who === 'you' || m?.who === 'rob' ? m.who : 'bot';
      const country = who === 'bot' && countryByName(clean(m?.country, 40)) ? clean(m.country, 40) : undefined;
      return { who, country, text: clean(m?.text, 900) };
    })
    .filter((m) => m.text && (m.who !== 'bot' || m.country));

  const debateId = typeof body.debateId === 'string' && UUID_RE.test(body.debateId) ? body.debateId : null;
  const clientId = typeof body.clientId === 'string' && UUID_RE.test(body.clientId) ? body.clientId : null;

  return {
    ok: true,
    value: {
      mode,
      topic,
      text,
      bots,
      userCountry,
      userName: clean(body.userName, 30) || 'friend',
      userStance: body.userStance === 'against' ? 'against' : 'for',
      turn: Math.min(Math.max(parseInt(body.turn, 10) || 1, 0), 500),
      messageCount: Math.min(Math.max(parseInt(body.messageCount, 10) || history.length, 0), 5000),
      history,
      debateId,
      clientId,
    },
  };
}
