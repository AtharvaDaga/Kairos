import { useState } from 'react';
import { useLoad, ErrorNote, Spinner, Toggle } from './ui.jsx';
import { fetchPractitioner, requestCare } from '../lib/api.js';

const firstName = (n = '') => { const parts = String(n).replace(/\.$/, '').split(' ').filter(Boolean); const t = ['Dr', 'Mr', 'Ms', 'Mrs', 'Prof']; return (parts[0] && t.includes(parts[0].replace('.', '')) ? parts[1] : parts[0]) || n; };

const SHARE_ROWS = [
  ['profile', 'Body and goals'], ['hardPeriods', 'Hard-work periods'], ['food', 'Food preferences'],
  ['exercise', 'Exercise'], ['location', 'Country and city'], ['growth', 'Weekly summary'],
];

export default function PractitionerProfile({ id, onBack, onRequested }) {
  const { data, error, reload } = useLoad(() => fetchPractitioner(id), [id]);
  const [msg, setMsg] = useState('');
  const [shares, setShares] = useState({ profile: true, hardPeriods: true, food: true, exercise: true, location: true, growth: false, wellbeing: false });
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const linked = data.link && data.link.status !== 'declined' && data.link.status !== 'ended';

  async function send() {
    setBusy(true); setErr('');
    try { await requestCare(id, { message: msg, shares: data.kind === 'psychologist' ? { ...shares, wellbeing: true } : shares, accept }); setSent(true); onRequested?.(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div>
      <button className="link-btn" onClick={onBack} style={{ marginBottom: 12 }}>‹ Back to results</button>
      <div className="care-grid">
        <div className="col">
          <div className="panel pad">
            <div className="row gap12"><div className="av lg">{data.name[0]}</div>
              <div><div className="row gap8 wrap" style={{ alignItems: 'baseline' }}><div className="card-title" style={{ fontSize: 24 }}>{data.name}</div><span className="badge ok">Verified</span><span className="badge">{data.proLabel}</span></div>
                <div className="small muted" style={{ marginTop: 2 }}>{data.country === 'IN' ? 'India' : 'Australia'} · {(data.languages || []).join(', ')}</div></div>
            </div>
            <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>{(data.specialties || []).map((s) => <span key={s} className="chip static">{s}</span>)}</div>
            {data.bio && <p className="muted" style={{ marginTop: 12, lineHeight: 1.55 }}>{data.bio}</p>}
          </div>
          <div className="stat-row" style={{ marginBottom: 0 }}>
            <div className="panel pad stat-card"><div className="stat-big">{data.rating ?? '–'}</div><div className="small muted">from {data.reviews} reviews</div></div>
            <div className="panel pad stat-card"><div className="stat-big">{data.success == null ? '–' : `${data.success}%`}</div><div className="small muted">clients' average plan success</div></div>
          </div>
          <div className="panel pad">
            <div className="card-title">Register check</div>
            <div className="sec-line"><span>Register</span><b>{data.register || '—'}</b></div>
            <div className="sec-line"><span>Number</span><b>{data.regNumber || '—'}</b></div>
            <div className="sec-line"><span>Valid to</span><b>{data.validTo ? new Date(data.validTo).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '—'}</b></div>
            <div className="sec-line"><span>Checked by Kairos</span><b>{data.checkedAt ? new Date(data.checkedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</b></div>
            <div className="small muted" style={{ marginTop: 8 }}>Kairos checks the register before a practitioner can accept clients and again before the expiry date. Kairos does not supervise advice given by practitioners.</div>
          </div>
          {(data.reviewList || []).length > 0 && (
            <div className="panel pad">
              <div className="card-title">Reviews</div>
              {data.reviewList.map((r, i) => <Review key={i} r={r} />)}
            </div>
          )}
        </div>
        <div className="col">
          <div className="panel pad">
            {sent || linked ? (
              <div style={{ textAlign: 'center', padding: '16px 0' }}>
                <div className="card-title" style={{ fontSize: 20 }}>{data.link?.status === 'active' ? 'You are linked' : 'Request sent'}</div>
                <p className="muted" style={{ marginTop: 6 }}>{data.link?.status === 'active' ? `${data.name} can see what you chose to share. Manage it from My care team.` : `${data.name} will see what you ticked so she can decide. You can withdraw from My care team.`}</p>
              </div>
            ) : (
              <>
                <div className="card-title">Request {firstName(data.name)}'s service</div>
                <div className="small muted" style={{ margin: '3px 0 10px' }}>{data.kind === 'psychologist' ? 'She' : 'She'} sees what you tick below so she can decide. Nothing else.</div>
                <div className="lbl">A short message</div>
                <textarea rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} style={{ width: '100%' }} placeholder="e.g. I would like a fat loss plan that works in exam season. I can cook for 25 minutes." />
                <div className="lbl" style={{ marginTop: 14 }}>Share with {firstName(data.name)}</div>
                {SHARE_ROWS.map(([key, label]) => (
                  <div className="share-row" key={key}><div><b>{label}</b></div><Toggle on={!!shares[key]} onChange={(v) => setShares((s) => ({ ...s, [key]: v }))} label={label} /></div>
                ))}
                {data.kind === 'psychologist' && <div className="share-row"><div><b>Wellbeing results</b><small>Only shared with a psychologist</small></div><Toggle on disabled label="wellbeing" /></div>}
                <div className="small muted" style={{ margin: '8px 0' }}>Prefilled from My profile and preferences.</div>
                <label className="consent-row" style={{ marginTop: 6 }}>
                  <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
                  <span>I understand plans and advice are general guidance and not medical advice, that I follow them at my own risk, and that practitioners are independent of Kairos. I accept the Terms of Use and Privacy notice.</span>
                </label>
                {err && <div className="error-note" style={{ marginTop: 8 }}>{err}</div>}
                <button className="btn" style={{ marginTop: 12 }} disabled={!accept || busy} onClick={send}>{busy ? 'Sending…' : 'Send request'}</button>
              </>
            )}
          </div>
          <div className="note-box">If she declines or does not reply in 14 days, the summary you sent is removed from her side.</div>
        </div>
      </div>
    </div>
  );
}

function Review({ r }) {
  return (
    <div style={{ padding: '10px 0', borderTop: '1px solid var(--line2)' }}>
      <div className="row between"><b style={{ color: 'var(--head)' }}>{'★'.repeat(r.rating)}<span className="muted">{'★'.repeat(5 - r.rating)}</span></b>{r.weeks != null && <span className="small muted">Linked {r.weeks} weeks</span>}</div>
      {r.body && <div className="small" style={{ marginTop: 3 }}>{r.body}</div>}
    </div>
  );
}
