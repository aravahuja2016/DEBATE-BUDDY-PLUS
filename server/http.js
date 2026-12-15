// Tiny helpers that work both on Vercel and in the local Vite dev server.

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

export function getBody(req) {
  const body = req.body;
  if (body && typeof body === 'object') return body;
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return null;
    }
  }
  return null;
}

export function getQuery(req) {
  try {
    return Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
  } catch {
    return {};
  }
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded || req.socket?.remoteAddress || 'unknown';
  return String(raw).split(',')[0].trim();
}

/**
 * Best-effort, in-memory rate limit (per server instance). It stops accidental floods and casual abuse;
 * it is not a hard guarantee on serverless platforms. Set a spend limit in your OpenAI account as the real cap.
 */
export function rateLimited(req, bucketName, limit, windowMs = 60_000) {
  const now = Date.now();
  const buckets = globalThis.__debateRateBuckets || (globalThis.__debateRateBuckets = new Map());
  const key = `${bucketName}:${clientIp(req)}`;
  const recent = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    buckets.set(key, recent);
    return true;
  }
  recent.push(now);
  buckets.set(key, recent);
  if (buckets.size > 5000) buckets.clear();
  return false;
}
