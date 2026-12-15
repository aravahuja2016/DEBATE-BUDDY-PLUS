import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUp, Bot, Check, ChevronDown, CircleHelp, Compass, Globe2, Lightbulb, Maximize2, MessageCircle, Mic,
  Minimize2, MoreHorizontal, Plus, RefreshCw, Settings2, Sparkles, ThumbsUp, Timer, Trophy, UserRound, Volume2, X,
} from 'lucide-react';
import { COUNTRIES, MAX_BOTS, MAX_MESSAGE_LENGTH, MAX_TOPIC_LENGTH, TOPICS, countryByName } from '../shared/countries.js';
import { fetchSavedDebates, fetchStatus, requestReplies } from './api.js';
import { getClientId, loadHistory, loadPrefs, savePrefs, streakFrom, timeAgo, uuid, upsertHistory } from './storage.js';

const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
const fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const fmtElapsed = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const topicIcon = (text) => TOPICS.find((t) => t.text === text)?.icon || '💬';
const Flag = ({ country, className = '' }) => (
  <span className={className} role="img" aria-label={country?.name}>{country?.flag}</span>
);

function App() {
  const prefs = useRef(loadPrefs()).current;
  const clientId = useRef(getClientId()).current;

  // ---- setup choices ----
  const [userName, setUserName] = useState(typeof prefs.userName === 'string' ? prefs.userName : '');
  const [myCountry, setMyCountry] = useState(countryByName(prefs.myCountry) ? prefs.myCountry : 'India');
  const [stance, setStance] = useState(prefs.stance === 'against' ? 'against' : 'for');
  const [bots, setBots] = useState(() => {
    const saved = Array.isArray(prefs.bots) ? prefs.bots.filter((b) => countryByName(b)).slice(0, MAX_BOTS) : [];
    return saved.length ? saved : ['Japan', 'Brazil'];
  });
  const [topic, setTopic] = useState(typeof prefs.topic === 'string' && prefs.topic ? prefs.topic : TOPICS[0].text);
  const [customTopic, setCustomTopic] = useState('');

  // ---- debate state ----
  const [phase, setPhase] = useState('setup'); // 'setup' | 'live' | 'ended'
  const [session, setSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [typing, setTyping] = useState(null);
  const [turn, setTurn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [now, setNow] = useState(Date.now());
  const [status, setStatus] = useState({ ai: false, db: false });
  const [recent, setRecent] = useState(() => loadHistory());
  const [history, setHistory] = useState(() => loadHistory());

  // ---- ui state ----
  const [showCountries, setShowCountries] = useState(false);
  const [showOwnCountries, setShowOwnCountries] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pseudoFull, setPseudoFull] = useState(false);
  const [toast, setToast] = useState('');

  const appShellRef = useRef(null);
  const roomRef = useRef(null);
  const feedRef = useRef(null);
  const inputRef = useRef(null);
  const topicSectionRef = useRef(null);
  const sessionRef = useRef(null);
  const messagesRef = useRef([]);
  const turnRef = useRef(0);
  const runRef = useRef(0);
  const abortRef = useRef(null);
  const toastTimer = useRef(0);
  const idRef = useRef(0);

  const currentTopic = (customTopic.trim() || topic).slice(0, MAX_TOPIC_LENGTH);
  const ownCountry = countryByName(myCountry) || COUNTRIES[0];
  const botCountries = bots.map(countryByName).filter(Boolean);
  const shownName = userName.trim() || 'You';
  const roomTopic = session?.topic && phase !== 'setup' ? session.topic : currentTopic;
  const live = phase === 'live';
  const inRoomFull = isFullscreen || pseudoFull;

  const say = useCallback((msg) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  }, []);

  /* --------------------------- cursor-following light --------------------------- */
  useEffect(() => {
    let idleTimer = 0;
    let frame = 0;
    let last = null;
    const orbits = () => appShellRef.current?.querySelectorAll('.cursor-orbit') || [];
    const apply = () => {
      frame = 0;
      if (!last) return;
      const shell = appShellRef.current;
      shell?.style.setProperty('--cursor-x', `${last.clientX}px`);
      shell?.style.setProperty('--cursor-y', `${last.clientY}px`);
      const room = roomRef.current;
      if (room) {
        const rect = room.getBoundingClientRect();
        room.style.setProperty('--room-x', `${last.clientX - rect.left}px`);
        room.style.setProperty('--room-y', `${last.clientY - rect.top}px`);
      }
      orbits().forEach((o) => o.classList.remove('idle'));
    };
    const move = (event) => {
      last = event;
      if (!frame) frame = window.requestAnimationFrame(apply);
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => orbits().forEach((o) => o.classList.add('idle')), 800);
    };
    window.addEventListener('pointermove', move, { passive: true });
    idleTimer = window.setTimeout(() => orbits().forEach((o) => o.classList.add('idle')), 900);
    return () => {
      window.removeEventListener('pointermove', move);
      window.clearTimeout(idleTimer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  /* -------------------------------- full screen -------------------------------- */
  useEffect(() => {
    const sync = () => setIsFullscreen(document.fullscreenElement === roomRef.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  useEffect(() => {
    if (!pseudoFull) return undefined;
    const onKey = (e) => e.key === 'Escape' && setPseudoFull(false);
    document.body.classList.add('no-scroll');
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('no-scroll');
      window.removeEventListener('keydown', onKey);
    };
  }, [pseudoFull]);
  const toggleFullscreen = async () => {
    const room = roomRef.current;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (pseudoFull) setPseudoFull(false);
      else if (room?.requestFullscreen) await room.requestFullscreen();
      else setPseudoFull(true); // e.g. iPhone Safari has no Fullscreen API for elements
    } catch {
      setPseudoFull(true);
    }
  };
  const exitFullscreen = async () => {
    setPseudoFull(false);
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  };

  /* ---------------------------------- startup ---------------------------------- */
  useEffect(() => {
    fetchStatus().then(setStatus);
  }, []);
  useEffect(() => {
    if (!status.db) return;
    fetchSavedDebates(clientId).then((list) => {
      if (list?.length) setRecent(list.map((d) => ({ id: d.id, topic: d.topic, bots: d.bots, userCountry: d.userCountry, userStance: d.userStance, rounds: d.rounds, ts: d.createdAt })));
    });
  }, [status.db, clientId, phase]);
  useEffect(() => {
    savePrefs({ userName, myCountry, stance, bots, topic });
  }, [userName, myCountry, stance, bots, topic]);
  useEffect(() => {
    if (!live) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [live]);
  useEffect(() => {
    const el = feedRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, typing, phase]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        resetToSetup();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    const close = (e) => {
      if (!e.target.closest?.('[data-menu-root]')) {
        setShowCountries(false);
        setShowOwnCountries(false);
      }
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  /* --------------------------------- the debate --------------------------------- */
  const addMessage = (msg) => {
    const full = { id: ++idRef.current, ts: Date.now(), ...msg };
    messagesRef.current = [...messagesRef.current, full];
    setMessages(messagesRef.current);
  };

  const payloadFor = (mode, extra = {}) => {
    const s = sessionRef.current;
    const past = messagesRef.current;
    return {
      mode,
      debateId: s.id,
      clientId,
      topic: s.topic,
      userName: s.userName,
      userCountry: s.userCountry,
      userStance: s.userStance,
      bots: s.bots,
      turn: turnRef.current,
      messageCount: past.length,
      history: past.slice(-14).map(({ who, country, text }) => ({ who, country, text })),
      ...extra,
    };
  };

  const playReplies = async (replies, runId) => {
    for (const [index, reply] of replies.entries()) {
      if (runRef.current !== runId) return false;
      setTyping({ who: reply.who, country: reply.country });
      await sleep(Math.min(1500, 450 + reply.text.length * 6));
      if (runRef.current !== runId) return false;
      addMessage({ who: reply.who, country: reply.country, text: reply.text, source: reply.source });
      setTyping(null);
      if (index < replies.length - 1) await sleep(220); // a short beat between speakers, none after the last
    }
    return true;
  };

  const rememberDebate = (s, rounds) => {
    setHistory(upsertHistory({ id: s.id, topic: s.topic, bots: s.bots, userCountry: s.userCountry, userStance: s.userStance, rounds, ts: s.startedAt }));
    setRecent(loadHistory());
  };

  const cancelRun = () => {
    runRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    return runRef.current;
  };

  const requestWithAbort = (payload) => {
    abortRef.current = new AbortController();
    return requestReplies(payload, abortRef.current.signal);
  };

  const submitMessage = async (text, runId) => {
    turnRef.current += 1;
    setTurn(turnRef.current);
    const payload = payloadFor('turn', { text, messageCount: messagesRef.current.length });
    addMessage({ who: 'you', text });
    setBusy(true);
    setTyping({ who: 'room' });
    try {
      const data = await requestWithAbort(payload);
      if (runRef.current !== runId) return;
      await playReplies(data.replies, runId);
      rememberDebate(sessionRef.current, turnRef.current);
    } catch (error) {
      if (error?.name !== 'AbortError' && runRef.current === runId) say(error.message || 'Something went wrong. Please try again.');
    } finally {
      if (runRef.current === runId) {
        setTyping(null);
        setBusy(false);
        inputRef.current?.focus({ preventScroll: true });
      }
    }
  };

  const startDebate = async (firstText) => {
    const chosenTopic = currentTopic.trim();
    if (!chosenTopic) {
      say('Pick or type a topic first');
      topicSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!bots.length) {
      say('Choose at least one country to debate against');
      return;
    }
    const runId = cancelRun();
    const s = { id: uuid(), topic: chosenTopic, bots: [...bots], userName: userName.trim() || 'friend', userCountry: myCountry, userStance: stance, startedAt: Date.now() };
    sessionRef.current = s;
    setSession(s);
    messagesRef.current = [];
    setMessages([]);
    turnRef.current = 0;
    setTurn(0);
    setCustomTopic('');
    setTopic(chosenTopic);
    setPhase('live');
    setNow(Date.now());
    setBusy(true);
    setTyping({ who: 'rob' });
    rememberDebate(s, 0);
    try {
      const data = await requestWithAbort(payloadFor('open', { turn: 0 }));
      if (runRef.current !== runId) return;
      await playReplies(data.replies, runId);
    } catch (error) {
      if (error?.name !== 'AbortError' && runRef.current === runId) say(error.message || 'Could not start the debate. Please try again.');
    } finally {
      if (runRef.current === runId) {
        setTyping(null);
        setBusy(false);
      }
    }
    if (runRef.current === runId && firstText) await submitMessage(firstText, runId);
  };

  const sendMessage = async () => {
    const text = input.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!text || busy || phase === 'ended') return;
    setInput('');
    if (phase === 'setup') {
      await startDebate(text);
      return;
    }
    await submitMessage(text, runRef.current);
  };

  const endDebate = async () => {
    if (!live) return;
    const runId = cancelRun();
    const s = sessionRef.current;
    setPhase('ended');
    setNow(Date.now());
    setSession({ ...s, endedAt: Date.now() });
    setBusy(true);
    setTyping({ who: 'rob' });
    try {
      const data = await requestWithAbort(payloadFor('close'));
      if (runRef.current !== runId) return;
      await playReplies(data.replies, runId);
    } catch (error) {
      if (error?.name !== 'AbortError') say('Debate ended — thanks for playing!');
    } finally {
      if (runRef.current === runId) {
        setTyping(null);
        setBusy(false);
      }
    }
    rememberDebate(s, turnRef.current);
  };

  /** Back to the topic/country pickers. A debate in progress is closed quietly (so it's marked as ended when saved). */
  const resetToSetup = () => {
    const wasLive = phase === 'live' && sessionRef.current;
    if (wasLive) requestReplies(payloadFor('close')).catch(() => {});
    cancelRun();
    exitFullscreen();
    messagesRef.current = [];
    setMessages([]);
    setTyping(null);
    setBusy(false);
    setPhase('setup');
    setSession(null);
    setTurn(0);
    turnRef.current = 0;
    setInput('');
  };

  const newDebateFromSidebar = () => {
    resetToSetup();
    say('Ready for a fresh debate');
    topicSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const toggleBot = (name) => {
    if (bots.includes(name)) {
      if (bots.length === 1) return say('Keep at least one country in the room');
      setBots(bots.filter((b) => b !== name));
    } else {
      if (name === myCountry) return say(`You’re already representing ${name}`);
      if (bots.length >= MAX_BOTS) return say(`Up to ${MAX_BOTS} countries per debate`);
      setBots([...bots, name]);
    }
    if (live) say('Changes apply to your next debate');
  };

  const chooseOwnCountry = (name) => {
    setMyCountry(name);
    setShowOwnCountries(false);
    if (bots.includes(name)) {
      const rest = bots.filter((b) => b !== name);
      setBots(rest.length ? rest : [COUNTRIES.find((c) => c.name !== name).name]);
    }
    if (live) say('Changes apply to your next debate');
  };

  const nextCountries = () => {
    const pool = COUNTRIES.map((c) => c.name).filter((n) => n !== myCountry);
    const lead = pool.indexOf(bots[0]);
    const next = bots.map((_, i) => pool[(lead + 1 + i) % pool.length]);
    resetToSetup();
    setBots(next);
    say(`Next up: ${next.join(' & ')}`);
  };

  const reuseDebate = (item) => {
    const valid = (item.bots || []).filter((b) => countryByName(b)).slice(0, MAX_BOTS);
    if (valid.length) setBots(valid);
    if (countryByName(item.userCountry)) setMyCountry(item.userCountry);
    if (item.userStance) setStance(item.userStance === 'against' ? 'against' : 'for');
    if (TOPICS.some((t) => t.text === item.topic)) {
      setTopic(item.topic);
      setCustomTopic('');
    } else {
      setCustomTopic(String(item.topic).slice(0, MAX_TOPIC_LENGTH));
    }
    say(live ? 'Loaded for your next debate' : 'Topic and countries loaded');
    topicSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const streak = streakFrom(history);
  const level = 1 + Math.floor(history.length / 3);
  const lastSpeakerLabel = typing?.who === 'room' ? 'Everyone' : typing?.who === 'rob' ? 'Rob the Robot' : typing?.country;

  /* ---------------------------------- render ---------------------------------- */
  const renderMessage = (m) => {
    if (m.who === 'rob') {
      return (
        <div className="host-note" key={m.id}>
          <div className="host-avatar"><Bot size={17} /></div>
          <div>
            <div className="speaker-line"><strong>Rob the Robot</strong><span>HOST</span><small>{fmtTime(m.ts)}</small></div>
            <div className="host-bubble">{m.text}</div>
          </div>
        </div>
      );
    }
    const c = countryByName(m.country);
    const mine = m.who === 'you';
    return (
      <div className={`message-row ${mine ? 'user-message' : ''}`} key={m.id}>
        <div className={`message-avatar ${mine ? 'avatar-you' : 'avatar-country'}`}>{mine ? <UserRound size={17} /> : <Flag country={c} />}</div>
        <div className="message-content">
          <div className="speaker-line">
            <strong>{mine ? shownName : m.country}</strong>{!mine && <span>GUEST</span>}<small>{fmtTime(m.ts)}</small>
          </div>
          <div className={mine ? 'user-bubble' : 'bot-bubble'}>{m.text}</div>
          {!mine && <button className="like-btn" onClick={() => say('Nice point saved!')}><ThumbsUp size={13} /> Good point</button>}
        </div>
      </div>
    );
  };

  const renderTyping = () => {
    if (!typing) return null;
    const c = countryByName(typing.country);
    const isRob = typing.who === 'rob' || typing.who === 'room';
    return (
      <div className={isRob ? 'host-note typing-row' : 'message-row typing-row'} aria-label={`${lastSpeakerLabel} is typing`}>
        <div className={isRob ? 'host-avatar' : 'message-avatar avatar-country'}>{isRob ? <Bot size={17} /> : <Flag country={c} />}</div>
        <div>
          <div className="speaker-line"><strong>{lastSpeakerLabel}</strong><small>{typing.who === 'room' ? 'thinking…' : 'typing…'}</small></div>
          <div className={isRob ? 'host-bubble typing-bubble' : 'bot-bubble typing-bubble'}><i /><i /><i /></div>
        </div>
      </div>
    );
  };

  const roomToast = toast && inRoomFull ? <div className="toast room-toast"><Check size={15} />{toast}</div> : null;
  const pageToast = toast && !inRoomFull ? <div className="toast"><Check size={15} />{toast}</div> : null;
  const roomLabel = live ? 'LIVE' : phase === 'ended' ? 'ENDED' : 'READY';
  const botLabel = botCountries.map((c) => c.name).join(', ');

  return (
    <div className="app-shell" ref={appShellRef}>
      <div className="mouse-glow" aria-hidden="true" />
      <div className="cursor-orbit" aria-hidden="true" />
      <aside className="sidebar">
        <a className="brand" href="#home"><span className="brand-mark"><Bot size={20} /></span><span className="brand-name">Debating <b>Rovers+</b></span></a>
        <button className="new-debate" onClick={newDebateFromSidebar}><Plus size={16} /> New debate <kbd>⌘ K</kbd></button>
        <div className="nav-label">YOUR SPACE</div>
        <button className="nav-item active"><MessageCircle size={17} /> Debate room {live && <span className="nav-badge">1</span>}</button>
        <button className="nav-item" onClick={() => { topicSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); say('Pick a topic that sparks your curiosity'); }}><Compass size={17} /> Explore topics</button>
        <button className="nav-item" onClick={() => say(history.length ? `${history.length} debate${history.length === 1 ? '' : 's'} so far — keep going!` : 'Your first debate is waiting')}><Trophy size={17} /> My progress <span className="tiny-lock">✦</span></button>
        <div className="sidebar-divider" /><div className="nav-label">RECENT DEBATES <button className="dots" aria-label="About recent debates" onClick={() => say(status.db ? 'Saved to your debate history' : 'Saved on this device')}><MoreHorizontal size={16} /></button></div>
        {recent.length === 0 && <p className="recent-empty">Your debates will show up here.</p>}
        {recent.slice(0, 4).map((item, i) => (
          <button key={item.id} className="recent-item" onClick={() => reuseDebate(item)}>
            <span className={`recent-icon ${['mint', 'blue', 'peach'][i % 3]}`}>{topicIcon(item.topic)}</span>
            <span><strong>{item.topic}</strong><small>with {(item.bots || []).join(', ') || '—'} · {timeAgo(item.ts)}</small></span>
          </button>
        ))}
        <div className="sidebar-spacer" />
        <div className="profile"><div className="avatar avatar-you"><UserRound size={18} /></div><span><strong>{shownName === 'You' ? 'Guest debater' : shownName}</strong><small>Curious mind · Level {level}</small></span><button className="dots" aria-label="Profile" onClick={() => say('Set your name in the “Your side” card')}><MoreHorizontal size={16} /></button></div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="breadcrumb">Your space <span>/</span> <strong>Debate room</strong></div><div className="top-actions"><button className="help-btn" onClick={() => say('Pick a topic, choose countries, and share your point of view!')}><CircleHelp size={17} /> <span>How it works</span></button><div className="top-avatar">{(userName.trim()[0] || 'A').toUpperCase()}</div></div></header>
        <div className="page-content">
          <div className="welcome-row">
            <div><div className="eyebrow"><span className="eyebrow-line" /> YOUR WORLD STAGE</div><h1>Big ideas. <span>Good debates.</span></h1><p className="subhead">Curious minds make the best conversations. Pick a topic and see where it takes you.</p></div>
            <div className="streak-card"><div className="streak-icon">✦</div><div><strong>{streak > 0 ? `${streak} day streak` : 'Start a streak'}</strong><small>{streak > 0 ? 'Keep the curiosity going!' : 'Debate today to begin!'}</small></div><span className="streak-spark">✧</span></div>
          </div>

          <section className="topic-section" ref={topicSectionRef}>
            <div className="section-heading"><div><h2>What’s on your mind?</h2><p>Choose a conversation starter, or bring your own.</p></div><span className="step-pill"><span>01</span> PICK A TOPIC</span></div>
            <div className="topic-grid">
              {TOPICS.map((t) => {
                const selected = topic === t.text && !customTopic.trim();
                return (
                  <button key={t.text} className={`topic-card ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={() => { setTopic(t.text); setCustomTopic(''); }}>
                    <span className="topic-emoji">{t.icon}</span>
                    <span className="topic-copy"><span className="topic-tag">{t.tag}</span><strong>{t.text}</strong></span>
                    <span className="radio-dot">{selected && <span />}</span>
                  </button>
                );
              })}
            </div>
            <div className="custom-topic">
              <Sparkles size={15} />
              <input aria-label="Type your own topic" value={customTopic} maxLength={MAX_TOPIC_LENGTH} onChange={(e) => setCustomTopic(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && document.getElementById('country-pick')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} placeholder="Or type your own topic…" />
              <span>{customTopic.length}/{MAX_TOPIC_LENGTH}</span>
            </div>
          </section>

          <div className="match-row">
            <section className="you-card" data-menu-root>
              <div className="card-top"><span className="step-pill"><span>02</span> YOUR SIDE</span><button className="dots" aria-label="Choose your country" onClick={() => { setShowOwnCountries((v) => !v); setShowCountries(false); }}><MoreHorizontal size={17} /></button></div>
              <div className="player">
                <div className="player-avatar you-avatar"><UserRound size={21} /></div>
                <div>
                  <input className="name-input" aria-label="Your name" placeholder="Your name" maxLength={30} value={userName} onChange={(e) => setUserName(e.target.value)} />
                  <small>Your perspective</small>
                </div>
                <div className="player-country"><Flag country={ownCountry} /><button className="country-select" onClick={() => { setShowOwnCountries((v) => !v); setShowCountries(false); }}>{myCountry}<ChevronDown size={13} /></button></div>
              </div>
              <div className="stance-toggle" role="group" aria-label="Which side will you argue?">
                <button className={stance === 'for' ? 'on' : ''} aria-pressed={stance === 'for'} onClick={() => setStance('for')}>I’m arguing FOR</button>
                <button className={stance === 'against' ? 'on' : ''} aria-pressed={stance === 'against'} onClick={() => setStance('against')}>I’m arguing AGAINST</button>
              </div>
              <div className="ready-label"><span /> READY TO ROLL</div>
              {showOwnCountries && (
                <div className="country-menu" role="listbox" aria-label="Your country">
                  {COUNTRIES.map((c) => (
                    <button key={c.name} onClick={() => chooseOwnCountry(c.name)} className={c.name === myCountry ? 'country-option chosen' : 'country-option'}><Flag country={c} /><span>{c.name}</span><small>{c.city}</small>{c.name === myCountry && <Check size={14} />}</button>
                  ))}
                </div>
              )}
            </section>
            <div className="vs-mark"><span>VS</span></div>
            <section className="bot-card" id="country-pick" data-menu-root>
              <div className="card-top"><span className="step-pill"><span>03</span> PICK PERSPECTIVES</span><button className="dots" aria-label="Choose countries" onClick={() => { setShowCountries((v) => !v); setShowOwnCountries(false); }}><MoreHorizontal size={17} /></button></div>
              <div className="player">
                <div className="player-avatar bot-avatar"><Bot size={21} /></div>
                <div><strong title={botLabel}>{botLabel}</strong><small>{botCountries.length} country {botCountries.length === 1 ? 'voice' : 'voices'} · up to {MAX_BOTS}</small></div>
                <div className="player-country bot-country">{botCountries.map((c) => <Flag key={c.name} country={c} />)}</div>
              </div>
              <p className="card-hint">Country-inspired voices that each see things a little differently.</p>
              <button className="country-change" onClick={() => { setShowCountries((v) => !v); setShowOwnCountries(false); }}><Globe2 size={14} /> Change countries <ArrowRight size={13} /></button>
              {showCountries && (
                <div className="country-menu" role="listbox" aria-multiselectable="true" aria-label="Debate countries">
                  {COUNTRIES.map((c) => {
                    const chosen = bots.includes(c.name);
                    return (
                      <button key={c.name} onClick={() => toggleBot(c.name)} role="option" aria-selected={chosen} disabled={c.name === myCountry} className={chosen ? 'country-option chosen' : 'country-option'}><Flag country={c} /><span>{c.name}</span><small>{c.city}</small>{chosen && <Check size={14} />}</button>
                    );
                  })}
                  <button className="menu-done" onClick={() => setShowCountries(false)}>Done</button>
                </div>
              )}
            </section>
          </div>

          <section className="room-section">
            <div className="room-title-row">
              <div><h2>The debate room <span className={`live-dot ${live ? '' : 'idle-dot'}`} /> <span className="live-word">{roomLabel}</span></h2><p>One room, you against {botCountries.length === 1 ? 'one country' : `${botCountries.length} countries`}, hosted by Rob.</p></div>
              <div className="room-actions">
                <button className="room-menu fullscreen-toggle" onClick={toggleFullscreen} aria-label={inRoomFull ? 'Exit full screen' : 'Enter full screen'} title={inRoomFull ? 'Exit full screen' : 'Enter full screen'}>{inRoomFull ? <Minimize2 size={15} /> : <Maximize2 size={15} />} <span>{inRoomFull ? 'Exit full screen' : 'Full screen'}</span></button>
                <button className="room-menu" onClick={() => say(status.ai ? 'AI replies are on' : 'Demo replies are on — add OPENAI_API_KEY for full AI replies')}><Settings2 size={16} /> <span>Room settings</span></button>
              </div>
            </div>

            <div className={`debate-room ${pseudoFull ? 'pseudo-full' : ''}`} id="debate-room" ref={roomRef}>
              <div className="mouse-glow room-glow" aria-hidden="true" />
              <div className="cursor-orbit room-orbit" aria-hidden="true" />
              <div className="room-toolbar">
                <div className="topic-chip"><span>{topicIcon(roomTopic)}</span><span>{roomTopic || 'Pick a topic'}</span>{phase === 'setup' && <button onClick={() => { setTopic(''); setCustomTopic(''); }} title="Clear topic" aria-label="Clear topic"><X size={13} /></button>}</div>
                <div className="room-toolbar-actions">
                  <span className={`mode-pill ${status.ai ? 'ai' : ''}`} title={status.ai ? 'Replies are written by AI' : 'Demo mode: replies come from built-in logic. Add OPENAI_API_KEY for AI replies.'}>{status.ai ? 'AI replies' : 'Demo replies'}</span>
                  {live && <button className="end-debate" onClick={endDebate} aria-label="End debate">End debate</button>}
                  {phase === 'ended' && <button className="end-debate again" onClick={() => startDebate()} disabled={busy}>Start another debate</button>}
                  <div className="round-indicator"><span className="round-dot" /> ROUND {Math.max(turn, 1)}<span className="round-sep">·</span><Timer size={13} /> <span>{session ? fmtElapsed((session.endedAt || now) - session.startedAt) : '00:00'}</span></div>
                  <button className="room-icon-btn" onClick={toggleFullscreen} aria-label={inRoomFull ? 'Exit full screen' : 'Enter full screen'} title={inRoomFull ? 'Exit full screen (Esc)' : 'Full screen'}>{inRoomFull ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
                </div>
              </div>

              <div className="chat-feed" ref={feedRef} role="log" aria-live="polite" aria-label="Debate conversation">
                {phase === 'setup' && messages.length === 0 ? (
                  <div className="empty-room">
                    <div className="empty-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><span className="empty-bot"><Bot size={36} /></span><span className="empty-spark spark-a">✳</span><span className="empty-spark spark-b">✦</span><span className="empty-spark spark-c">✴</span></div>
                    <div className="empty-eyebrow"><span /> YOUR STAGE IS SET</div>
                    <h3>Every great debate starts<br />with a <span>good question.</span></h3>
                    <p>When you’re ready, Rob will introduce both sides<br />and get the conversation rolling.</p>
                    <div className="room-roster"><Flag country={ownCountry} /> {myCountry} <em>vs</em> {botCountries.map((c) => <span key={c.name}><Flag country={c} /> {c.name}</span>)}</div>
                    <button className="start-button" onClick={() => startDebate()}>Let’s start the debate <ArrowRight size={16} /></button>
                    <div className="empty-foot">YOUR HOST <strong><Bot size={13} /> ROB THE ROBOT</strong></div>
                  </div>
                ) : (
                  <>
                    {messages.map(renderMessage)}
                    {renderTyping()}
                    {messages.length > 0 && !typing && phase === 'live' && (
                      <div className="conversation-actions"><button onClick={() => say('Point saved to your notes')}><Lightbulb size={14} /> Save a thought</button><span>·</span><button onClick={endDebate}><Volume2 size={14} /> Wrap it up</button></div>
                    )}
                  </>
                )}
              </div>

              {phase === 'ended' ? (
                <div className="ended-bar">
                  <div><strong>Debate ended</strong><span>Thanks for debating{userName.trim() ? `, ${userName.trim()}` : ''}! Keep the same topic and countries, or switch things up.</span></div>
                  <div className="ended-actions">
                    <button className="start-button" onClick={() => startDebate()} disabled={busy}><RefreshCw size={14} /> Start another debate</button>
                    <button className="ghost-button" onClick={() => { resetToSetup(); topicSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>Change topic or countries</button>
                  </div>
                </div>
              ) : (
                <div className="composer">
                  <div className="composer-inner">
                    <button className="add-btn" onClick={() => say('Try adding a source or idea')} aria-label="Add an idea"><Plus size={17} /></button>
                    <input ref={inputRef} aria-label="Your message" value={input} maxLength={MAX_MESSAGE_LENGTH} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && sendMessage()} placeholder={busy ? 'Everyone is thinking…' : live ? 'Share your take… good debates start with you' : 'Type your opening argument, or press start…'} />
                    <button className="mic-btn" onClick={() => say('Voice input is coming soon')} aria-label="Voice input"><Mic size={17} /></button>
                    <button className="send-btn" onClick={sendMessage} aria-label="Send" disabled={busy || !input.trim()}><ArrowUp size={18} /></button>
                  </div>
                  <div className="composer-hint"><span><Sparkles size={12} /> Keep it kind. Stay curious. Name a country to ask it directly.</span><span><kbd>↵</kbd> to send</span></div>
                </div>
              )}
              {roomToast}
            </div>

            <div className="below-room">
              <div className="room-note"><span>✦</span> AI country perspectives are playful and general — they don’t speak for everyone in a country.{status.db ? ' Debates are saved to your debate history.' : ''}</div>
              <button className="next-debate" onClick={nextCountries}><RefreshCw size={13} /> Next country <ArrowRight size={13} /></button>
            </div>
          </section>
          <footer className="footer"><span>Made for curious minds, everywhere <span className="footer-heart">✳</span></span><span>Be curious. Be kind. <span className="globe-mini">◎</span></span></footer>
        </div>
      </main>
      {pageToast}
    </div>
  );
}

export default App;
