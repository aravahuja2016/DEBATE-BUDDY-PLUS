import { buildLocalReplies } from '../shared/engine.js';

export async function fetchStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    return { ai: Boolean(data.ai), db: Boolean(data.db) };
  } catch {
    return { ai: false, db: false };
  }
}

export async function fetchSavedDebates(clientId) {
  try {
    const res = await fetch(`/api/debates?clientId=${encodeURIComponent(clientId)}`);
    const data = await res.json();
    return data.configured && Array.isArray(data.debates) ? data.debates : null;
  } catch {
    return null;
  }
}

/**
 * Asks the server for the next replies. If the server can't be reached at all (static hosting, offline),
 * the same engine runs in the browser so the debate keeps going — it never shows an error as a "bot message".
 * Problems the user can fix (bad input, rate limit) are thrown as Error with a friendly message.
 */
export async function requestReplies(payload, signal) {
  let res;
  try {
    res = await fetch('/api/debate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return { replies: buildLocalReplies(payload), source: 'local', offline: true };
  }

  const data = await res.json().catch(() => null);
  if (res.status === 400 || res.status === 429) throw new Error(data?.error || 'Please try again in a moment.');
  if (!res.ok || !Array.isArray(data?.replies)) return { replies: buildLocalReplies(payload), source: 'local', offline: true };
  return data;
}
