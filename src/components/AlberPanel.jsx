import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { askAlber } from '../lib/api.js';
import {
  createRecognizer,
  loadVoices,
  pickDefaultVoice,
  speak,
  speechInSupported,
  speechOutSupported,
  stopSpeaking,
} from '../lib/voice.js';
import { MicIcon, SendIcon, SlidersIcon, SpeakerIcon, SpeakerOffIcon, StopIcon } from './Icons.jsx';
import { sameDay, addDays } from '../lib/time.js';

const LS = { speak: 'alber-speak', voice: 'alber-voice', rate: 'alber-rate' };

function lsGet(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}
function lsSet(key, value) {
  try { window.localStorage.setItem(key, String(value)); } catch { /* optional */ }
}

const CHIPS = [
  { label: 'What should I eat?', text: 'What should I eat?' },
  { label: 'Quick workout', text: 'Give me a quick workout that fits my day' },
  { label: 'Fix my busy day', text: 'I have a long busy day. How do I manage it?' },
  { label: 'Brief my day', text: 'Brief my day' },
];

let msgSeq = 0;
const mk = (role, content, extra = {}) => ({ id: `m${++msgSeq}`, role, content, ...extra });

export default function AlberPanel({ tasks, weekStart, config, userName, weekLabel }) {
  const [messages, setMessages] = useState(() => [
    mk('assistant', "Hi, I'm Alber, your day coach. I can see your schedule, so ask me what to eat, how to fit in a workout, or how to get through a long, busy day."),
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState('');
  const [brain, setBrain] = useState('');
  const [speakOn, setSpeakOn] = useState(() => lsGet(LS.speak, '1') === '1');
  const [voices, setVoices] = useState([]);
  const [voiceName, setVoiceName] = useState(() => lsGet(LS.voice, ''));
  const [rate, setRate] = useState(() => Number(lsGet(LS.rate, '1')) || 1);
  const [showSettings, setShowSettings] = useState(false);

  const scrollRef = useRef(null);
  const recRef = useRef(null);
  const speakOnRef = useRef(speakOn);
  speakOnRef.current = speakOn;

  useEffect(() => {
    loadVoices().then(setVoices);
    return () => { stopSpeaking(); recRef.current?.abort?.(); };
  }, []);

  const englishVoices = useMemo(() => {
    const en = voices.filter((v) => /^en([-_]|$)/i.test(v.lang));
    return en.length ? en : voices;
  }, [voices]);

  const voice = useMemo(
    () => voices.find((v) => v.name === voiceName) || pickDefaultVoice(voices),
    [voices, voiceName],
  );

  // New reply: show it from its first line. Otherwise stick to the bottom.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const last = el.lastElementChild;
    if (!busy && last && last.classList.contains('bot') && messages.length > 1) {
      el.scrollTop = Math.max(0, last.offsetTop - 6);
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, busy]);

  const buildContext = useCallback(() => {
    const now = new Date();
    let todayIndex = null;
    for (let i = 0; i < 7; i++) if (sameDay(addDays(weekStart, i), now)) todayIndex = i;
    return {
      userName,
      weekLabel,
      todayIndex,
      nowMin: now.getHours() * 60 + now.getMinutes(),
      startHour: config.startHour,
      endHour: config.endHour,
      tasks: tasks
        .filter((t) => !t.isExample)
        .map((t) => ({ day: t.day, start: t.start, duration: t.duration, title: t.title, notes: t.notes, priority: t.priority, category: t.category })),
    };
  }, [tasks, weekStart, config, userName, weekLabel]);

  const say = useCallback((text) => {
    if (!speakOnRef.current || !speechOutSupported) return;
    speak(text, {
      voice,
      rate,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
    });
  }, [voice, rate]);

  const send = useCallback(async (raw) => {
    const text = String(raw || '').trim();
    if (!text || busy) return;
    stopSpeaking();
    setSpeaking(false);
    setNotice('');
    setInput('');
    const history = messages.slice(-8).map((m) => ({ role: m.role, content: m.content }));
    setMessages((m) => [...m, mk('user', text)]);
    setBusy(true);
    try {
      const { reply, brain: who } = await askAlber({ message: text, history, context: buildContext() });
      setBrain(who || '');
      setMessages((m) => [...m, mk('assistant', reply)]);
      say(reply);
    } catch {
      setMessages((m) => [
        ...m,
        mk('assistant', "I can't reach the planner's local server right now. Make sure the app's backend is running (the app starts it for you; in a terminal, `npm run server`) and try again.", { error: true }),
      ]);
    } finally {
      setBusy(false);
    }
  }, [busy, messages, buildContext, say]);

  function toggleMic() {
    setNotice('');
    if (!speechInSupported) {
      setNotice('Voice input needs Chrome or Edge. In the desktop app, type to Alber; he will still talk back.');
      return;
    }
    if (listening) { recRef.current?.stop(); return; }
    stopSpeaking();
    setSpeaking(false);
    const rec = createRecognizer({
      onInterim: (t) => setInput(t),
      onFinal: (t) => { setInput(''); send(t); },
      onEnd: () => setListening(false),
      onError: (code) => {
        setListening(false);
        if (code === 'not-allowed' || code === 'service-not-allowed') setNotice('Microphone access is blocked. Allow the mic for this app and try again.');
        else if (code === 'network') setNotice("Voice input isn't available in the desktop app. Open the browser version in Chrome or Edge for it, or just type.");
        else if (code === 'audio-capture') setNotice('No microphone found.');
        else if (code !== 'no-speech' && code !== 'aborted') setNotice(`Voice input error: ${code}`);
      },
    });
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }

  function toggleSpeak() {
    const next = !speakOn;
    setSpeakOn(next);
    lsSet(LS.speak, next ? '1' : '0');
    if (!next) { stopSpeaking(); setSpeaking(false); }
  }

  const state = listening ? 'listening' : busy ? 'thinking' : speaking ? 'speaking' : 'idle';
  const status = {
    listening: 'listening…',
    thinking: 'thinking…',
    speaking: 'speaking…',
    idle: 'your day coach',
  }[state];

  return (
    <section className={`panel alber state-${state}`} aria-label="Alber, your day coach">
      <div className="alber-head">
        <button
          type="button"
          className="orb-btn"
          onClick={() => { if (speaking) { stopSpeaking(); setSpeaking(false); } }}
          aria-label={speaking ? 'Stop Alber talking' : 'Alber'}
          title={speaking ? 'Click to stop' : 'Alber'}
        >
          <span className="orb"><i /></span>
        </button>
        <div className="alber-id">
          <h2>Alber</h2>
          <p className={`alber-status ${state}`}>{state !== 'idle' && <span className="live-dot" />}{status}</p>
        </div>
        <div className="alber-actions">
          {speaking && (
            <button type="button" className="icon-btn sm" onClick={() => { stopSpeaking(); setSpeaking(false); }} aria-label="Stop talking" title="Stop talking">
              <StopIcon size={13} />
            </button>
          )}
          <button
            type="button"
            className={`icon-btn sm${speakOn ? '' : ' muted'}`}
            onClick={toggleSpeak}
            aria-label={speakOn ? 'Mute Alber' : 'Unmute Alber'}
            aria-pressed={speakOn}
            title={speakOn ? 'Alber speaks his replies (click to mute)' : 'Alber is muted (click to unmute)'}
          >
            {speakOn ? <SpeakerIcon size={15} /> : <SpeakerOffIcon size={15} />}
          </button>
          <button
            type="button"
            className={`icon-btn sm${showSettings ? ' on' : ''}`}
            onClick={() => setShowSettings((s) => !s)}
            aria-label="Voice settings"
            aria-expanded={showSettings}
            title="Voice settings"
          >
            <SlidersIcon size={15} />
          </button>
        </div>
      </div>

      {showSettings && (
        <div className="alber-settings">
          {!speechOutSupported ? (
            <p>Speech isn't supported in this browser.</p>
          ) : (
            <>
              <label>
                <span>Voice</span>
                <select
                  value={voice?.name || ''}
                  onChange={(e) => { setVoiceName(e.target.value); lsSet(LS.voice, e.target.value); }}
                >
                  {englishVoices.map((v) => (
                    <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
                  ))}
                </select>
              </label>
              <label>
                <span>Speed {rate.toFixed(1)}×</span>
                <input
                  type="range"
                  min="0.7"
                  max="1.4"
                  step="0.1"
                  value={rate}
                  onChange={(e) => { const v = Number(e.target.value); setRate(v); lsSet(LS.rate, v); }}
                />
              </label>
              <button
                type="button"
                className="btn-small"
                onClick={() => speak('Hi, I am Alber. This is how I sound.', { voice, rate, onStart: () => setSpeaking(true), onEnd: () => setSpeaking(false) })}
              >
                Test voice
              </button>
            </>
          )}
        </div>
      )}

      <div className="alber-messages" ref={scrollRef} aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`msg ${m.role === 'user' ? 'me' : 'bot'}${m.error ? ' error' : ''}`}>{m.content}</div>
        ))}
        {busy && <div className="msg bot typing" aria-label="Alber is thinking"><span /><span /><span /></div>}
      </div>

      <div className={`wave${state === 'speaking' || state === 'listening' ? ' active' : ''}`} aria-hidden="true">
        {Array.from({ length: 22 }, (_, i) => <u key={i} style={{ '--i': i }} />)}
      </div>

      <div className="chips">
        {CHIPS.map((c) => (
          <button key={c.label} type="button" className="chip" onClick={() => send(c.text)} disabled={busy}>
            {c.label}
          </button>
        ))}
      </div>

      {notice && <p className="alber-notice" role="status">{notice}</p>}

      <form
        className={`alber-input${listening ? ' listening' : ''}`}
        onSubmit={(e) => { e.preventDefault(); send(input); }}
      >
        <button
          type="button"
          className={`mic${listening ? ' on' : ''}`}
          onClick={toggleMic}
          aria-label={listening ? 'Stop listening' : 'Talk to Alber'}
          aria-pressed={listening}
          title={speechInSupported ? (listening ? 'Stop listening' : 'Talk to Alber') : 'Voice input needs Chrome or Edge'}
        >
          <MicIcon size={16} />
        </button>
        <input
          type="text"
          value={input}
          placeholder={listening ? 'Listening…' : 'Ask Alber anything…'}
          onChange={(e) => setInput(e.target.value)}
          aria-label="Message Alber"
        />
        <button type="submit" className="send" disabled={busy || !input.trim()} aria-label="Send">
          <SendIcon size={16} />
        </button>
      </form>

      <p className="alber-brain">{brain ? `Brain: ${brain}` : 'Brain: ready'}</p>
    </section>
  );
}
