import { useState } from 'react';
import { useLoad, ErrorNote, Spinner } from './ui.jsx';
import { LineChart } from './Charts.jsx';
import { fetchPlanSuccess } from '../lib/api.js';

const weekLabel = (iso) => { const [y, m, d] = iso.split('-').map(Number); const dt = new Date(y, m - 1, d); const onejan = new Date(dt.getFullYear(), 0, 1); return `W${Math.ceil((((dt - onejan) / 86400000) + onejan.getDay() + 1) / 7)}`; };

export default function PlanSuccess({ onSources }) {
  const { data, error, reload } = useLoad(fetchPlanSuccess, []);
  const [line, setLine] = useState('success');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const have = data.success != null;
  const series = data.series.map((s) => (s[line] == null ? null : s[line]));
  const labels = data.series.map((s) => weekLabel(s.week));
  const tone = data.tag === 'Change your approach' ? 'warn' : data.tag === 'On track' ? 'good' : 'warn';

  return (
    <div>
      {data.active && <div className="small muted" style={{ marginBottom: 12 }}>{data.active.title}{data.active.proName ? ` · from ${data.active.proName}` : ''}</div>}
      {!have && <div className="note-box" style={{ marginBottom: 12 }}>Your plan success appears once you have ticked off plan blocks and logged a result for a couple of weeks. Keep going in the planner and the weekly check-in.</div>}
      <div className="stat-row">
        <div className="panel pad stat-card"><div className="small muted upper"><span className="dd" style={{ background: 'var(--acc)' }} /> Plan success</div><div className="stat-big">{data.success ?? '–'}</div><div className="small muted">{data.delta != null ? `${data.delta > 0 ? '▲' : data.delta < 0 ? '▼' : '–'} ${Math.abs(data.delta)} · ` : ''}60% result + 40% effort</div></div>
        <div className="panel pad stat-card"><div className="small muted upper"><span className="dd" style={{ background: 'var(--pro)' }} /> Adherence · what you did</div><div className="stat-big">{data.adherence ?? '–'}</div><div className="small muted">plan items ticked</div></div>
        <div className="panel pad stat-card"><div className="small muted upper"><span className="dd" style={{ background: 'var(--soc)' }} /> Result · what you got</div><div className="stat-big">{data.result ?? '–'}</div><div className="small muted">from your logged numbers</div></div>
      </div>

      <div className="care-grid">
        <div className="col">
          <div className="panel pad">
            <div className="row between wrap"><div><div className="card-title">Success over 12 weeks</div><div className="small muted" style={{ marginTop: 3 }}>Weeks with no result logged show effort only.</div></div>
              <div className="seg"><button className={line === 'success' ? 'on' : ''} onClick={() => setLine('success')}>Success</button><button className={line === 'adherence' ? 'on' : ''} onClick={() => setLine('adherence')}>Adherence</button><button className={line === 'result' ? 'on' : ''} onClick={() => setLine('result')}>Result</button></div>
            </div>
            <div style={{ marginTop: 12 }}><LineChart weeks={labels} series={[{ id: "line", color: "var(--acc)", values: series, bold: true }]} h={200} /></div>
          </div>
          <div className="panel pad">
            <div className="card-title">Results you track</div>
            <div className="small muted" style={{ margin: '3px 0 8px' }}>You choose what counts as a result. Add your own on the Targets tab.</div>
            {data.results.length === 0 && <div className="small muted">No results tracked yet.</div>}
            {data.results.map((r) => (
              <div className="sec-line" key={r.id}>
                <span>{r.name}</span>
                <span className="row gap8">{r.value == null ? <span className="muted">not logged</span> : <b>{r.value}{r.unit && r.unit !== '/ 5' ? ` ${r.unit}` : ''} · goal {r.target}</b>}{r.delta != null && <span className={`badge ${r.delta > 0 ? 'ok' : r.delta < 0 ? 'warn' : ''}`}>{r.delta > 0 ? '+' : ''}{r.delta}</span>}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="col">
          <div className="panel pad">
            <div className="row gap12"><div className="orb" style={{ width: 40, height: 40 }}><i /></div><div><div className="card-title" style={{ fontSize: 20 }}>Is your plan working?</div><div className="small muted">Model result, from your own numbers</div></div></div>
            {data.tag && <div style={{ marginTop: 10 }}><span className={`badge ${tone}`}>{data.tag}</span></div>}
            <p className="muted" style={{ fontSize: 13, lineHeight: 1.55, marginTop: 10 }}>{data.message || 'Log a week in the planner and the weekly check-in, and Alber will tell you whether the effort is paying off.'}</p>
            {data.active?.proName && <div className="row gap8" style={{ marginTop: 10 }}><button className="btn-small btn-primary">Ask {data.active.proName.split(' ')[0]} to review</button></div>}
          </div>
          <div className="panel pad">
            <div className="card-title">How this is worked out</div>
            <p className="muted" style={{ fontSize: 13, lineHeight: 1.55, marginTop: 6 }}>Success = 60% result + 40% adherence. Adherence is plan items ticked. Result compares your logged numbers with your goal. A rule decides the message, so the same numbers always give the same answer.</p>
          </div>
          {data.peers != null && (
            <div className="panel pad">
              <div className="card-title">People like you</div>
              <div className="small muted" style={{ margin: '3px 0 10px' }}>Average success of this plan across people who use it.</div>
              <div className="row between small"><span>All people</span><b>{data.peers}%</b></div>
              <div className="track" style={{ height: 8, borderRadius: 5, background: 'var(--track)', overflow: 'hidden', margin: '4px 0 10px' }}><div style={{ width: `${data.peers}%`, height: '100%', background: 'var(--mute)' }} /></div>
              <div className="row between small"><span>You</span><b>{data.success ?? '–'}%</b></div>
              <div className="track" style={{ height: 8, borderRadius: 5, background: 'var(--track)', overflow: 'hidden', marginTop: 4 }}><div style={{ width: `${data.success || 0}%`, height: '100%', background: 'var(--acc)' }} /></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
