import { useEffect, useRef, useState } from 'react';
import { fetchCareThread, sendCareMessage } from '../lib/api.js';

const fmt = (s) => new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// A message thread for one care link. Polls for new messages every few seconds while open.
export default function Chat({ linkId, kind, canSend = true, onSeen }) {
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const last = useRef(0);
  const seenRef = useRef(onSeen);
  seenRef.current = onSeen;

  // Only linkId is a dependency, so an inbox refresh (which changes onSeen's identity) never resets the thread.
  useEffect(() => {
    let off = false;
    setMsgs([]); last.current = 0;
    const load = async () => {
      try {
        const r = await fetchCareThread(linkId, last.current);
        if (off) return;
        if (r.messages.length) {
          last.current = r.messages[r.messages.length - 1].id;
          setMsgs((cur) => [...cur, ...r.messages.filter((m) => !cur.some((c) => c.id === m.id))]);
          if (r.messages.some((m) => !m.mine)) seenRef.current?.();
        }
        setErr('');
      } catch (e) { if (!off) setErr(e.message); }
    };
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 5000);
    return () => { off = true; clearInterval(t); };
  }, [linkId]);

  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs.length]);

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setErr('');
    try {
      const { message } = await sendCareMessage(linkId, body);
      last.current = Math.max(last.current, message.id);
      setMsgs((cur) => (cur.some((c) => c.id === message.id) ? cur : [...cur, message]));
      setText('');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="chat">
      <div className="chat-list" ref={box}>
        {msgs.length === 0 && <div className="small muted" style={{ textAlign: 'center', padding: '18px 0' }}>No messages yet. Write the first one below.</div>}
        {msgs.map((m) => (
          <div key={m.id} className={`chat-msg ${m.mine ? 'mine' : 'theirs'}`}>
            <div className="chat-bubble">{m.body}</div>
            <div className="chat-time">{fmt(m.at)}{m.mine && m.read ? ' · seen' : ''}</div>
          </div>
        ))}
      </div>
      {err && <div className="error-note" style={{ margin: '8px 0 0' }}>{err}</div>}
      {canSend ? (
        <div className="chat-send">
          <textarea rows={2} value={text} placeholder="Write a message. Enter to send, Shift+Enter for a new line." onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button className="btn-small btn-primary" onClick={send} disabled={busy || !text.trim()}>Send</button>
        </div>
      ) : <div className="small muted" style={{ marginTop: 10 }}>This link has ended, so the thread is read only.</div>}
      <div className="small muted" style={{ marginTop: 8 }}>
        {kind === 'psychologist' ? 'Messages are not monitored all day. If you are in crisis or in danger, contact local emergency services or a crisis line instead of writing here.' : 'Messages are for plan questions and updates, not emergencies. Only you and your practitioner can read this thread. The Kairos admin cannot.'}
      </div>
    </div>
  );
}
