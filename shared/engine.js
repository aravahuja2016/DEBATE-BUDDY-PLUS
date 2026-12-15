// Debate engine shared by the browser and the Vercel functions.
//
// It does three jobs:
//   1. analyze()   – read what the user actually wrote (keywords, questions, reasons, tone, who they addressed)
//   2. planTurn()  – decide who speaks next (Rob, one bot, or several bots)
//   3. render*()   – write a reply from that analysis. This is the offline "demo mode";
//                    when OPENAI_API_KEY is set, the server asks the model for bot replies instead
//                    and uses these only as a safety net.

import { COUNTRIES, countryByName } from './countries.js';

/* ----------------------------- small helpers ----------------------------- */

export function hashString(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/** Pick an option that hasn't already been said recently (falls back to any option). */
function pickFresh(options, rng, recentText = '') {
  const lower = recentText.toLowerCase();
  const fresh = options.filter((o) => !lower.includes(o.toLowerCase().slice(0, 28)));
  return pick(fresh.length ? fresh : options, rng);
}

const STOP = new Set(
  `a an the and or but if then so to of in on at for with about as by from into than that this these those it its it's i you your yours we our they them their he she his her is are was were be been being am do does did done have has had having not no yes can could should would will just really very more most much many some any all also too only own same such what which who whom when where why how there here out up down over under again further once get got go going make made think thought feel know say said like want need good bad better best people thing things way lot lots maybe because since though although while whether even still ever never always believe believes opinion honestly actually basically probably definitely something anything everything nothing someone anyone everyone everybody might must shall remember please thanks sorry hello agree disagree right wrong true false okay yeah dont don't cant can't wont won't isnt isn't arent aren't doesnt doesn't`.split(
    /\s+/,
  ),
);

const BAD_KEYWORD_ENDINGS = /(ly|ed)$/;

function contentWords(text = '') {
  const seen = new Set();
  const out = [];
  for (const w of text.toLowerCase().match(/[a-z][a-z-]*/g) || []) {
    if (w.length < 4 || STOP.has(w) || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
  }
  return out;
}

const COMPARATIVES = new Set(['shorter', 'longer', 'better', 'harder', 'easier', 'bigger', 'smaller', 'faster', 'slower', 'older', 'younger', 'higher', 'lower', 'cheaper', 'safer', 'stronger', 'weaker', 'happier', 'healthier', 'fewer', 'worse', 'smarter', 'richer', 'poorer']);

function pickKeywords(words, topicWords) {
  return words
    .filter((w) => (!BAD_KEYWORD_ENDINGS.test(w) || w.length > 8) && !COMPARATIVES.has(w))
    .map((w, i) => {
      const nounish = /(tion|ment|ness|ing|ity|ance|ence|work)$/.test(w) || (w.length > 4 && w.endsWith('s') && !w.endsWith('ss'));
      return { w, score: (topicWords.has(w) ? 0 : 2) + Math.min(w.length, 10) / 10 + (nounish ? 0.6 : 0) - i * 0.01 };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.w);
}

function excerptOf(text) {
  const sentences = text
    .split(/(?<=[.!?])\s+|;\s+|,\s+(?=because|but|so|and)/i)
    .map((s) => s.trim().replace(/[.!?,]+$/, ''))
    .filter(Boolean);
  if (!sentences.length) return text.slice(0, 60);
  let best = sentences.reduce((a, b) => (b.length > a.length ? b : a), '');
  // Drop "Brazil," / "I think" style lead-ins (twice, so "Brazil, I think ..." is fully cleaned).
  for (let i = 0; i < 2; i += 1) {
    best = best.replace(/^(?:i think|i believe|i feel|i guess|in my opinion|honestly|well|so|everyone|[a-z]+(?: [a-z]+)?),?\s+(?=\S)/i, (m) => (/^(?:i think|i believe|i feel|i guess|in my opinion|honestly|well|so|everyone)\b/i.test(m) || /,\s*$/.test(m) ? '' : m)).trim();
  }
  if (best.length <= 64) return best;
  const cut = best.slice(0, 64);
  const at = cut.lastIndexOf(' ');
  return `${cut.slice(0, at > 30 ? at : 64)}…`;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const stanceWord = (userStance) => (userStance === 'against' ? 'against' : 'for');

/* ------------------------------- analysis -------------------------------- */

export function analyze(text = '', topic = '', botNames = []) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  const lower = clean.toLowerCase();
  const wordCount = (clean.match(/\S+/g) || []).length;
  const topicWords = new Set(contentWords(topic));
  const keywords = pickKeywords(contentWords(clean), topicWords);
  const topicKeywords = pickKeywords(contentWords(topic), new Set());

  const addressed = [];
  for (const name of botNames) {
    const country = countryByName(name);
    if (!country) continue;
    const terms = [country.name.toLowerCase(), ...country.demonyms];
    if (terms.some((t) => new RegExp(`(^|[^a-z])${escapeRe(t)}([^a-z]|$)`, 'i').test(lower))) addressed.push(name);
  }

  return {
    text: clean,
    wordCount,
    excerpt: excerptOf(clean),
    keywords,
    kw: keywords[0] || topicKeywords[0] || 'this topic',
    isQuestion: /\?/.test(clean) || /^(why|how|what|do|does|did|can|could|should|would|is|are|will|who|which)\b/.test(lower),
    hasReason: /\b(because|since|so that|for example|for instance|e\.g\.|such as|studies|research|data|evidence|according to|statistics|proof|in my experience)\b/.test(lower),
    agrees: /\b(i agree|you('| a)?re right|good point|fair point|that'?s true|makes sense|i see your point|fair enough|you have a point|i admit|i concede|you win)\b/.test(lower),
    disagrees: /\b(i disagree|that'?s wrong|not true|no way|nonsense|incorrect|that'?s not)\b/.test(lower),
    hostile: /\b(stupid|dumb|idiot|moron|shut up|loser|hate you|ugly|trash|jerk)\b/.test(lower),
    threat: /\b(kill|hurt you|punch|beat you up|shoot)\b/.test(lower),
    askedEveryone: /\b(everyone|everybody|all of you|each of you|you all|y'all|both of you|any of you)\b/.test(lower),
    tooShort: wordCount < 3 && !/\?/.test(clean),
    addressed,
  };
}

/* ------------------------------ turn planning ---------------------------- */

/** Decide who speaks after the user's message. Returns an ordered list of steps. */
export function planTurn({ analysis, bots, turn }) {
  const steps = [];
  if (analysis.threat || analysis.hostile) {
    return [{ who: 'rob', kind: 'civil', calm: analysis.threat }];
  }
  if (analysis.tooShort) return [{ who: 'rob', kind: 'nudge' }];

  const n = bots.length;
  let speakers;
  if (analysis.addressed.length) speakers = analysis.addressed.slice(0, 2);
  else if (analysis.askedEveryone) speakers = bots.slice(0, 3);
  else {
    const lead = bots[(turn - 1) % n];
    speakers = [lead];
    if (n > 1 && (turn % 2 === 0 || analysis.wordCount >= 25)) speakers.push(bots[turn % n] === lead ? bots[(turn + 1) % n] : bots[turn % n]);
  }

  speakers.forEach((country, i) => {
    steps.push({
      who: 'bot',
      kind: 'reply',
      country,
      stance: bots.indexOf(country) % 2 === 0 ? 'oppose' : 'nuance',
      follow: i > 0,
      respondTo: i > 0 ? speakers[i - 1] : null,
    });
  });
  if (turn % 4 === 0) steps.push({ who: 'rob', kind: 'recap' });
  return steps;
}

export function planOpen({ bots }) {
  return [
    { who: 'rob', kind: 'welcome' },
    { who: 'rob', kind: 'intros' },
    { who: 'bot', kind: 'opening', country: bots[0], stance: 'oppose', follow: false, respondTo: null },
  ];
}

export function planClose({ bots }) {
  return [{ who: 'rob', kind: 'closing' }, ...bots.map((country) => ({ who: 'bot', kind: 'signoff', country }))];
}

export function planFor(payload) {
  const bots = payload.bots;
  if (payload.mode === 'open') return planOpen({ bots });
  if (payload.mode === 'close') return planClose({ bots });
  const analysis = analyze(payload.text, payload.topic, bots);
  return planTurn({ analysis, bots, turn: payload.turn || 1 });
}

/* ---------------------------------- Rob ---------------------------------- */

function listNames(names) {
  if (names.length <= 1) return names[0] || '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function userKeywords(payload, limit = 3) {
  const topicWords = new Set(contentWords(payload.topic));
  const texts = (payload.history || []).filter((m) => m.who === 'you').map((m) => m.text);
  if (payload.text) texts.push(payload.text);
  const polite = texts.filter((t) => { const a = analyze(t); return !a.hostile && !a.threat; });
  texts.length = 0;
  texts.push(...polite);
  const out = [];
  for (const t of texts.slice(-4).reverse()) {
    const k = pickKeywords(contentWords(t), topicWords)[0];
    if (k && !out.includes(k)) out.push(k);
  }
  return out.slice(0, limit);
}

export function renderRob(step, payload, rng) {
  const name = payload.userName || 'friend';
  const topic = payload.topic;
  const bots = payload.bots.map(countryByName).filter(Boolean);
  const mine = countryByName(payload.userCountry);

  switch (step.kind) {
    case 'welcome':
      return pick(
        [
          `Beep boop — welcome to the debate, ${name}! I’m Rob the Robot, your host. Today’s topic: “${topic}” You’re representing ${mine?.flag || ''} ${payload.userCountry} and arguing ${stanceWord(payload.userStance)} it. I’ll keep things friendly, fair, and curious.`,
          `Welcome, ${name}! Rob the Robot here, hosting today’s debate on “${topic}” You’ll speak for ${mine?.flag || ''} ${payload.userCountry}, arguing ${stanceWord(payload.userStance)}. Back up your ideas, stay kind, and let’s have a great one.`,
        ],
        rng,
      );
    case 'intros': {
      const lines = bots.map((c, i) => `${c.flag} ${c.name}${i === 0 ? ' (opening)' : ''} — ${c.prompt}`);
      return `Let me introduce your debate ${bots.length > 1 ? 'partners' : 'partner'}:\n${lines.join('\n')}\nRemember, no country has just one opinion — these are friendly, country-inspired perspectives. ${bots[0].name}, you have the floor!`;
    }
    case 'nudge':
      return pickFresh(
        [
          `Let’s give ${bots[0]?.name || 'everyone'} something to work with, ${name}! Can you share a reason or an example, even a short one?`,
          `Tell us more, ${name} — why do you feel that way? A reason or example makes a debate point stronger.`,
          `I’m listening, ${name}! Try a full sentence with a “because” in it and the others will have plenty to respond to.`,
        ],
        rng,
        payload.history.map((m) => m.text).join(' '),
      );
    case 'civil':
      return step.calm
        ? `Whoa, let’s keep this peaceful, ${name}. Debates are about ideas, not about hurting anyone. Want to try that point again, calmly? If something is bothering you, it’s a good idea to talk with a trusted adult.`
        : `Friendly reminder, ${name}: challenge the idea, not the person. Take a breath and try that point again in a kinder way — I know you’ve got a good argument in there.`;
    case 'recap': {
      const kws = userKeywords(payload);
      const last = payload.history.filter((m) => m.who === 'bot').slice(-1)[0];
      const about = kws.length ? `you’ve been making points about ${listNames(kws)}` : 'you’ve been sharing some strong ideas';
      return `Quick recap, ${name}: ${about}${last ? `, and ${last.country} keeps pressing you on it` : ''}. What’s the strongest point you want to make before we wrap up?`;
    }
    case 'closing': {
      const kws = userKeywords(payload, 3);
      const rounds = payload.turn || 0;
      const roundsText = rounds === 1 ? '1 round' : `${rounds} rounds`;
      return `And that’s time! ${name}, you went ${roundsText} with ${listNames(payload.bots)} on “${topic}”${kws.length ? `, and you raised good points about ${listNames(kws)}` : ''}. Thank you all for a kind, curious debate. Ready for another round?`;
    }
    default:
      return `Over to you, ${name}!`;
  }
}

/* ------------------------------- country bots ---------------------------- */

const fill = (template, kw) => template.replaceAll('{kw}', kw);

export function renderBot(step, payload, rng, analysis) {
  const country = countryByName(step.country) || COUNTRIES[0];
  const name = payload.userName || 'friend';
  const recent = payload.history
    .filter((m) => m.who === 'bot')
    .slice(-6)
    .map((m) => m.text)
    .join(' ');

  if (step.kind === 'signoff') {
    const kws = userKeywords(payload, 2);
    return pickFresh(
      [
        `Thank you, ${name} — that was a fun one!${kws[0] ? ` I especially enjoyed your thinking about ${kws[0]}.` : ''} ${country.flag}`,
        `It was a pleasure debating with you, ${name}.${kws[0] ? ` You made me think harder about ${kws[0]}.` : ''} Until next time!`,
        `Great debate, ${name}! I’m leaving with a few new questions, which is the best part. ${country.flag}`,
      ],
      rng,
      recent,
    );
  }

  if (step.kind === 'opening') {
    const angle = fill(pick(country.angles, rng), 'this topic');
    const side = payload.userStance === 'against' ? 'I’ll make the case on the other side' : 'I’ll start from the other side';
    return `Thanks, Rob! I’m speaking for ${country.name} today. ${name}, you’re arguing ${stanceWord(payload.userStance)} it, so ${side} and see how far we get. ${angle} What’s the strongest reason behind your side?`;
  }

  // A normal reply to something the user actually said.
  const a = analysis || analyze(payload.text, payload.topic, payload.bots);
  const kw = a.kw;
  const oppose = step.stance !== 'nuance';
  const q = `“${a.excerpt}”`;

  let opener;
  if (a.agrees) {
    opener = pickFresh(
      [`Thanks, ${name} — I appreciate you saying that, and you’ve nudged me a little too.`, `That’s generous of you, ${name}. I’ll give you a point back: you’ve made me think.`],
      rng,
      recent,
    );
  } else if (step.follow && step.respondTo) {
    opener = oppose
      ? pickFresh([`I’m not sure I’d go as far as ${step.respondTo} did, though.`, `I see it a bit differently from ${step.respondTo}, ${name}.`], rng, recent)
      : pickFresh([`Building on what ${step.respondTo} said —`, `I’d add something to ${step.respondTo}’s point.`], rng, recent);
  } else if (a.isQuestion) {
    opener = pickFresh([`Good question, ${name}.`, `That’s a great thing to ask.`, `Ooh, I like that question, ${name}.`], rng, recent);
  } else if (a.hasReason && oppose) {
    opener = pickFresh(
      [`Thanks for giving a reason, ${name} — that helps. I still see it differently about ${q}.`, `I appreciate the reasoning behind ${q}, but I’m not fully convinced.`],
      rng,
      recent,
    );
  } else if (oppose) {
    opener = pickFresh(
      [`I hear you on ${q}, but I’m not convinced yet.`, `${q} is a bold claim, and I’d push back a little.`, `I see why you’d say ${q}, though I read it differently.`],
      rng,
      recent,
    );
  } else {
    opener = pickFresh(
      [`You’re onto something with ${q}, and I’d add a twist.`, `Part of ${q} rings true to me — let me complicate it a bit.`, `${q} is worth taking seriously. Here’s another angle.`],
      rng,
      recent,
    );
  }

  const angle = fill(pickFresh(country.angles.map((t) => fill(t, kw)), rng, recent), kw);

  let closer = '';
  const wantCloser = !step.follow || rng() < 0.5;
  if (wantCloser) {
    if (!a.hasReason && !a.isQuestion && !a.agrees) {
      closer = pickFresh(['What’s the reason or example behind that?', 'Can you give me an example that backs that up?', 'What makes you so sure?'], rng, recent);
    } else if (a.isQuestion) {
      closer = pickFresh(
        ['How would you answer it yourself?', 'I’m curious — what’s your own answer?', 'What led you to ask that?', 'And if you had to pick, which way would you lean?', 'Does that change how you see it?'],
        rng,
        recent,
      );
    } else {
      closer = pickFresh(
        ['What would change your mind?', `How would you answer that, ${name}?`, 'Can you think of a situation where that wouldn’t work?', 'What do you say to that?'],
        rng,
        recent,
      );
    }
  }
  return [opener, angle, closer].filter(Boolean).join(' ');
}

/** Runs the whole plan offline. Used by the browser when the API is unreachable and by tests. */
export function buildLocalReplies(payload, seed = Date.now()) {
  const rng = mulberry32(hashString(`${payload.mode}|${payload.text || ''}|${payload.turn || 0}|${seed}`));
  const steps = planFor(payload);
  const analysis = payload.mode === 'turn' ? analyze(payload.text, payload.topic, payload.bots) : null;
  const history = [...payload.history];
  const replies = [];
  for (const step of steps) {
    const text = step.who === 'rob' ? renderRob(step, { ...payload, history }, rng) : renderBot(step, { ...payload, history }, rng, analysis);
    const reply = step.who === 'rob' ? { who: 'rob', text } : { who: 'bot', country: step.country, text };
    replies.push({ ...reply, source: 'local' });
    history.push(reply);
  }
  return replies;
}
