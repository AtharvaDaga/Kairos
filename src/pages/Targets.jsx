import { useEffect, useRef, useState } from 'react';
import { addArea, addOutcome, fetchAreas, fetchCapacity, fetchOutcomes, removeArea, removeOutcome, saveArea, saveOnboarding, saveOutcome } from '../lib/api.js';
import { DOMAINS, fmtNum } from '../lib/domains.js';
import { ErrorNote, Modal, Spinner, useLoad } from '../components/ui.jsx';

const dom = (d) => ({ '--c': `var(--${d})` });
const level = (imp) => (imp >= 3 ? 3 : imp >= 2 ? 2 : 1);
const LEVEL_NAME = { 3: 'High', 2: 'Medium', 1: 'Low' };
const BANDS = [['Thriving', '85+', 'good'], ['On track', '70–84', 'ok'], ['Needs focus', '50–69', 'warn'], ['Neglected', 'under 50', 'bad']];

export default function Targets() {
  const { data, error, reload, setData } = useLoad(fetchAreas, []);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState('');
  const timers = useRef({});
  const res = useLoad(() => fetchOutcomes(), []);
  const [addingResult, setAddingResult] = useState(false);
  const cap = useLoad(() => fetchCapacity(), []);

  useEffect(() => { saveOnboarding({ areasDone: true }).catch(() => {}); }, []);

  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const patch = (id, change) => {
    setData({ ...data, areas: data.areas.map((a) => (a.id === id ? { ...a, ...change } : a)) });
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => {
      saveArea(id, change).then(() => { setSaved('Saved'); setTimeout(() => setSaved(''), 1500); }).catch((e) => setSaved(e.message));
    }, 350);
  };

  const hours = (a) => (a.active ? a.target * a.hpu : 0);
  const byDomain = DOMAINS.map((d) => ({ d, h: data.areas.filter((a) => a.domain === d.id).reduce((n, a) => n + hours(a), 0) }));
  const total = byDomain.reduce((n, x) => n + x.h, 0);
  const reserve = 30;
  const slack = data.waking - reserve - total;
  const verdict = slack < 0 ? ['Over capacity', `Your targets need ${Math.round(total)} h but a real week has about ${data.waking - reserve} h once rest, chores and commuting are taken out. Alber will drop the lowest-importance areas first.`, 'bad']
    : slack < 12 ? ['Tight but doable', `Rest, chores and commuting need about ${reserve} h, leaving about ${Math.round(slack)} h of slack. If a week goes sideways, Alber drops the lowest-importance areas first.`, 'warn']
      : ['Comfortable', `You have about ${Math.round(slack)} h of slack after rest, chores and commuting.`, 'good'];

  const patchResult = (id, change) => {
    res.setData({ ...res.data, outcomes: res.data.outcomes.map((o) => (o.id === id ? { ...o, ...change } : o)) });
    clearTimeout(timers.current[`r${id}`]);
    timers.current[`r${id}`] = setTimeout(() => {
      saveOutcome(id, change).then(() => { setSaved('Saved'); setTimeout(() => setSaved(''), 1500); }).catch((e) => setSaved(e.message));
    }, 350);
  };

  return (
    <div className="page targets-grid">
      <div className="panel pad targets-main">
        <div className="row between wrap">
          <div>
            <div className="card-title">Weekly targets</div>
            <div className="small muted" style={{ marginTop: 3 }}>What a good week looks like for you. Each area is scored against its target. Changes save automatically {saved && <b style={{ color: 'var(--acc-text)' }}>· {saved}</b>}</div>
          </div>
          <button className="btn-small btn-primary" onClick={() => setAdding(true)}>+ Add area</button>
        </div>
        <div className="trow head"><span /><span>Area</span><span>Counted as</span><span>Target per week</span><span>Importance</span><span style={{ textAlign: 'right' }}>4-wk avg</span></div>
        {DOMAINS.map((d) => (
          <div key={d.id}>
            <div className="grouphead" style={{ ...dom(d.id), marginTop: 12 }}><span className="dd" />{d.label}</div>
            {data.areas.filter((a) => a.domain === d.id).map((a) => (
              <div className="trow" key={a.id} style={{ ...dom(d.id), opacity: a.active ? 1 : 0.5 }}>
                <span className="dd" />
                <div className="tname">{a.name}</div>
                <div className="small muted">{a.kind === 'hours' ? 'hours' : a.kind === 'days' ? 'days with it done' : 'times'}</div>
                <div className="row" style={{ gap: 8 }}>
                  <button className="icon-btn sm" aria-label={`Lower ${a.name}`} onClick={() => patch(a.id, { target: Math.max(0, a.target - (a.kind === 'hours' ? 1 : 1)) })}>−</button>
                  <input className="num-input" type="number" min="0" step={a.kind === 'hours' ? 0.5 : 1} value={a.target} onChange={(e) => patch(a.id, { target: Number(e.target.value) })} aria-label={`${a.name} target`} />
                  <button className="icon-btn sm" aria-label={`Raise ${a.name}`} onClick={() => patch(a.id, { target: a.target + 1 })}>+</button>
                  <span className="small muted nowrap">{a.unit} / wk</span>
                </div>
                <div className="row" style={{ gap: 5 }}>
                  {[1, 2, 3].map((n) => (
                    <button key={n} className="dot-btn" aria-label={`Importance ${LEVEL_NAME[n]}`} style={{ background: n <= level(a.importance) ? 'var(--c)' : 'var(--track)' }} onClick={() => patch(a.id, { importance: n })} />
                  ))}
                  <span className="small muted" style={{ marginLeft: 4 }}>{LEVEL_NAME[level(a.importance)]}</span>
                </div>
                <div className="small muted" style={{ textAlign: 'right' }}>
                  {a.active ? <>avg <b style={{ color: 'var(--head)' }}>{a.avg4 === null ? '–' : fmtNum(a.avg4)}</b> <button className="link-btn" onClick={() => { removeArea(a.id).then(reload); }} title="Stop tracking this area">hide</button></>
                    : <button className="link-btn" onClick={() => { saveArea(a.id, { active: true }).then(reload); }}>restore</button>}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="col">
        <div className="panel pad">
          <div className="card-title">Weekly capacity check</div>
          <div className="small muted" style={{ margin: '3px 0 12px' }}>Do your targets fit in a real week? Worked out from what you actually finished in past weeks.</div>
          <div className="row between" style={{ marginBottom: 6 }}><span className="big-num" style={{ fontSize: 34 }}>{Math.round(total)} h</span><span className="small muted">of targets, {data.waking} waking hours</span></div>
          <div className="capbar">{byDomain.map(({ d, h }) => <div key={d.id} style={{ width: `${(h / data.waking) * 100}%`, background: `var(--${d.id})` }} title={d.label} />)}</div>
          <div className="row gap12 wrap" style={{ marginTop: 8 }}>{byDomain.map(({ d, h }) => <span className="small row gap8" key={d.id}><span className="dd" style={{ background: `var(--${d.id})` }} />{d.label} {Math.round(h)} h</span>)}</div>
          <Capacity cap={cap.data} fallback={verdict} onApply={(id, target) => patch(id, { target })} names={Object.fromEntries(data.areas.map((a) => [a.id, a.unit]))} />
        </div>

        <div className="panel pad">
          <div className="row between wrap">
            <div><div className="card-title">What you track each week</div><div className="small muted" style={{ margin: '3px 0 8px' }}>Questions built from your priorities. Each week you answer them, and Kairos compares the answers with the time you put in.</div></div>
            <button className="btn-small" onClick={() => setAddingResult(true)}>+ Add a result</button>
          </div>
          {!res.data ? <Spinner /> : DOMAINS.map((d) => {
            const list = res.data.outcomes.filter((o) => o.domain === d.id);
            if (!list.length) return null;
            return (
              <div key={d.id} style={{ marginTop: 10 }}>
                <div className="row gap8 small muted upper"><span className="dd" style={{ background: `var(--${d.id})` }} />{d.label}</div>
                {list.map((o) => (
                  <div key={o.id} className="result-row" style={{ opacity: o.active ? 1 : 0.5 }}>
                    <div><b>{o.question || o.name}</b>{o.source === 'bank' && <span className="badge ok" style={{ marginLeft: 6 }}>Reviewed</span>}{o.source === 'drafted' && <span className="badge warn" style={{ marginLeft: 6 }}>{o.approved ? 'Drafted by Alber' : 'Waiting for your yes'}</span>}<small>{o.kind === 'rating' ? 'Rated 1 to 5 each week' : o.kind === 'percent' ? 'A percentage each week' : `A number${o.unit ? ` (${o.unit})` : ''} each week`}{o.auto ? ' · filled in from your job tracker' : ''}</small></div>
                    <div className="row gap8">
                      <label className="inline-field" style={{ margin: 0 }}><span className="small muted">Goal</span><input type="number" value={o.target} min={o.kind === 'rating' ? 2 : 1} max={o.kind === 'rating' ? 5 : o.kind === 'percent' ? 100 : undefined} step={o.kind === 'rating' ? 0.5 : 1} onChange={(e) => patchResult(o.id, { target: Number(e.target.value) })} style={{ width: 64 }} aria-label={`Goal for ${o.name}`} /></label>
                      {o.active ? <button className="link-btn" onClick={() => patchResult(o.id, { active: false })}>hide</button> : <button className="link-btn" onClick={() => patchResult(o.id, { active: true })}>restore</button>}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          <div className="small muted" style={{ marginTop: 10, lineHeight: 1.5 }}>Everyone measures these differently. Rename the ones that do not fit, change the goals, or add your own.</div>
        </div>

        <div className="panel pad">
          <div className="card-title">How scoring works</div>
          <ul className="how">
            <li><b>Effort</b> for an area = done ÷ target, capped at 100. A block ticked <b>Done</b> counts fully, <b>Partly</b> counts half, <b>Skipped</b> or not ticked counts nothing.</li>
            <li><b>Result</b> = how the thing you tracked turned out against your goal (marks, response rate, how a week felt).</li>
            <li><b>Success</b> of a domain = 40% effort + 60% result. With no result logged yet, it shows effort alone and says so.</li>
            <li><b>Diagnosis</b>: lots of effort with a poor result points at your approach. Little effort with a poor result points at time. Kairos tells you which, with things to try.</li>
          </ul>
          <div style={{ marginTop: 8 }}>{BANDS.map(([n, r, c]) => <div className="row between band-row" key={n}><span className={`badge ${c}`}>{n}</span><span className="muted small">{r}</span></div>)}</div>
        </div>
      </div>

      {addingResult && <AddResult areas={data.areas} onClose={() => setAddingResult(false)} onAdded={() => { setAddingResult(false); res.reload(); }} />}
      {adding && <AddArea onClose={() => setAdding(false)} onAdded={() => { setAdding(false); reload(); }} />}
    </div>
  );
}

function Capacity({ cap, fallback, onApply }) {
  if (!cap) return <Spinner />;
  if (cap.method === 'none') {
    return (
      <>
        <div className={`verdict ${fallback[2]}`}><b>{fallback[0]}.</b> {fallback[1]}</div>
        <div className="small muted" style={{ marginTop: 10, lineHeight: 1.5 }}>Once you have ticked off two weeks of blocks, this panel switches to your own numbers: how much you really finish in a week.</div>
      </>
    );
  }
  const tone = cap.verdict === 'over' ? 'bad' : cap.verdict === 'stretch' ? 'warn' : 'good';
  const max = Math.max(1, ...cap.history.map((h) => Math.max(h.planned, h.done)));
  const lower = cap.areas.filter((a) => a.suggestion?.kind === 'lower');
  return (
    <>
      <div className={`verdict ${tone}`}>
        <b>{cap.verdict === 'over' ? 'More than you usually finish.' : cap.verdict === 'stretch' ? 'A stretch.' : 'Fits.'}</b>{' '}
        You usually finish about <b>{fmtNum(cap.expected)} h</b> of planned work. In 8 of 10 weeks you reach at least <b>{fmtNum(cap.reliable)} h</b>, and your best weeks reach about {fmtNum(cap.typical.hi)} h. This week asks for {fmtNum(cap.plan)} h.
      </div>
      <div className="lbl" style={{ marginTop: 14 }}>Planned and finished, recent weeks</div>
      <div className="capbars" role="img" aria-label="Planned and finished hours for recent weeks">
        {cap.history.map((h) => (
          <div key={h.week} className="capbars-col" title={`${h.week}: planned ${h.planned} h, finished ${h.done} h`}>
            <div className="capbars-pair"><i style={{ height: `${(h.planned / max) * 100}%`, background: 'var(--line2)' }} /><i style={{ height: `${(h.done / max) * 100}%`, background: 'var(--acc)' }} /></div>
            <span className="small muted">{h.week.slice(5).replace('-', '/')}</span>
          </div>
        ))}
      </div>
      <div className="row gap12 small muted" style={{ marginTop: 6 }}><span className="row gap8"><span className="dd" style={{ background: 'var(--line2)' }} />Planned</span><span className="row gap8"><span className="dd" style={{ background: 'var(--acc)' }} />Finished</span></div>
      {lower.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="lbl">Targets you usually do not reach</div>
          {lower.map((a) => (
            <div className="result-row" key={a.id}>
              <div><b>{a.name}</b><small>Target {fmtNum(a.target)}, you usually reach {fmtNum(a.usual)}</small></div>
              <span className="row gap8"><button className="btn-small btn-primary" onClick={() => onApply(a.id, a.suggestion.target)}>Set {fmtNum(a.suggestion.target)}</button></span>
            </div>
          ))}
          <div className="small muted" style={{ marginTop: 6 }}>Areas you marked High importance are never lowered for you. Leave a target as it is if you want to keep stretching.</div>
        </div>
      )}
      {cap.effects.length > 0 && (
        <div className="small" style={{ marginTop: 12, lineHeight: 1.5 }}><b>What Alber learned about you:</b> {cap.effects.map((e) => `${e.label.toLowerCase()} ${e.hours > 0 ? '+' : ''}${fmtNum(e.hours)} h`).join(', ')}.</div>
      )}
      <div className="small muted" style={{ marginTop: 10, lineHeight: 1.5 }}>{cap.method === 'ridge' ? `Based on your last ${cap.weeks} weeks and what kind of weeks they were.` : `Based on your last ${cap.weeks} weeks, counting recent ones more. It learns more about busy and quiet weeks after about 8 weeks.`}</div>
    </>
  );
}

function AddArea({ onClose, onAdded }) {
  const [f, setF] = useState({ name: '', domain: 'pro', kind: 'hours', target: 3, importance: 2 });
  const [err, setErr] = useState('');
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  async function go(e) {
    e.preventDefault();
    try { await addArea(f); onAdded(); } catch (x) { setErr(x.message); }
  }
  return (
    <Modal title="Add an area" onClose={onClose}>
      <form onSubmit={go} className="form-grid">
        <label>Name<input type="text" value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus placeholder="e.g. Learn guitar" /></label>
        <label>Domain<select value={f.domain} onChange={(e) => set('domain', e.target.value)}>{DOMAINS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
        <label>Counted as<select value={f.kind} onChange={(e) => set('kind', e.target.value)}><option value="hours">Hours</option><option value="days">Days it got done</option><option value="count">Number of times</option></select></label>
        <label>Target per week<input type="number" min="1" value={f.target} onChange={(e) => set('target', e.target.value)} /></label>
        <label>Importance<select value={f.importance} onChange={(e) => set('importance', Number(e.target.value))}><option value={3}>High</option><option value={2}>Medium</option><option value={1}>Low</option></select></label>
        {err && <div className="error-note">{err}</div>}
        <div className="row gap8" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn-small" onClick={onClose}>Cancel</button><button className="btn-small btn-primary" type="submit" disabled={!f.name.trim()}>Add area</button></div>
      </form>
    </Modal>
  );
}

function AddResult({ areas, onClose, onAdded }) {
  const [f, setF] = useState({ name: '', domain: 'per', kind: 'rating', target: 4, areaId: '' });
  const [err, setErr] = useState('');
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const kindChange = (k) => setF((x) => ({ ...x, kind: k, target: k === 'rating' ? 4 : k === 'percent' ? 70 : 1 }));
  async function go(e) {
    e.preventDefault();
    try { await addOutcome({ ...f, areaId: f.areaId || null }); onAdded(); } catch (x) { setErr(x.message); }
  }
  return (
    <Modal title="Add a result to track" onClose={onClose}>
      <form onSubmit={go} className="form-grid">
        <label className="wide">What do you want to track?<input type="text" value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus placeholder="e.g. Coffee dates enjoyed, or Sleep quality" /></label>
        <label>Part of life<select value={f.domain} onChange={(e) => set('domain', e.target.value)}>{DOMAINS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
        <label>How do you measure it?<select value={f.kind} onChange={(e) => kindChange(e.target.value)}><option value="rating">How it felt, 1 to 5</option><option value="percent">A percentage</option><option value="number">A number</option></select></label>
        <label>Your goal<input type="number" min="1" step={f.kind === 'rating' ? 0.5 : 1} value={f.target} onChange={(e) => set('target', e.target.value)} /></label>
        <label>Linked effort<select value={f.areaId} onChange={(e) => set('areaId', e.target.value)}><option value="">None</option>{areas.filter((a) => a.active && a.domain === f.domain).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        {err && <div className="error-note wide">{err}</div>}
        <div className="row gap8 wide" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn-small" onClick={onClose}>Cancel</button><button className="btn-small btn-primary" type="submit" disabled={!f.name.trim()}>Add</button></div>
      </form>
    </Modal>
  );
}
