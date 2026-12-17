import { useEffect, useMemo, useRef, useState } from 'react';
import { addCustomBox, draftPlan, fetchPriorities, savePriorities } from '../lib/api.js';
import { DOMAINS, domainLabel } from '../lib/domains.js';
import { fmtClock } from '../lib/time.js';
import { ErrorNote, Seg, Spinner, useLoad } from '../components/ui.jsx';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEK_TYPES = [['normal', 'Normal'], ['busy', 'Busy · deadlines'], ['light', 'Light'], ['travel', 'Travelling']];
const dayDate = (weekId, i) => {
  const [y, m, d] = weekId.split('-').map(Number);
  return new Date(y, m - 1, d + i).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const END_OPTIONS = Array.from({ length: 33 }, (_, i) => 6 * 60 + i * 30).filter((m) => m <= 22 * 60);

export default function Priorities({ weekId, onWeek, onClose, onBuilt, onSaved }) {
  const { data, error, reload } = useLoad(() => fetchPriorities(weekId), [weekId]);
  const [items, setItems] = useState(null); // [{id,key,title,areaId,hours(manual|null),sub}]
  const [meta, setMeta] = useState({ weekType: 'normal', energy: 'medium', bestTime: ['morning'], include: { meals: true, exercise: true }, notes: '' });
  const [deadlines, setDeadlines] = useState([]);
  const [draft, setDraft] = useState(null);
  const [drafting, setDrafting] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [custom, setCustom] = useState(null);
  const [drag, setDrag] = useState(null);
  const seq = useRef(0);

  // start from the saved priorities (if any)
  useEffect(() => {
    if (!data || items) return;
    const s = data.saved;
    const boxById = Object.fromEntries((data.boxes || []).map((b) => [b.id, b]));
    // this week's own list if it was saved; otherwise the boxes carried over from before (they stay until deleted)
    const fromBox = (b, hours) => ({ id: b.id, key: null, title: b.title, sub: b.sub, areaId: b.areaId, kind: b.kind, domain: b.domain, hours: hours ?? b.hours ?? null, manual: (hours ?? b.hours) != null });
    if (s && !s.skipped && s.items?.length) {
      setItems(s.items.map((i) => fromBox(boxById[i.id] || { id: i.id, title: i.title, areaId: i.areaId, kind: 'hours', domain: 'pro' }, i.hours)));
      setMeta({ weekType: s.weekType || 'normal', energy: s.energy || 'medium', bestTime: Array.isArray(s.bestTime) && s.bestTime.length ? s.bestTime : [s.bestTime || 'morning'].flat(), include: { meals: s.include?.meals !== false, exercise: s.include?.exercise !== false }, notes: s.notes || '' });
      setDeadlines(s.deadlines || []);
    } else {
      setItems((data.boxes || []).map((b) => fromBox(b)));
    }
  }, [data, items]);

  const body = useMemo(() => items && ({
    items: items.map((i, idx) => ({ id: i.id, key: i.key, title: i.title, areaId: i.areaId, hours: i.manual ? i.hours : null, rank: idx + 1 })),
    deadlines: deadlines.map((d) => ({ title: d.title, day: d.day, end: d.end, forId: d.forId || null })),
    ...meta,
  }), [items, deadlines, meta]);

  // live draft
  useEffect(() => {
    if (!body || !body.items.length) { setDraft(null); return undefined; }
    const my = ++seq.current;
    setDrafting(true);
    const t = setTimeout(() => {
      draftPlan(weekId, body).then((d) => { if (my === seq.current) { setDraft(d); setErr(''); } })
        .catch((e) => { if (my === seq.current) { setErr(e.message); setDraft(null); } })
        .finally(() => { if (my === seq.current) setDrafting(false); });
    }, 450);
    return () => clearTimeout(t);
  }, [body, weekId]);

  if (!data || !items) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const areaDom = Object.fromEntries(data.areas.map((a) => [a.id, a.domain]));
  const suggestedHours = Object.fromEntries((draft?.items || []).map((i) => [i.id, i.hours]));
  const dom = (i) => i.domain || areaDom[i.areaId] || 'pro';

  const reorder = (from, to) => {
    if (from === null || from === to || to < 0 || to >= items.length) return;
    const next = [...items]; const [m] = next.splice(from, 1); next.splice(to, 0, m); setItems(next);
  };
  const setHours = (id, delta) => setItems(items.map((i) => (i.id === id ? { ...i, manual: true, hours: Math.max(1, Math.min(40, (i.manual ? i.hours : suggestedHours[i.id] ?? 4) + delta)) } : i)));
  const rename = (id, title) => setItems(items.map((i) => (i.id === id ? { ...i, title: title.slice(0, 40) } : i)));
  const addCustom = async () => {
    const title = custom?.title?.trim();
    if (!title) return;
    setBusy('custom'); setErr('');
    try {
      const { box, questions } = await addCustomBox(title, custom.domain);
      setItems((cur) => [...cur, { id: box.id, key: null, title: box.title, sub: box.sub, areaId: box.areaId, kind: box.kind, domain: box.domain, hours: null, manual: false, drafted: questions.some((x) => x.approved === false) }]);
      setCustom(null);
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };

  async function save(build) {
    setBusy(build ? 'build' : 'save'); setErr('');
    try {
      if (build) {
        await draftPlan(weekId, { ...body, persist: true });
        onBuilt(weekId);
      } else {
        await savePriorities(weekId, body);
        onSaved?.();
      }
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  }
  async function skip() {
    setBusy('skip');
    try { await savePriorities(weekId, { skip: true, items: [] }); onSaved?.(true); } catch (e) { setErr(e.message); } finally { setBusy(''); }
  }

  const cap = draft?.plan?.capacity;
  const strip = (draft?.plan?.blocks || []).filter((b) => b.kind !== 'meal');
  const shape = DAYS.map((_, d) => strip.filter((b) => b.day === d));
  const set = (k, v) => setMeta((m) => ({ ...m, [k]: v }));
  const lastWeek = data.lastWeek;

  return (
    <div className="page prio">
      <div className="row between wrap" style={{ gap: 12 }}>
        <div>
          <h2 className="page-h">{data.isCurrent && data.saved && !data.saved.skipped ? 'Change your priorities for ' : 'What matters most in '}{data.title.split(' of ')[0]}{data.isCurrent && data.saved && !data.saved.skipped ? '' : '?'}</h2>
          <div className="small muted" style={{ marginTop: 5 }}>{data.range} · takes about a minute · you can change them any time{data.isCurrent ? ', even mid-week' : ''}</div>
        </div>
        <div className="row gap8 wrap">
          {onWeek && data.thisWeek && <Seg value={weekId} onChange={onWeek} options={[{ id: data.thisWeek, label: 'This week' }, { id: data.nextWeek, label: 'Next week' }]} />}
          <span className={`badge ${data.saved && !data.saved.skipped ? 'good' : 'warn'}`}>{data.saved && !data.saved.skipped ? 'Set' : data.saved?.skipped ? 'Skipped' : data.boxes?.length ? 'To confirm' : 'Not set yet'}</span>
          <button className="btn-small" onClick={skip} disabled={!!busy}>Skip this week</button>
          {onClose && <button className="btn-small" onClick={onClose}>Close</button>}
        </div>
      </div>

      {data.isCurrent && (
        <div className="note-box" role="note">
          <b>This week is already under way.</b> Changing your priorities re-plans only the days still ahead. Blocks you have ticked, moved or written yourself, and anything already in the past, stay exactly as they are.
        </div>
      )}

      <div className="prio-grid">
        <div className="col">
          <div className="panel pad">
            <div className="row between wrap">
              <div><div className="card-title">1 · What matters most this week?</div><div className="small muted" style={{ marginTop: 3 }}>These boxes stay from week to week until you delete them. Change them any time, add as many as you like. Drag a box to rank it: rank 1 gets the biggest share of your free time.</div></div>
              <span className="badge ok">{items.length} {items.length === 1 ? 'box' : 'boxes'}</span>
            </div>

            {lastWeek?.hasData && (
              <div className="note-box" style={{ marginTop: 12 }}>
                <b>Last week:</b> Life score {lastWeek.life.score === null ? '–' : Math.round(lastWeek.life.score)}{lastWeek.life.delta ? ` (${lastWeek.life.delta > 0 ? '▲' : '▼'} ${Math.abs(lastWeek.life.delta)})` : ''}. {lastWeek.focus[0] ? `${lastWeek.focus[0].name} needs the most attention: ${lastWeek.focus[0].reason}` : ''}
              </div>
            )}

            <div className="pcards">
              {items.map((i, idx) => {
                const rank = idx + 1;
                return (
                  <div key={i.id} className={`pcard on boxcard${drag === idx ? ' dragging' : ''}`} style={{ '--c': `var(--${dom(i)})` }} draggable
                    onDragStart={() => setDrag(idx)} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={() => { reorder(drag, idx); setDrag(null); }}
                    onKeyDown={(e) => { if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); reorder(idx, idx - 1); } if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); reorder(idx, idx + 1); } }}>
                    <div className="row gap8"><span className="dd" /><span className="small muted upper">{domainLabel(dom(i))}</span></div>
                    <div className="rank" title="Drag a box to change its rank">{rank}</div>
                    <input className="box-title" type="text" value={i.title} aria-label="Priority name" onChange={(e) => rename(i.id, e.target.value)} />
                    <p>{i.sub || 'Your own priority'}</p>
                    {i.drafted && <p className="small" style={{ color: 'var(--acc-text)' }}>Alber drafted your check-in questions. You will confirm them in the weekly check-in.</p>}
                    <div className="row between" style={{ marginTop: 'auto' }}>
                      {i.kind === 'days' ? <span className="small muted">every day</span> : (
                        <span className="stepper">
                          <button type="button" aria-label="Fewer hours" onClick={() => setHours(i.id, -1)}>−</button>
                          <b>{i.manual ? i.hours : suggestedHours[i.id] ?? '…'} h</b>
                          <button type="button" aria-label="More hours" onClick={() => setHours(i.id, 1)}>+</button>
                        </span>
                      )}
                      <button type="button" className="icon-btn sm" aria-label={`Delete ${i.title}`} title="Delete this box" onClick={() => setItems(items.filter((x) => x.id !== i.id))}>×</button>
                    </div>
                  </div>
                );
              })}
              {(custom ? (
                <div className="pcard on" style={{ '--c': 'var(--acc)' }}>
                  <input type="text" placeholder="e.g. Learn guitar" value={custom.title} onChange={(e) => setCustom({ ...custom, title: e.target.value })} autoFocus onKeyDown={(e) => e.key === 'Enter' && addCustom()} />
                  <select value={custom.domain} onChange={(e) => setCustom({ ...custom, domain: e.target.value })} aria-label="Kind of priority">
                    {DOMAINS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                  </select>
                  <div className="row gap8"><button className="btn-small btn-primary" onClick={addCustom} disabled={busy === 'custom'}>{busy === 'custom' ? 'Adding…' : 'Add'}</button><button className="btn-small" onClick={() => setCustom(null)}>Cancel</button></div>
                </div>
              ) : <button type="button" className="pcard add" onClick={() => setCustom({ title: '', domain: 'per' })}><div style={{ fontSize: 22 }}>＋</div><div style={{ fontSize: 12.5, fontWeight: 600 }}>Custom priority</div></button>)}
            </div>
            <div className="row gap8 wrap" style={{ marginTop: 14 }}>
              <span className="small muted">Also plan for me:</span>
              <button type="button" aria-pressed={meta.include.meals} className={`chip${meta.include.meals ? ' on' : ''}`} onClick={() => set('include', { ...meta.include, meals: !meta.include.meals })}>{meta.include.meals ? '✓ ' : ''}Meals</button>
              <button type="button" aria-pressed={meta.include.exercise} className={`chip${meta.include.exercise ? ' on' : ''}`} onClick={() => set('include', { ...meta.include, exercise: !meta.include.exercise })}>{meta.include.exercise ? '✓ ' : ''}Exercise</button>
              <span className="small muted">Your fixed commitments are never moved. Daily habits are ticked in the Today tab.</span>
            </div>
          </div>

          <div className="panel pad">
            <div className="card-title">2 · What kind of week is it?</div>
            <div className="two-col" style={{ marginTop: 12, gap: 22 }}>
              <div>
                <div className="lbl">Week type</div>
                <div className="row wrap" style={{ gap: 7 }}>{WEEK_TYPES.map(([id, l]) => <button key={id} type="button" className={`chip${meta.weekType === id ? ' on' : ''}`} onClick={() => set('weekType', id)}>{l}</button>)}</div>
                <div className="lbl" style={{ marginTop: 16 }}>Energy</div>
                <Seg value={meta.energy} onChange={(v) => set('energy', v)} options={[{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }]} />
                <div className="lbl" style={{ marginTop: 16 }}>Best times for hard work <span className="muted" style={{ textTransform: 'none', letterSpacing: 0 }}>(pick all that suit you)</span></div>
                <div className="row" style={{ gap: 7 }}>{[['morning', 'Mornings'], ['afternoon', 'Afternoons'], ['evening', 'Evenings']].map(([id, l]) => <button key={id} type="button" aria-pressed={meta.bestTime.includes(id)} className={`chip${meta.bestTime.includes(id) ? ' on' : ''}`} onClick={() => set('bestTime', meta.bestTime.includes(id) ? (meta.bestTime.length > 1 ? meta.bestTime.filter((x) => x !== id) : meta.bestTime) : [...meta.bestTime, id])}>{l}</button>)}</div>
              </div>
              <div>
                <div className="lbl">Hard deadlines</div>
                {deadlines.map((d, i) => (
                  <div className="deadline" key={i}>
                    <input type="text" value={d.title} placeholder="What is due?" onChange={(e) => setDeadlines(deadlines.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))} />
                    <select value={d.day} onChange={(e) => setDeadlines(deadlines.map((x, k) => (k === i ? { ...x, day: Number(e.target.value) } : x)))} aria-label="Day">{DAYS.map((n, k) => <option key={n} value={k}>{n} {dayDate(weekId, k)}</option>)}</select>
                    <select value={d.end} onChange={(e) => setDeadlines(deadlines.map((x, k) => (k === i ? { ...x, end: Number(e.target.value) } : x)))} aria-label="Time">{END_OPTIONS.map((m) => <option key={m} value={m}>{fmtClock(m)}</option>)}</select>
                    <select value={d.forId || ''} onChange={(e) => setDeadlines(deadlines.map((x, k) => (k === i ? { ...x, forId: e.target.value || null } : x)))} aria-label="For which priority"><option value="">For: rank 1</option>{items.map((it) => <option key={it.id} value={it.id}>For: {it.title}</option>)}</select>
                    <button className="icon-btn sm" aria-label="Remove deadline" onClick={() => setDeadlines(deadlines.filter((_, k) => k !== i))}>×</button>
                  </div>
                ))}
                {deadlines.length < 5 && <button type="button" className="link-btn" style={{ marginTop: 6 }} onClick={() => setDeadlines([...deadlines, { title: '', day: 3, end: 17 * 60, forId: null }])}>＋ Add deadline</button>}
                <div className="lbl" style={{ marginTop: 16 }}>Anything else Alber should know?</div>
                <textarea rows={3} value={meta.notes} placeholder="e.g. Gym only after 6 PM this week. Dad's birthday dinner on Friday." onChange={(e) => set('notes', e.target.value)} style={{ width: '100%' }} />
              </div>
            </div>
          </div>
        </div>

        <div className="panel pad draft">
          <div className="row gap12"><div className="orb" style={{ width: 40, height: 40 }}><i /></div><div><div className="card-title" style={{ fontSize: 22 }}>Alber's draft for {data.title.split(' of ')[0]}</div><div className="small muted">{drafting ? 'updating…' : 'updates as you change the priorities'}</div></div></div>
          {err && <div className="error-note" style={{ marginTop: 12 }}>{err}</div>}
          {!draft && !err && <p className="muted" style={{ marginTop: 14 }}>Pick at least one priority to see the draft.</p>}
          {draft && cap && (
            <>
              <div className="lbl" style={{ marginTop: 14 }}>Your {cap.waking} waking hours</div>
              <div className="capbar">
                <div style={{ width: `${(cap.fixed / cap.waking) * 100}%`, background: 'var(--mute)', opacity: 0.55 }} />
                <div style={{ width: `${(cap.priorities / cap.waking) * 100}%`, background: 'var(--pro)' }} />
                <div style={{ width: `${(cap.health / cap.waking) * 100}%`, background: 'var(--per)' }} />
              </div>
              <div className="row gap12 wrap small" style={{ marginTop: 8 }}>
                <span className="row gap8"><span className="dd" style={{ background: 'var(--mute)' }} />Fixed {Math.round(cap.fixed)} h</span>
                <span className="row gap8"><span className="dd" style={{ background: 'var(--pro)' }} />Priorities {Math.round(cap.priorities)} h</span>
                <span className="row gap8"><span className="dd" style={{ background: 'var(--per)' }} />Health {Math.round(cap.health)} h</span>
                <span className="row gap8"><span className="dd" style={{ background: 'var(--line2)' }} />Free {Math.max(0, Math.round(cap.waking - cap.fixed - cap.priorities - cap.health))} h</span>
              </div>

              <div className="lbl" style={{ marginTop: 14 }}>Shape of the week</div>
              <div className="shape">
                {shape.map((blocks, d) => (
                  <div key={d} className="shape-col"><div className="small muted" style={{ textAlign: 'center', marginBottom: 4 }}>{DAYS[d][0]}</div>
                    <div className="shape-track">
                      {blocks.map((b) => <i key={b.id} title={`${b.title} · ${fmtClock(b.start)}`} style={{ top: `${((b.start - 360) / 960) * 100}%`, height: `${Math.max(3, (b.duration / 960) * 100)}%`, background: `var(--${areaDom[b.area] || 'pro'})` }} />)}
                    </div></div>
                ))}
              </div>

              <div className="lbl" style={{ marginTop: 14 }}>What changes when you accept</div>
              <div className="changes">
                <div><b>Planner</b><span>{draft.plan.summary.blocks} new blocks around what you already have</span></div>
                {meta.include.meals && <div><b>Diet</b><span>{draft.plan.summary.meals} meals planned and a shopping list</span></div>}
                {meta.include.exercise && <div><b>Exercise</b><span>{draft.plan.summary.sessions} sessions + {draft.plan.summary.walks} walks{draft.plan.workouts.heavy ? ` (target ${draft.plan.workouts.target}, lowered for a heavy week)` : ''}</span></div>}
                {draft.plan.tasks.applications > 0 && <div><b>Job tracker</b><span>{draft.plan.tasks.applications} application slots{draft.plan.tasks.followUps ? ` and ${draft.plan.tasks.followUps} follow-ups` : ''}</span></div>}
                {draft.plan.unplaced.length > 0 && <div><b>Could not fit</b><span>{draft.plan.unplaced.map((u) => u.title || u).join(', ')}</span></div>}
              </div>
            </>
          )}
          <div className="row gap8" style={{ marginTop: 'auto', paddingTop: 14 }}>
            <button className="btn ghost" style={{ flex: 1 }} onClick={() => save(false)} disabled={!!busy || !items.length}>{busy === 'save' ? 'Saving…' : 'Save only'}</button>
            <button className="btn" style={{ flex: 1.4 }} onClick={() => save(true)} disabled={!!busy || !items.length || !draft}>{busy === 'build' ? 'Building…' : data.isCurrent ? 'Re-plan the rest of the week →' : 'Build my week →'}</button>
          </div>
          <div className="small muted" style={{ marginTop: 8, textAlign: 'center' }}>You review every block before it is added. Nothing changes until you accept.</div>
        </div>
      </div>
    </div>
  );
}
