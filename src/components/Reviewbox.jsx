import { useState } from 'react';
import { useLoad } from './ui.jsx';
import { fetchMyReview, reviewPractitioner } from '../lib/api.js';

export default function ReviewBox({ proId, proName }) {
  const { data, reload } = useLoad(() => fetchMyReview(proId), [proId]);
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [reached, setReached] = useState(null);
  const [body, setBody] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const mine = data?.review;

  function start() { setRating(mine?.rating || 0); setReached(mine?.reached ?? null); setBody(mine?.body || ''); setErr(''); setOpen(true); }
  async function save() {
    if (!rating) return setErr('Choose 1 to 5 stars.');
    setBusy(true); setErr('');
    try { await reviewPractitioner(proId, { rating, reached, body }); setOpen(false); reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  if (!open) {
    return (
      <div className="row between wrap" style={{ gap: 8, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line2)' }}>
        <div className="small muted">{mine ? <>Your rating: <b style={{ color: 'var(--head)' }}>{'★'.repeat(mine.rating)}{'☆'.repeat(5 - mine.rating)}</b>{mine.body ? ` · "${mine.body.slice(0, 70)}${mine.body.length > 70 ? '…' : ''}"` : ''}</> : `You have not rated ${proName} yet.`}</div>
        <button className="btn-small" onClick={start}>{mine ? 'Edit my review' : 'Rate and review'}</button>
      </div>
    );
  }
  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line2)' }}>
      <div className="lbl">Rate {proName}</div>
      <div className="row gap8" style={{ margin: '6px 0 10px' }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-label={`${n} stars`} onClick={() => setRating(n)} style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 28, lineHeight: 1, padding: 0, color: n <= rating ? 'var(--acc)' : 'var(--mute)' }}>{n <= rating ? '★' : '☆'}</button>
        ))}
      </div>
      <div className="small muted" style={{ marginBottom: 4 }}>Did you reach the goal you set with them?</div>
      <div className="seg" style={{ marginBottom: 10 }}>
        <button type="button" className={reached === true ? 'on' : ''} onClick={() => setReached(true)}>Yes</button>
        <button type="button" className={reached === false ? 'on' : ''} onClick={() => setReached(false)}>Not yet</button>
        <button type="button" className={reached === null ? 'on' : ''} onClick={() => setReached(null)}>Prefer not to say</button>
      </div>
      <textarea rows={3} style={{ width: '100%' }} maxLength={600} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Your review (optional). Other people will read this on their profile." />
      {err && <div className="error-note" style={{ marginTop: 8 }}>{err}</div>}
      <div className="row gap8" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
        <button className="btn-small" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn-small btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Submit review'}</button>
      </div>
    </div>
  );
}