import { useContext, useEffect, useState } from 'react';
import { fetchHabits, logHabit } from '../lib/api.js';
import { AreasContext } from '../lib/areasContext.js';
import { fmtClock, isoDate } from '../lib/time.js';
import { STATUS } from '../lib/domains.js';
import FreeTime from './FreeTime.jsx';

const BTN = [['done', '✓', 'Done'], ['partly', '½', 'Partly'], ['skipped', '✕', 'Skipped']];

/** "Today" tab: tick off the blocks you tagged with an area, and your daily habits. */
export default function CheckIn({ tasks, weekStart, config, makeId, onApply, onStatus, onSelect }) {
  const areas = useContext(AreasContext);
  const today = new Date();
  const dayIndex = (today.getDay() + 6) % 7;
  const inWeek = isoDate(weekStart) === isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - dayIndex));
  const list = tasks.filter((t) => !t.isExample && t.area && t.day === dayIndex).sort((a, b) => a.start - b.start);
  const [habits, setHabits] = useState(null);
  const [err, setErr] = useState('');
  const day = isoDate(today);

  useEffect(() => { fetchHabits(day).then((r) => setHabits(r.habits)).catch((e) => setErr(e.message)); }, [day]);

  async function tick(h) {
    const next = h.count >= h.per_day ? 0 : h.count + 1;
    setHabits((hs) => hs.map((x) => (x.id === h.id ? { ...x, count: next } : x)));
    try { await logHabit(h.id, day, next); } catch (e) { setErr(e.message); fetchHabits(day).then((r) => setHabits(r.habits)).catch(() => {}); }
  }
  const done = list.filter((t) => t.status && t.status !== 'planned').length;
  const hDone = (habits || []).filter((h) => h.count >= h.per_day).length;

  return (
    <div className="today">
      <section className="panel pad">
        <div className="row between"><div className="card-title" style={{ fontSize: 20 }}>Today's check-in</div>{inWeek && list.length > 0 && <span className="badge ok">{done} of {list.length} ticked</span>}</div>
        {!inWeek ? <p className="muted small" style={{ marginTop: 8, lineHeight: 1.5 }}>Check-ins are for today. Go to this week on the calendar to tick things off.</p>
          : list.length === 0 ? <p className="muted small" style={{ marginTop: 8, lineHeight: 1.5 }}>Nothing tagged with an area today. Tag a block with what it counts toward (open it, then "Counts toward") and it shows up here so you can tick it off. That is what feeds your Growth score.</p>
            : list.map((t) => {
              const a = areas[t.area];
              const st = t.status || 'planned';
              return (
                <div key={t.id} className={`ci-row dom-${a?.domain || 'pro'}`}>
                  <button className="ci-main" onClick={() => onSelect(t.id)}><b>{t.title || 'Untitled'}</b><small>{fmtClock(t.start)} · {a?.name || t.area}</small></button>
                  <div className="ci-btns" role="group" aria-label={`How did "${t.title}" go?`}>
                    {BTN.map(([id, g, label]) => <button key={id} type="button" className={`${id}${st === id ? ' on' : ''}`} aria-pressed={st === id} title={label} onClick={() => onStatus(t.id, st === id ? 'planned' : id)}>{g}</button>)}
                  </div>
                </div>
              );
            })}
      </section>

      <FreeTime tasks={tasks} weekStart={weekStart} config={config} makeId={makeId} onApply={onApply} />

      <section className="panel pad">
        <div className="row between"><div className="card-title" style={{ fontSize: 20 }}>Daily habits</div>{habits && habits.length > 0 && <span className="badge ok">{hDone} of {habits.length}</span>}</div>
        {err && <div className="error-note" style={{ marginTop: 8 }}>{err}</div>}
        {!habits ? <p className="muted small" style={{ marginTop: 8 }}>Loading…</p> : habits.length === 0 ? <p className="muted small" style={{ marginTop: 8 }}>No habits yet.</p> : (
          <div className="habit-list">
            {habits.map((h) => (
              <button key={h.id} className={`habit${h.count >= h.per_day ? ' on' : h.count > 0 ? ' part' : ''}`} style={{ '--c': `var(--${h.domain || 'per'})` }} onClick={() => tick(h)} aria-pressed={h.count >= h.per_day}>
                <span className="cbx">{h.count >= h.per_day ? '✓' : h.count > 0 ? h.count : ''}</span>
                <span>{h.name}</span>
                {h.per_day > 1 && <small>{h.count} / {h.per_day}</small>}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
