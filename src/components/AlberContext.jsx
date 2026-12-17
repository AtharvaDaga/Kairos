import { useEffect, useState } from 'react';
import { fetchCareProfile, saveCareProfile } from '../lib/api.js';
import { Spinner } from './ui.jsx';

const AIMS = ['Lose fat', 'Build muscle', 'Stamina', 'Eat healthier'];
const AVOID = ['Nuts', 'Dairy', 'Gluten', 'Soy', 'Eggs'];
const HEAVY = [['light', 'Light'], ['normal', 'Normal'], ['heavy', 'Very heavy']];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SOUTH = /australia|new zealand|argentina|chile|south africa|brazil/i;
const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function season(region) {
  const m = new Date().getMonth(); // 0-11
  const north = ['Winter', 'Winter', 'Spring', 'Spring', 'Spring', 'Summer', 'Summer', 'Summer', 'Autumn', 'Autumn', 'Autumn', 'Winter'];
  const idx = SOUTH.test(region || '') ? (m + 6) % 12 : m;
  return north[idx];
}

// The right-hand panel on the Alber view: a three-tap profile, and what Alber is using to answer.
export default function AlberContext({ onOpenProfile }) {
  const [p, setP] = useState(null);
  const [saved, setSaved] = useState('');
  useEffect(() => { fetchCareProfile().then(setP).catch(() => {}); }, []);
  if (!p) return <div className="panel pad"><Spinner /></div>;

  const prefs = p.prefs || {};
  const aims = p.bodyGoals || [];
  const allergies = prefs.allergies || [];
  const thisMonth = MONTHS[new Date().getMonth()];
  const heavyNow = (p.hardPeriods || []).find((h) => (h.from + h.to).includes(thisMonth));
  const heaviness = heavyNow ? heavyNow.level : 'normal';
  const region = prefs.country || p.region || '';
  const city = prefs.city || p.location || '';
  const cook = p.diet?.cookMinutes;

  const save = async (patch) => {
    const next = { ...p, ...patch };
    setP(next);
    try {
      await saveCareProfile({ bodyGoals: next.bodyGoals, prefs: next.prefs, hardPeriods: next.hardPeriods, diet: next.diet, location: next.prefs?.city || next.location, region: next.prefs?.country || next.region });
      setSaved('Saved'); setTimeout(() => setSaved(''), 1400);
    } catch { /* ignore */ }
  };
  const setHeavy = (level) => {
    const others = (p.hardPeriods || []).filter((h) => !(h.from + h.to).includes(thisMonth));
    const next = level === 'normal' ? others : [...others, { label: 'This month', level: level === 'light' ? 'busy' : 'heavy', from: thisMonth, to: thisMonth, note: '' }];
    save({ hardPeriods: next });
  };

  return (
    <>
      <div className="panel pad">
        <div className="row between"><div className="card-title">Tell Alber about you</div>{saved && <span className="small" style={{ color: 'var(--acc-text)' }}>{saved}</span>}</div>
        <div className="small muted" style={{ margin: '3px 0 8px' }}>Three taps. It saves to your profile, so you only do this once.</div>
        <div className="lbl">What are you aiming for?</div>
        <div className="row wrap" style={{ gap: 6 }}>{AIMS.map((a) => <button key={a} className={`chip${aims.includes(a) ? ' on' : ''}`} onClick={() => save({ bodyGoals: toggle(aims, a) })}>{a}</button>)}</div>
        <div className="lbl" style={{ marginTop: 12 }}>Anything you avoid?</div>
        <div className="row wrap" style={{ gap: 6 }}>{AVOID.map((a) => <button key={a} className={`chip${allergies.includes(a) ? ' on' : ''}`} onClick={() => save({ prefs: { ...prefs, allergies: toggle(allergies, a) } })}>{a}</button>)}</div>
        <div className="lbl" style={{ marginTop: 12 }}>How heavy is this month?</div>
        <div className="seg" style={{ display: 'flex' }}>{HEAVY.map(([id, l]) => <button key={id} className={heaviness === id ? 'on' : ''} onClick={() => setHeavy(id)}>{l}</button>)}</div>
        <div className="row gap8" style={{ marginTop: 12 }}><button className="btn-small" onClick={onOpenProfile}>Open full profile</button></div>
      </div>

      <div className="panel pad">
        <div className="card-title">What Alber is using</div>
        <div className="small muted" style={{ margin: '3px 0 6px' }}>Tap any line to correct it.</div>
        <button className="ctx-line" onClick={onOpenProfile}><span>Location</span><b>{city || region ? [city, region].filter(Boolean).join(', ') : 'Not set'}</b></button>
        <div className="ctx-line static"><span>Season</span><b>{region ? season(region) : '—'}</b></div>
        <button className="ctx-line" onClick={onOpenProfile}><span>Goal</span><b>{aims[0] || p.bodyGoal || 'Not set'}</b></button>
        <button className="ctx-line" onClick={onOpenProfile}><span>Hard-work period</span><b>{heavyNow ? `${heavyNow.label || 'This month'}` : 'None'}</b></button>
        <button className="ctx-line" onClick={onOpenProfile}><span>Cooking time</span><b>{cook ? `${cook} min` : '—'}</b></button>
      </div>
      <div className="note-box"><b>How suggestions stay correct.</b> Alber picks only from a library of meals and workouts that a registered dietitian has reviewed for your region. If your location is not set, or the region has no reviewed items yet, it says so and gives general tips instead of guessing. It is guidance, not medical advice.</div>
    </>
  );
}
