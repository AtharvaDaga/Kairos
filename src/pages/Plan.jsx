import { useEffect, useState } from 'react';
import { acceptPlan, fetchPlan, swapMeal, tickMeal, draftPlan } from '../lib/api.js';
import { fmtClock, addDays, isoDate } from '../lib/time.js';
import { ErrorNote, Spinner, useLoad } from '../components/ui.jsx';
import { ProfileModal, profileSummary } from '../components/ProfileForm.jsx';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
const TAG_COLOR = { standard: 'per', packed: 'pro', quick: 'soc', fuel: 'spi' };
const parse = (id) => { const [y, m, d] = id.split('-').map(Number); return new Date(y, m - 1, d); };
const dom = (d) => ({ '--c': `var(--${d})` });

export default function Plan({ weekId: initialWeek, go, onAccepted }) {
  const [weekId, setWeekId] = useState(initialWeek);
  const { data, error, reload, setData } = useLoad(() => fetchPlan(weekId), [weekId]);
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [editProfile, setEditProfile] = useState(false);
  const [showWhy, setShowWhy] = useState(false);

  useEffect(() => { setChosen(null); setMsg(''); }, [weekId]);

  const shift = (n) => setWeekId(isoDate(addDays(parse(weekId), n * 7)));
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const plan = data.plan;
  const ticks = new Set(data.ticks.map((t) => `${t.day}-${t.slot}`));
  const chosenSet = chosen || new Set((plan?.blocks || []).map((b) => b.id));

  async function accept() {
    setBusy('accept'); setMsg('');
    try {
      const out = await acceptPlan(weekId, [...chosenSet]);
      setMsg(`Added ${out.added} blocks to your planner.`);
      onAccepted?.(weekId);
      reload();
    } catch (e) { setMsg(e.message); } finally { setBusy(''); }
  }
  async function rebuild() {
    setBusy('rebuild'); setMsg('');
    try { await draftPlan(weekId, { persist: true }); setChosen(null); reload(); } catch (e) { setMsg(e.message); } finally { setBusy(''); }
  }
  async function tick(day, slot) {
    const on = !ticks.has(`${day}-${slot}`);
    setData({ ...data, ticks: on ? [...data.ticks, { day, slot }] : data.ticks.filter((t) => !(t.day === day && t.slot === slot)) });
    tickMeal(weekId, day, slot, on).catch(() => reload());
  }
  async function swap(day, slot) {
    try {
      const out = await swapMeal(weekId, day, slot);
      const next = structuredClone(plan);
      next.meals.days[day].meals[slot] = out.meal;
      next.meals.shopping = out.shopping;
      setData({ ...data, plan: next });
    } catch (e) { setMsg(e.message); }
  }
  const togglePick = (id) => { const s = new Set(chosenSet); if (s.has(id)) s.delete(id); else s.add(id); setChosen(s); };
  const mealsDone = data.ticks.length;
  const mealsTotal = plan ? plan.meals.days.length * 3 : 0;

  return (
    <div className="page plan">
      <div className="row between wrap" style={{ gap: 12 }}>
        <div className="row gap8">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous week">←</button>
          <div className="panel week-pill"><span className="card-title" style={{ fontSize: 20 }}>{data.title.split(' of ')[0]}</span> <span className="small muted">&nbsp;{data.range}</span></div>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Next week">→</button>
          {plan && <span className={`badge ${plan.status === 'accepted' ? 'good' : 'warn'}`}>{plan.status === 'accepted' ? 'In your planner' : 'Draft, not added yet'}</span>}
        </div>
        <div className="row gap8 wrap">
          <button className="btn-small" onClick={() => go('priorities', weekId)}>{data.priorities ? 'Change priorities' : 'Set priorities'}</button>
          {plan && <button className="btn-small" onClick={rebuild} disabled={!!busy}>{busy === 'rebuild' ? 'Rebuilding…' : 'Rebuild'}</button>}
          {plan && <button className="btn-small btn-primary" onClick={accept} disabled={!!busy || chosenSet.size === 0}>{busy === 'accept' ? 'Adding…' : plan.status === 'accepted' ? `Update planner (${chosenSet.size} blocks)` : `Add ${chosenSet.size} blocks to my planner`}</button>}
        </div>
      </div>
      {msg && <div className="note-box" role="status">{msg}</div>}

      {!plan ? (
        <div className="panel pad empty-state">
          <div className="card-title" style={{ fontSize: 28 }}>No plan for this week yet</div>
          <p className="muted" style={{ maxWidth: 520, lineHeight: 1.6 }}>Keep up to four priority boxes and Alber will fit your time for them, plus meals and workouts, around what is already in your planner.</p>
          <button className="btn-small btn-primary" onClick={() => go('priorities', weekId)}>Set priorities for this week</button>
        </div>
      ) : (
        <div className="plan-grid">
          <div className="col">
            <div className="panel pad">
              <div className="row between wrap"><div><div className="card-title">Meal plan</div><div className="small muted" style={{ marginTop: 3 }}>Chosen by what each day looks like. Tap a meal to tick it off, ⟳ to swap it.</div></div>
                <div className="row gap8 wrap small">{Object.entries(TAG_COLOR).map(([t, c]) => <span key={t} className="row gap8"><span className="dd" style={{ background: `var(--${c})` }} />{t}</span>)}</div></div>
              <div className="meal-grid">
                <span />{plan.meals.days.map((d, i) => <div key={i} className="hd">{DAYS[i].toUpperCase()}<small>{d.label}</small></div>)}
                {SLOTS.map((slot) => (
                  <MealRow key={slot} slot={slot} days={plan.meals.days} ticks={ticks} tick={tick} swap={swap} />
                ))}
              </div>
              {plan.meals.prepDay !== null && plan.meals.prepDay !== undefined && <div className="small muted" style={{ marginTop: 8 }}>Meal prep is blocked on {DAYS[plan.meals.prepDay]}; shopping on {DAYS[plan.meals.shopDay]}.</div>}
            </div>

            <div className="panel pad">
              <div className="row between wrap"><div><div className="card-title">Exercise plan</div><div className="small muted" style={{ marginTop: 3 }}>{plan.workouts.sessions} sessions this week{plan.workouts.heavy ? ` (target ${plan.workouts.target}, lowered because the week is heavy)` : ''}. Placed in real gaps, never right before bed.</div></div></div>
              <div className="move-grid">
                {plan.workouts.movement.map((m) => (
                  <div key={m.day} className={`move ${m.type === 'past' ? 'rest' : m.type}`}>
                    <div className="hd">{DAYS[m.day].toUpperCase()}</div>
                    <b>{m.type === 'past' ? 'Already passed' : m.name}</b>
                    <span>{m.type === 'past' ? 'Not planned' : m.type === 'rest' ? m.reason : `${fmtClock(m.start)} · ${m.duration} min`}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="panel pad">
              <div className="row between wrap">
                <div><div className="card-title">Review the blocks</div><div className="small muted" style={{ marginTop: 3 }}>Untick anything you do not want. Only ticked blocks are added.</div></div>
                <div className="row gap8 small muted">{plan.summary.blocks} blocks · {plan.unplaced.length ? `${plan.unplaced.length} could not fit` : 'everything fit'}</div>
              </div>
              {plan.unplaced.length > 0 && <div className="error-note" style={{ marginTop: 10 }}>Could not fit: {plan.unplaced.map((u) => u.title || u.name || JSON.stringify(u)).join(', ')}. Lower an hour target or free up time in your planner.</div>}
              <div className="blocks-list">
                {DAYS.map((d, di) => {
                  const bl = plan.blocks.filter((b) => b.day === di).sort((a, b) => a.start - b.start);
                  if (!bl.length) return null;
                  return (
                    <div key={d}>
                      <div className="grouphead"><span>{d}</span></div>
                      {bl.map((b) => (
                        <label key={b.id} className="block-row">
                          <input type="checkbox" checked={chosenSet.has(b.id)} onChange={() => togglePick(b.id)} />
                          <span className="time">{fmtClock(b.start)}–{fmtClock(b.start + b.duration)}</span>
                          <span className="title">{b.title}</span>
                          <span className="why">{b.reason}</span>
                        </label>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="col">
            <div className="panel pad">
              <div className="card-title">Feeds Growth</div>
              <div className="small muted" style={{ margin: '3px 0 8px' }}>Ticking meals lifts your Diet and Cooking scores.</div>
              <div className="row between"><span className="big-num">{mealsDone}<small> / {mealsTotal}</small></span><span className="small muted">meals ticked this week</span></div>
              <div className="bar" style={{ marginTop: 8, '--c': 'var(--per)' }}><i style={{ width: `${mealsTotal ? Math.min(100, (mealsDone / mealsTotal) * 100) : 0}%` }} /></div>
            </div>

            <div className="panel pad">
              <div className="row between"><div className="card-title">Shopping list</div><span className="small muted">{plan.meals.shopping.length} items</span></div>
              <div className="shop">{plan.meals.shopping.map((s) => <div key={s.name}><span>{s.name}</span><b>×{s.count}</b></div>)}</div>
            </div>

            <div className="panel pad">
              <div className="card-title">Planned around your profile</div>
              <p className="small" style={{ margin: '6px 0 10px', lineHeight: 1.55 }}>{data.profile?.setAt ? profileSummary(data.profile) : 'You have not told Kairos about your diet and exercise yet, so it used safe defaults. Add yours once and every plan uses it.'}</p>
              <button className="btn-small" onClick={() => setEditProfile(true)}>{data.profile?.setAt ? 'Edit my diet and exercise' : 'Add my diet and exercise'}</button>
            </div>

            <div className="panel pad">
              <button className="row between" style={{ width: '100%', background: 'none', border: 0, padding: 0, textAlign: 'left' }} onClick={() => setShowWhy((s) => !s)} aria-expanded={showWhy}>
                <div className="card-title">How Kairos planned this</div><span className="muted">{showWhy ? '▴' : '▾'}</span>
              </button>
              {showWhy && (
                <ul className="how" style={{ marginTop: 8 }}>
                  <li><b>1 · Capacity.</b> It takes your 112 waking hours, removes everything already in your planner and sets aside health time. Part of what is left is the budget for your priorities.</li>
                  <li><b>2 · Split by rank.</b> The budget is shared 3 : 2 : 1.5 : 1 between your ranked priorities, unless you set the hours yourself.</li>
                  <li><b>3 · Placement.</b> Each block goes where it scores best: your best time of day, your hard deadlines, spacing, light days kept light, and never in the last hours before bed.</li>
                  <li><b>4 · Health.</b> Workouts are spread out in real gaps (one fewer on a heavy week). Meals follow the type of day: quick on busy days, packed when you are out, prep on the lightest weekend day.</li>
                  <li><b>5 · You decide.</b> Nothing is added until you accept the blocks you want.</li>
                </ul>
              )}
              <div className="reasons">{plan.reasons.slice(0, showWhy ? 20 : 3).map((r, i) => <p key={i}>{r}</p>)}</div>
            </div>
          </div>
        </div>
      )}
      {editProfile && <ProfileModal onClose={() => setEditProfile(false)} onSaved={() => { setMsg('Saved. The next plan you build uses it.'); reload(); }} />}
    </div>
  );
}

function MealRow({ slot, days, ticks, tick, swap }) {
  return (
    <>
      <div className="slot-l">{slot}</div>
      {days.map((d, i) => {
        const m = d.meals[slot];
        if (!m) return <div key={i} className="meal empty" />;
        const on = ticks.has(`${i}-${slot}`);
        return (
          <div key={i} className={`meal${on ? ' done' : ''}`} style={dom(TAG_COLOR[m.tag] || 'per')}>
            <button type="button" className="meal-name" onClick={() => tick(i, slot)} aria-pressed={on} title={`${m.name}${m.ing ? ` (${m.ing.join(', ')})` : ''}`}>{on ? '✓ ' : ''}{m.name}</button>
            <button type="button" className="swap" aria-label={`Swap ${m.name}`} onClick={() => swap(i, slot)}>⟳</button>
          </div>
        );
      })}
    </>
  );
}
