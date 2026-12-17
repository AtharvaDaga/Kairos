import { useRef, useState } from 'react';
import { useLoad, ErrorNote, Spinner } from './ui.jsx';
import PlanView from './PlanView.jsx';
import { fetchPlanSources, useStarterPlan, importPlanPdf } from '../lib/api.js';

const fmtDate = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

export default function PlanSources({ onImport, onSuccess }) {
  const { data, error, reload } = useLoad(fetchPlanSources, []);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const starters = data.starters.filter((s) => filter === 'all' || s.type === filter);
  const use = async (key) => { setBusy(key); setErr(''); try { await useStarterPlan(key); reload(); onSuccess?.(); } catch (e) { setErr(e.message); } finally { setBusy(''); } };

  async function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') { setErr('Please choose a PDF file.'); return; }
    setBusy('pdf'); setErr('');
    try {
      const data64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const out = await importPlanPdf(file.name, data64);
      onImport?.(out.id);
    } catch (x) { setErr(x.message); } finally { setBusy(''); if (fileRef.current) fileRef.current.value = ''; }
  }

  const active = data.active;
  return (
    <div>
      {err && <div className="error-note" style={{ marginBottom: 10 }}>{err}</div>}
      <input ref={fileRef} type="file" accept="application/pdf" style={{ display: 'none' }} onChange={onFile} />
            {active && <PlanView />}
      <div className="sources-grid">
        <div className={`panel pad source-card${active && active.source === 'practitioner' ? ' active' : ''}`}>
          <div className="row between"><div className="card-title">From my practitioner</div>{active?.source === 'practitioner' && <span className="badge ok">Active</span>}</div>
          {active?.source === 'practitioner'
            ? <><div className="small muted" style={{ margin: '4px 0 8px' }}>{active.proName} · {active.profession || 'practitioner'}</div><p className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{active.title}. Updated {fmtDate(active.updatedAt)}. Your plan is shown above.</p><div className="row gap8" style={{ marginTop: 10 }}><button className="btn-small" onClick={onSuccess}>Open plan</button></div></>
            : <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 6 }}>Link to a dietitian or psychologist from the Care tab. When they send you a plan, it appears here.</p>}
        </div>
        <div className={`panel pad source-card${active && active.source === 'alber' ? ' active' : ''}`}>
          <div className="row between"><div className="card-title">Made by Alber</div>{active?.source === 'alber' && <span className="badge ok">Active</span>}</div>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, margin: '6px 0 0' }}>Answer a few questions about your goal, body, food and week. Alber builds a plan from your profile and the reviewed library for your region. It is guidance, not medical advice.</p>
          <div className="row gap8" style={{ marginTop: 'auto', paddingTop: 12 }}><button className="btn-small btn-primary" disabled={busy === 'balanced_veg_1800'} onClick={() => use('balanced_veg_1800')}>Start questions</button></div>
        </div>
        <div className={`panel pad source-card${active && active.source === 'imported' ? ' active' : ''}`}>
          <div className="row between"><div className="card-title">My own plan (PDF)</div>{active?.source === 'imported' && <span className="badge ok">Active</span>}</div>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, margin: '6px 0 0' }}>Already have a plan from a clinic or a coach? Upload the PDF. Alber reads it and shows you every line to check before anything is added. Nothing is changed without your OK.</p>
          <div className="row gap8" style={{ marginTop: 'auto', paddingTop: 12 }}><button className="btn-small btn-primary" disabled={busy === 'pdf'} onClick={() => fileRef.current?.click()}>{busy === 'pdf' ? 'Reading…' : 'Import a PDF'}</button></div>
        </div>
      </div>

      <div className="panel pad" style={{ marginTop: 16 }}>
        <div className="row between wrap">
          <div><div className="card-title">Free starter plans</div><div className="small muted" style={{ marginTop: 3 }}>Success is the average across people using the plan (shown once 20 or more have used it).</div></div>
          <div className="seg"><button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All</button><button className={filter === 'diet' ? 'on' : ''} onClick={() => setFilter('diet')}>Diet</button><button className={filter === 'exercise' ? 'on' : ''} onClick={() => setFilter('exercise')}>Exercise</button></div>
        </div>
        <table className="t" style={{ marginTop: 10 }}>
          <thead><tr><th>Plan</th><th>Type</th><th>Success</th><th /></tr></thead>
          <tbody>
            {starters.map((s) => (
              <tr key={s.key}>
                <td><b style={{ color: 'var(--head)' }}>{s.title}</b><div className="small muted">{s.note}</div></td>
                <td className="small">{s.type === 'diet' ? 'Diet' : 'Exercise'}</td>
                <td style={{ minWidth: 120 }}>{s.success == null ? <span className="muted small">–</span> : <span className="row gap8"><div className="track" style={{ flex: 1, height: 7, borderRadius: 4, background: 'var(--track)', overflow: 'hidden' }}><div style={{ width: `${s.success}%`, height: '100%', background: 'var(--acc)' }} /></div><b>{s.success}%</b></span>}</td>
                <td><button className="btn-small" disabled={busy === s.key} onClick={() => use(s.key)}>Use</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="note-box" style={{ marginTop: 14 }}>Every plan is general guidance, not medical advice. If you have a medical condition, check with your doctor first. You accepted this when you joined, and it is shown again before you start any plan.</div>
    </div>
  );
}
