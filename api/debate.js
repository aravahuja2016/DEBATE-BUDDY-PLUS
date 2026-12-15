// POST /api/debate
// One endpoint for the three moments of a debate:
//   mode "open"  – Rob welcomes everyone, introduces each country, and the lead country opens
//   mode "turn"  – the user spoke; Rob and/or one to three country bots answer what they actually said
//   mode "close" – Rob wraps up and each country says goodbye
//
// OPENAI_API_KEY (and optional Supabase keys) are read here, on the server. They never reach the browser.

import { analyze, hashString, mulberry32, planFor, renderBot, renderRob } from '../shared/engine.js';
import { getBody, rateLimited, send } from '../server/http.js';
import { generateBotReply, openAiEnabled } from '../server/openai.js';
import { saveDebate, saveMessages } from '../server/supabase.js';
import { validateDebatePayload } from '../server/validate.js';

const TOTAL_BUDGET_MS = 24_000;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Use POST to send a debate turn.' });
  }
  if (rateLimited(req, 'debate', 20)) {
    return send(res, 429, { error: 'That’s a lot of debate turns at once. Please wait a minute and try again.' });
  }

  const checked = validateDebatePayload(getBody(req));
  if (!checked.ok) return send(res, 400, { error: checked.error });
  const payload = checked.value;

  const startedAt = Date.now();
  const steps = planFor(payload);
  const rng = mulberry32(hashString(`${payload.debateId}|${payload.mode}|${payload.turn}|${payload.text}|${startedAt}`));
  const analysis = payload.mode === 'turn' ? analyze(payload.text, payload.topic, payload.bots) : null;

  let aiAvailable = openAiEnabled();
  const history = [...payload.history];
  if (payload.mode === 'turn') history.push({ who: 'you', text: payload.text });
  const replies = [];

  for (const step of steps) {
    let reply;
    if (step.who === 'rob') {
      reply = { who: 'rob', text: renderRob(step, { ...payload, history }, rng), source: 'local' };
    } else {
      let text;
      let source = 'local';
      const wantsAi = aiAvailable && (step.kind === 'reply' || step.kind === 'opening');
      const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (wantsAi && remaining > 3000) {
        try {
          text = await generateBotReply({ ...payload, history }, step, Math.min(15_000, remaining - 1500));
          source = 'ai';
        } catch (error) {
          console.error('Debate model request failed:', error?.message || error?.name || 'request error');
          aiAvailable = false; // don't spend the rest of the time budget retrying
        }
      }
      if (!text) text = renderBot(step, { ...payload, history }, rng, analysis);
      reply = { who: 'bot', country: step.country, text, source };
    }
    replies.push(reply);
    history.push(reply);
  }

  // Persist (best effort). Failures are logged server-side and never break the debate.
  if (payload.mode === 'close') {
    await saveDebate(payload, 'ended');
    await saveMessages(payload, replies);
  } else {
    await saveDebate(payload, 'live');
    const toSave = payload.mode === 'turn' ? [{ who: 'you', text: payload.text }, ...replies] : replies;
    await saveMessages(payload, toSave);
  }

  const botSources = replies.filter((r) => r.who === 'bot' && payload.mode !== 'close').map((r) => r.source);
  const source = botSources.length && botSources.every((s) => s === 'ai') ? 'ai' : botSources.some((s) => s === 'ai') ? 'mixed' : 'local';
  return send(res, 200, { replies, source });
}
