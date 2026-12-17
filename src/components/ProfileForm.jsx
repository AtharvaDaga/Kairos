import { useEffect, useState } from 'react';
import { fetchProfile, saveProfile } from '../lib/api.js';
import { Modal, Seg, Spinner } from './ui.jsx';

const DIET_STYLES = [['balanced', 'Balanced'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan']];
const DIET_GOALS = [['lean_muscle', 'Build lean muscle'], ['maintain', 'Maintain my weight'], ['lose_weight', 'Lose weight'], ['energy', 'Steady energy']];
const AVOID = ['dairy', 'eggs', 'nuts', 'gluten', 'fish', 'soy', 'meat'];
const EX_GOALS = [['strength', 'Get stronger'], ['fitness', 'General fitness'], ['lose_weight', 'Lose weight'], ['flexibility', 'Flexibility and mobility']];
const EX_LEVELS = [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']];
const EX_ACCESS = [['gym', 'Gym'], ['home', 'At home'], ['outdoor', 'Outdoors']];

const label = (list, id) => list.find(([k]) => k === id)?.[1] || id;

/** One line saying what Kairos will plan around. */
export function profileSummary(p) {
  if (!p) return '';
  const d = p.diet;
  const e = p.exercise;
  return `${label(DIET_STYLES, d.style)} eating, goal: ${label(DIET_GOALS, d.goal).toLowerCase()}${d.avoid.length ? `, avoiding ${d.avoid.join(', ')}` : ''}. ${e.daysMin === e.daysMax ? e.daysMin : `${e.daysMin} to ${e.daysMax}`} workouts a week of about ${e.sessionMin} minutes (${label(EX_LEVELS, e.level).toLowerCase()}).`;
}

/** The diet and exercise questions. Asked once at set-up and editable any time from Your account. */
export function ProfileForm({ prof, setProf }) {
  const setDiet = (k, v) => setProf({ ...prof, diet: { ...prof.diet, [k]: v } });
  const setEx = (k, v) => setProf({ ...prof, exercise: { ...prof.exercise, [k]: v } });
  const toggle = (obj, key, v, set) => set(key, obj[key].includes(v) ? obj[key].filter((x) => x !== v) : [...obj[key], v]);
  return (
    <div className="prof-form">
      <div className="two-col" style={{ gap: 26, alignItems: 'start' }}>
        <div className="prof">
          <div className="card-title" style={{ fontSize: 20 }}>Food</div>
          <div className="lbl">How do you eat?</div>
          <Seg value={prof.diet.style} onChange={(v) => setDiet('style', v)} options={DIET_STYLES.map(([id, l]) => ({ id, label: l }))} small />
          <div className="lbl">What is your goal for your body?</div>
          <select value={prof.diet.goal} onChange={(e) => setDiet('goal', e.target.value)}>{DIET_GOALS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
          <div className="lbl">Anything you avoid?</div>
          <div className="row wrap" style={{ gap: 6 }}>{AVOID.map((a) => <button key={a} type="button" className={`chip${prof.diet.avoid.includes(a) ? ' on' : ''}`} onClick={() => toggle(prof.diet, 'avoid', a, setDiet)}>{a}</button>)}</div>
          <label className="inline-field"><span>Time you can spend cooking a meal</span><input type="number" min="10" max="90" value={prof.diet.cookMinutes} onChange={(e) => setDiet('cookMinutes', Number(e.target.value))} /><span>min</span></label>
          <label className="inline-field"><input type="checkbox" checked={prof.diet.highProtein} onChange={(e) => setDiet('highProtein', e.target.checked)} /><span>Put high-protein meals first</span></label>
        </div>
        <div className="prof">
          <div className="card-title" style={{ fontSize: 20 }}>Exercise</div>
          <div className="lbl">What do you want from exercise?</div>
          <select value={prof.exercise.goal} onChange={(e) => setEx('goal', e.target.value)}>{EX_GOALS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
          <div className="lbl">Your level</div>
          <Seg value={prof.exercise.level} onChange={(v) => setEx('level', v)} options={EX_LEVELS.map(([id, l]) => ({ id, label: l }))} small />
          <div className="lbl">Where can you train?</div>
          <div className="row wrap" style={{ gap: 6 }}>{EX_ACCESS.map(([id, l]) => <button key={id} type="button" className={`chip${prof.exercise.access.includes(id) ? ' on' : ''}`} onClick={() => toggle(prof.exercise, 'access', id, setEx)}>{l}</button>)}</div>
          <label className="inline-field"><span>Workouts per week</span><input type="number" min="1" max="7" value={prof.exercise.daysMin} onChange={(e) => setEx('daysMin', Number(e.target.value))} /><span>to</span><input type="number" min="1" max="7" value={prof.exercise.daysMax} onChange={(e) => setEx('daysMax', Number(e.target.value))} /></label>
          <label className="inline-field"><span>Length of a workout</span><input type="number" min="15" max="120" step="5" value={prof.exercise.sessionMin} onChange={(e) => setEx('sessionMin', Number(e.target.value))} /><span>min</span></label>
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 12, lineHeight: 1.5 }}>These are planning preferences, not medical advice. Kairos uses them to choose meals and place workouts. You can change them any time under your name (top right) &gt; Diet and exercise, and the next plan uses the new answers.</p>
    </div>
  );
}

/** Loads, edits and saves the profile on its own. Used from Your account and from the Plan page. */
export function ProfileModal({ onClose, onSaved, intro }) {
  const [prof, setProf] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetchProfile().then(setProf).catch((e) => setErr(e.message)); }, []);
  async function save() {
    setBusy(true); setErr('');
    try { const out = await saveProfile({ diet: prof.diet, exercise: prof.exercise }); onSaved?.(out); onClose(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal title="Your diet and exercise" onClose={onClose} wide>
      {intro && <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 12 }}>{intro}</p>}
      {!prof ? <Spinner /> : <ProfileForm prof={prof} setProf={setProf} />}
      {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
        <button className="btn-small" onClick={onClose}>Cancel</button>
        <button className="btn-small btn-primary" onClick={save} disabled={!prof || busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  );
}
