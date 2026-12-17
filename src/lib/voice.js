// Alber's voice: the browser's built-in speech synthesis (he talks) and speech
// recognition (you talk). Both are free and run without any extra setup, but
// speech *recognition* needs Chrome or Edge (the Electron desktop shell can't do it).

export const speechOutSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

const RecognitionCtor = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const speechInSupported = Boolean(RecognitionCtor);

/** Voices load asynchronously in Chromium; resolve once they exist. */
export function loadVoices() {
  if (!speechOutSupported) return Promise.resolve([]);
  return new Promise((resolve) => {
    const now = window.speechSynthesis.getVoices();
    if (now.length) return resolve(now);
    const done = () => resolve(window.speechSynthesis.getVoices());
    window.speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500);
    return undefined;
  });
}

const PREFERRED = [/natural/i, /guy|ryan|davis|eric|christopher|brian|andrew/i, /google uk english male/i, /daniel|oliver|alex|david|mark|george/i];

/** Best-sounding English voice available; Alber prefers a calm male-leaning one. */
export function pickDefaultVoice(voices) {
  const en = voices.filter((v) => /^en([-_]|$)/i.test(v.lang));
  const pool = en.length ? en : voices;
  for (const re of PREFERRED) {
    const hit = pool.find((v) => re.test(v.name));
    if (hit) return hit;
  }
  return pool.find((v) => v.default) || pool[0] || null;
}

/** Remove markdown, bullets and emoji so the voice reads naturally. */
export function toSpeakable(text) {
  return String(text)
    .replace(/[•·▪●]/g, '')
    .replace(/\*\*?|__|`|#+\s/g, '')
    .replace(/(\d)\s*[–-]\s*(\d)/g, '$1 to $2')
    .replace(/(\d{1,2}(?::\d{2})?\s?[AP]M)\s*[–-]\s*(?=\d)/gi, '$1 to ')
    .replace(/\b(\d+)h\b/g, '$1 hours')
    .replace(/\b(\d+)m\b/g, '$1 minutes')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function chunks(text) {
  // Chromium cuts long utterances short, so speak sentence by sentence.
  const parts = text.match(/[^.!?]+[.!?]*/g) || [text];
  const out = [];
  let cur = '';
  for (const p of parts) {
    if ((cur + p).length > 180 && cur) { out.push(cur.trim()); cur = p; } else cur += p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

let speakToken = 0;

export function stopSpeaking() {
  speakToken++;
  if (speechOutSupported) window.speechSynthesis.cancel();
}

export function speak(text, { voice, rate = 1, pitch = 1, onStart, onEnd } = {}) {
  if (!speechOutSupported) { onEnd?.(); return; }
  stopSpeaking();
  const token = speakToken;
  const parts = chunks(toSpeakable(text));
  if (!parts.length) { onEnd?.(); return; }
  let i = 0;
  const next = () => {
    if (token !== speakToken) return;
    if (i >= parts.length) { onEnd?.(); return; }
    const u = new SpeechSynthesisUtterance(parts[i++]);
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.rate = rate;
    u.pitch = pitch;
    if (i === 1) u.onstart = () => token === speakToken && onStart?.();
    u.onend = next;
    u.onerror = () => { if (token === speakToken) onEnd?.(); };
    window.speechSynthesis.speak(u);
  };
  next();
}

/**
 * Push-to-talk recognition. Returns { start, stop } or null if unsupported.
 * onInterim(text) streams what you are saying; onFinal(text) fires once.
 */
export function createRecognizer({ onInterim, onFinal, onEnd, onError }) {
  if (!RecognitionCtor) return null;
  const rec = new RecognitionCtor();
  rec.lang = navigator.language || 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = '';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    if (interim) onInterim?.(finalText + interim);
  };
  rec.onerror = (e) => onError?.(e.error);
  rec.onend = () => {
    const t = finalText.trim();
    finalText = '';
    if (t) onFinal?.(t);
    onEnd?.();
  };
  return {
    start: () => { finalText = ''; rec.start(); },
    stop: () => rec.stop(),
    abort: () => rec.abort(),
  };
}
