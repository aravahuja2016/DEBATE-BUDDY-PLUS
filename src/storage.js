// Small, defensive wrappers around localStorage (it can throw in private windows or when blocked).

const read = (key, fallback) => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable — the app still works, it just won't remember */
  }
};

export const uuid = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  // RFC 4122 v4 fallback for older browsers
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
};

/** Anonymous per-browser id used to look up your own saved debates. It is not a login. */
export function getClientId() {
  const existing = read('dr.clientId', null);
  if (typeof existing === 'string' && existing.length === 36) return existing;
  const id = uuid();
  write('dr.clientId', id);
  return id;
}

export const loadPrefs = () => read('dr.prefs', {});
export const savePrefs = (prefs) => write('dr.prefs', prefs);

export const loadHistory = () => {
  const list = read('dr.history', []);
  return Array.isArray(list) ? list : [];
};
export const upsertHistory = (entry) => {
  const list = loadHistory().filter((e) => e.id !== entry.id);
  list.unshift(entry);
  write('dr.history', list.slice(0, 30));
  return list.slice(0, 30);
};

/** Consecutive days (ending today or yesterday) with at least one debate. */
export function streakFrom(history) {
  const dayKey = (ts) => new Date(ts).toDateString();
  const days = new Set(history.map((h) => dayKey(h.ts)));
  const cursor = new Date();
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function timeAgo(ts) {
  const diff = Math.max(0, Date.now() - new Date(ts).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} h ago`;
  const day = Math.floor(hr / 24);
  return day === 1 ? 'yesterday' : `${day} days ago`;
}
