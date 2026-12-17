import { useContext, useMemo, useState } from 'react';
import { AreasContext } from '../lib/areasContext.js';
import { applyRoom, freeGaps, planRoom } from '../lib/makeRoom.js';
import { fmtClock, isoDate } from '../lib/time.js';
import { Modal } from './ui.jsx';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PRESETS = [
  { id: 'chill', label: 'Chill', title: 'Chill', category: 'personal', area: null },
  { id: 'hang', label: 'Hang out', title: 'Hang out with friends', category: 'personal', area: 'fam' },
  { id: 'shift', label: 'Extra shift', title: 'Extra shift', category: 'work', area: 'job' },
  { id: 'other', label: 'Something else', title: '', category: 'personal', area: null },
];
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMin = (v) => { const [h, m] = String(v).split(':').map(Number); return h * 60 + (m || 0); };
const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

/**
 * "Free time" on the Today tab. Shows today's free gaps, and lets you put something into the week that is not
 * on your priority list (rest, friends, an extra shift). Anything Kairos planned that is in the way is moved to
 * another free slot; what you wrote yourself or already ticked is never moved.
 */
export default function FreeTime({ tasks, weekStart, config, makeId, onApply }) {
  const areas = useContext(AreasContext);
  const [draft, setDraft] = useState(null);
  const now = new Date();
  const todayIdx = (now.getDay() + 6) % 7;
  const thisMonday = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - todayIdx));
  const isCurrent = isoDate(weekStart) === thisMonday;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const dayStart = config.startHour * 60;
  const dayEnd = config.endHour * 60;
  const gaps = useMemo(() => (isCurrent ? freeGaps(tasks, todayIdx, { from: Math.max(dayStart, Math.ceil(nowMin / 15) * 15), to: dayEnd, min: 30 }) : []), [tasks, isCurrent, todayIdx, nowMin, dayStart, dayEnd]);

  const open = (preset, gap) => {
    const p = PRESETS.find((x) => x.id === preset) || PRESETS[0];
    let day = isCurrent ? todayIdx : 0;
    let start = gap ? gap.start : Math.max(dayStart, Math.ceil((isCurrent ? nowMin : 12 * 60) / 15) * 15);
    // nothing sensible is left today: offer the start of tomorrow instead
    if (!gap && isCurrent && start + 60 > dayEnd) { day = Math.min(6, todayIdx + 1); start = dayStart; }
    const len = gap ? Math.min(gap.len, p.id === 'shift' ? 240 : 120) : 60;
    setDraft({ preset: p.id, title: p.title, category: p.category, area: p.area, day, start, end: Math.min(1440, start + len) });
  };

  if (!isCurrent && isoDate(weekStart) < thisMonday) return null;

  return (
    <section className="panel pad">
      <div className="card-title" style={{ fontSize: 20 }}>Free time and changes</div>
      <p className="small muted" style={{ margin: '4px 0 10px', lineHeight: 1.5 }}>
        Got a gap, want a break, or picked up an extra shift? Add it here. Blocks Kairos planned that are in the way move to another free slot.
      </p>
      {isCurrent && (gaps.length ? gaps.slice(0, 4).map((g) => (
        <div key={g.start} className="gap-row">
          <div><b>{fmtClock(g.start)} – {fmtClock(g.end)}</b><small>{dur(g.len)} free today</small></div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {PRESETS.slice(0, 2).map((p) => <button key={p.id} type="button" className="btn-small" onClick={() => open(p.id, g)}>{p.label}</button>)}
            <button type="button" className="btn-small" onClick={() => open('other', g)}>Other</button>
          </div>
        </div>
      )) : <p className="small muted">No free gap of 30 minutes or more is left today.</p>)}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button type="button" className="btn-small btn-primary" onClick={() => open('shift')}>Extra shift or something came up</button>
        <button type="button" className="btn-small" onClick={() => open('chill')}>Take time off to chill</button>
      </div>
      {draft && <AddModal draft={draft} setDraft={setDraft} tasks={tasks} areas={areas} isCurrent={isCurrent} todayIdx={todayIdx} nowMin={nowMin} dayStart={dayStart} dayEnd={dayEnd} makeId={makeId} onApply={(next) => { onApply(next); setDraft(null); }} />}
    </section>
  );
}

function AddModal({ draft, setDraft, tasks, areas, isCurrent, todayIdx, nowMin, dayStart, dayEnd, makeId, onApply }) {
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const valid = draft.title.trim() && draft.end - draft.start >= 15 && draft.end <= 1440;
  const block = {
    id: makeId(), day: draft.day, start: draft.start, duration: Math.max(15, draft.end - draft.start), title: draft.title.trim() || 'Untitled', notes: '', priority: false,
    category: draft.category, area: draft.area && areas[draft.area] ? draft.area : null, status: 'planned', source: 'user',
  };
  const plan = useMemo(
    () => planRoom({ tasks, block, now: { day: isCurrent ? todayIdx : 0, min: isCurrent ? nowMin : 0 }, dayStart, dayEnd }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, draft.day, draft.start, draft.end, isCurrent, todayIdx, nowMin, dayStart, dayEnd],
  );
  const past = isCurrent && (draft.day < todayIdx || (draft.day === todayIdx && draft.end <= nowMin));
  const nothing = !plan.moves.length && !plan.unplaced.length && !plan.conflicts.length;
  const days = DAYS.map((n, i) => [n, i]).filter(([, i]) => !isCurrent || i >= todayIdx);

  return (
    <Modal title="Add to my week" onClose={() => setDraft(null)} wide>
      <div className="seg" style={{ marginBottom: 12 }}>
        {PRESETS.map((p) => <button key={p.id} type="button" className={draft.preset === p.id ? 'on' : ''} onClick={() => set({ preset: p.id, title: p.title || draft.title, category: p.category, area: p.area })}>{p.label}</button>)}
      </div>
      <div className="form-grid">
        <label className="wide">What is it?<input type="text" value={draft.title} placeholder="e.g. Coffee with Sam" onChange={(e) => set({ title: e.target.value })} autoFocus /></label>
        <label>Day<select value={draft.day} onChange={(e) => set({ day: Number(e.target.value) })}>{days.map(([n, i]) => <option key={n} value={i}>{n}{isCurrent && i === todayIdx ? ' (today)' : ''}</option>)}</select></label>
        <label>From<input type="time" step="900" value={hhmm(draft.start)} onChange={(e) => { const s = toMin(e.target.value); set({ start: s, end: Math.max(draft.end, s + 15) }); }} /></label>
        <label>Until<input type="time" step="900" value={hhmm(draft.end >= 1440 ? 1439 : draft.end)} onChange={(e) => set({ end: toMin(e.target.value) })} /></label>
      </div>

      {past && <div className="error-note" style={{ marginTop: 12 }}>That time has already passed. Pick a time from now on.</div>}
      {valid && !past && (
        <div className="room-box" style={{ marginTop: 14 }}>
          {nothing && <div className="small">This time is free. Nothing else needs to move.</div>}
          {plan.moves.length > 0 && (
            <div>
              <div className="lbl">Kairos will move</div>
              {plan.moves.map((m) => (
                <div key={m.task.id} className="small room-row"><b>{m.task.title}</b><span>{DAYS[m.task.day].slice(0, 3)} {fmtClock(m.task.start)} → {DAYS[m.to.day].slice(0, 3)} {fmtClock(m.to.start)}</span></div>
              ))}
            </div>
          )}
          {plan.unplaced.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div className="lbl">No free slot left this week, so these will be taken off</div>
              {plan.unplaced.map((t) => <div key={t.id} className="small room-row"><b>{t.title}</b><span>{DAYS[t.day].slice(0, 3)} {fmtClock(t.start)}</span></div>)}
              <div className="small muted" style={{ marginTop: 4 }}>Change your priorities to bring them back in a lighter week.</div>
            </div>
          )}
          {plan.conflicts.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div className="lbl">Yours or already ticked, so they stay and will overlap</div>
              {plan.conflicts.map((t) => <div key={t.id} className="small room-row"><b>{t.title || 'Untitled'}</b><span>{fmtClock(t.start)}–{fmtClock(t.start + t.duration)}</span></div>)}
            </div>
          )}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <button className="btn-small" onClick={() => setDraft(null)}>Cancel</button>
        {(plan.moves.length > 0 || plan.unplaced.length > 0) && <button className="btn-small" disabled={!valid || past} onClick={() => onApply([...tasks.filter((t) => !t.isExample), block])}>Add without moving anything</button>}
        <button className="btn-small btn-primary" disabled={!valid || past} onClick={() => onApply(applyRoom({ tasks: tasks.filter((t) => !t.isExample), block, plan }))}>{plan.moves.length ? `Add and move ${plan.moves.length} block${plan.moves.length === 1 ? '' : 's'}` : 'Add to my week'}</button>
      </div>
    </Modal>
  );
}
