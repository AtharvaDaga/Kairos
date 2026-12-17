import { useEffect, useRef, useState } from 'react';
import { fetchCareProfile, saveCareProfile } from '../lib/api.js';
import { ErrorNote, Modal, Spinner, Toggle, useLoad } from '../components/ui.jsx';
import CareTeam from '../components/CareTeam.jsx';
import AccountSecurity from '../components/AccountSecurity.jsx';
import FindPractitioner from '../components/FindPractitioner.jsx';

const SUBTABS = [['team', 'Care team'], ['find', 'Find a practitioner'], ['profile', 'My profile'], ['security', 'Security & privacy']];

export default function Care({ user, onUser, go }) {
  const [sub, setSub] = useState('team');
  return (
    <div className="page care">
      <div className="care-subnav" role="tablist" aria-label="Care">
        {SUBTABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={sub === id} className={`care-subtab${sub === id ? ' on' : ''}`} onClick={() => setSub(id)}>{label}</button>
        ))}
      </div>
      {sub === 'team' && <CareTeam go={() => setSub('find')} onOpenSecurity={() => setSub('security')} />}
      {sub === 'find' && <FindPractitioner />}
      {sub === 'profile' && <CareProfile />}
      {sub === 'security' && <AccountSecurity user={user} onUser={onUser} onOpenCare={() => setSub('team')} />}
    </div>
  );
}

// ---------------- My profile and preferences ----------------
const GOALS = ['Lose fat', 'Build lean muscle', 'Get stronger', 'More stamina', 'Eat healthier', 'Manage stress', 'Sleep better', 'Maintain'];
const HOW_I_EAT = ['Balanced', 'Vegetarian', 'Vegan', 'Eggetarian', 'Non-vegetarian', 'Halal', 'Jain'];
const ALLERGENS = ['Nuts', 'Dairy', 'Gluten', 'Soy', 'Eggs', 'Fish', 'Shellfish'];
const CUISINES = ['North Indian', 'South Indian', 'Maharashtrian', 'Continental', 'Chinese', 'Mediterranean'];
const EX_GOALS = ['Get stronger', 'Lose fat', 'Stamina', 'Mobility'];
const TRAIN = [['gym', 'Gym'], ['home', 'At home'], ['outdoor', 'Outdoors']];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHARE_ROWS = [
  ['profile', 'Body and goals'], ['hardPeriods', 'Hard-work periods'], ['food', 'Food preferences'],
  ['exercise', 'Exercise'], ['location', 'Country and city'], ['growth', 'Weekly summary and plan success'], ['wellbeing', 'Wellbeing results'],
];
const toggleIn = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Chip({ on, onClick, children }) {
  return <button type="button" aria-pressed={on} className={`chip${on ? ' on' : ''}`} onClick={onClick}>{children}</button>;
}

function CareProfile() {
  const { data, error, reload } = useLoad(fetchCareProfile, []);
  const [p, setP] = useState(null);
  const [saved, setSaved] = useState('');
  const timer = useRef(null);
  useEffect(() => { if (data && !p) setP(data); }, [data, p]);
  if (!p) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const prefs = p.prefs || {};
  const bd = p.bodyDetail || {};
  const commit = (next) => {
    setP(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      saveCareProfile({
        bodyGoal: next.bodyGoal, bodyGoals: next.bodyGoals, bodyDetail: next.bodyDetail, hardPeriods: next.hardPeriods,
        location: next.prefs?.city || next.location, region: next.prefs?.country || next.region, healthNotes: next.healthNotes,
        diet: next.diet, exercise: next.exercise, prefs: next.prefs, shares: next.shares,
      }).then(() => { setSaved('Saved'); setTimeout(() => setSaved(''), 1400); }).catch((e) => setSaved(e.message));
    }, 500);
  };
  const setField = (k, v) => commit({ ...p, [k]: v });
  const setPref = (k, v) => commit({ ...p, prefs: { ...prefs, [k]: v } });
  const setBody = (k, v) => commit({ ...p, bodyDetail: { ...bd, [k]: v } });
  const setDiet = (k, v) => commit({ ...p, diet: { ...p.diet, [k]: v } });
  const setEx = (k, v) => commit({ ...p, exercise: { ...p.exercise, [k]: v } });
  const toggleGoal = (g) => setField('bodyGoals', toggleIn(p.bodyGoals || [], g));
  const addPeriod = () => setField('hardPeriods', [...(p.hardPeriods || []), { label: '', level: 'busy', from: '', to: '', note: '' }]);
  const setPeriod = (i, k, v) => setField('hardPeriods', p.hardPeriods.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const delPeriod = (i) => setField('hardPeriods', p.hardPeriods.filter((_, j) => j !== i));

  return (
    <div className="care-head-wrap">
      <div className="row between wrap" style={{ gap: 12 }}>
        <div>
          <h2 className="page-h">My profile and preferences</h2>
          <div className="small muted" style={{ marginTop: 4 }}>Fill in once. Alber uses it for suggestions, and a practitioner sees the parts you choose to share. {saved && <b style={{ color: 'var(--acc-text)' }}>· {saved}</b>}</div>
        </div>
        <span className="badge ok">Profile {p.complete}% complete</span>
      </div>

      <div className="care-grid">
        <div className="col">
          <div className="panel pad">
            <div className="card-title">My body and what I want</div>
            <div className="small muted" style={{ margin: '3px 0 10px' }}>Tick everything that applies.</div>
            <div className="row wrap" style={{ gap: 7 }}>{GOALS.map((g) => <Chip key={g} on={(p.bodyGoals || []).includes(g)} onClick={() => toggleGoal(g)}>{g}</Chip>)}</div>
            <div className="field-row" style={{ marginTop: 14 }}>
              <label className="field"><span>Height</span><input type="text" value={bd.height ?? ''} onChange={(e) => setBody('height', e.target.value)} placeholder="cm" /></label>
              <label className="field"><span>Weight now</span><input type="text" value={bd.weight ?? ''} onChange={(e) => setBody('weight', e.target.value)} placeholder="kg" /></label>
              <label className="field"><span>Target weight</span><input type="text" value={bd.target ?? ''} onChange={(e) => setBody('target', e.target.value)} placeholder="kg" /></label>
              <label className="field"><span>By</span><input type="text" value={bd.by ?? ''} onChange={(e) => setBody('by', e.target.value)} placeholder="date" /></label>
              <label className="field grow"><span>Pace</span><input type="text" value={bd.pace ?? ''} onChange={(e) => setBody('pace', e.target.value)} placeholder="e.g. Gentle · 0.3 kg a week" /></label>
            </div>
            <div className="lbl" style={{ marginTop: 14 }}>Anything I want my practitioner to know about my body</div>
            <textarea rows={2} value={p.healthNotes} onChange={(e) => setField('healthNotes', e.target.value)} style={{ width: '100%' }} placeholder="e.g. Left knee is sensitive, so no deep squats. Low energy after 3 pm." />
          </div>

          <div className="panel pad">
            <div className="row between wrap">
              <div><div className="card-title">My hard-work periods</div><div className="small muted" style={{ marginTop: 3 }}>Stretches when life is heavy. Plans and Alber go lighter on cooking time and workouts during these.</div></div>
              <button className="btn-small" onClick={addPeriod}>+ Add a period</button>
            </div>
            <div className="month-strip" style={{ marginTop: 12 }}>
              {MONTHS.map((m) => {
                const lv = (p.hardPeriods || []).some((h) => h.level === 'heavy' && (h.from + h.to).includes(m)) ? 'heavy'
                  : (p.hardPeriods || []).some((h) => (h.from + h.to).includes(m)) ? 'busy' : '';
                return <span key={m} className={`mcell ${lv}`}>{m}</span>;
              })}
            </div>
            <div className="small muted" style={{ margin: '6px 0 4px' }}>Orange is very heavy, blue is busy.</div>
            {(p.hardPeriods || []).map((h, i) => (
              <div className="period-row" key={i}>
                <input className="per-when" type="text" value={`${h.from}${h.to ? ' – ' + h.to : ''}`} onChange={(e) => { const [from, to] = e.target.value.split(/–|-/).map((s) => s.trim()); setPeriod(i, 'from', from || ''); setPeriod(i, 'to', to || ''); }} placeholder="9 Nov – 4 Dec" />
                <select value={h.level} onChange={(e) => setPeriod(i, 'level', e.target.value)} aria-label="How heavy"><option value="busy">Busy</option><option value="heavy">Very heavy</option></select>
                <input className="per-label" type="text" value={h.label} onChange={(e) => setPeriod(i, 'label', e.target.value)} placeholder="What is it?" />
                <input className="per-note" type="text" value={h.note} onChange={(e) => setPeriod(i, 'note', e.target.value)} placeholder="Note" />
                <button className="icon-btn sm" aria-label="Remove" onClick={() => delPeriod(i)}>×</button>
              </div>
            ))}
            {(!p.hardPeriods || !p.hardPeriods.length) && <div className="small muted" style={{ marginTop: 8 }}>No periods yet. Add exam weeks, a project crunch, or a job search push.</div>}
          </div>

          <div className="panel pad">
            <div className="card-title">Food preferences</div>
            <div className="small muted" style={{ margin: '3px 0 10px' }}>The diet side of Alber and any plan you receive start from here.</div>
            <div className="lbl">How I eat</div>
            <div className="row wrap" style={{ gap: 7 }}>{HOW_I_EAT.map((h) => <Chip key={h} on={prefs.howIEat === h} onClick={() => setPref('howIEat', h)}>{h}</Chip>)}</div>
            <div className="lbl" style={{ marginTop: 14 }}>Avoid or allergic</div>
            <div className="row wrap" style={{ gap: 7 }}>{ALLERGENS.map((a) => <Chip key={a} on={(prefs.allergies || []).includes(a)} onClick={() => setPref('allergies', toggleIn(prefs.allergies || [], a))}>{a}</Chip>)}</div>
            <div className="lbl" style={{ marginTop: 14 }}>Cuisines I enjoy</div>
            <div className="row wrap" style={{ gap: 7 }}>{CUISINES.map((c) => <Chip key={c} on={(prefs.cuisines || []).includes(c)} onClick={() => setPref('cuisines', toggleIn(prefs.cuisines || [], c))}>{c}</Chip>)}</div>
            <div className="field-row" style={{ marginTop: 14 }}>
              <label className="field"><span>Time to cook a meal</span><input type="number" min="10" max="90" value={p.diet?.cookMinutes ?? 25} onChange={(e) => setDiet('cookMinutes', Number(e.target.value))} /></label>
              <label className="field"><span>Meals a day</span><input type="text" value={prefs.mealsPerDay ?? ''} onChange={(e) => setPref('mealsPerDay', e.target.value)} placeholder="3 + 1 snack" /></label>
              <label className="field"><span>Budget a day</span><input type="text" value={prefs.budget ?? ''} onChange={(e) => setPref('budget', e.target.value)} placeholder="Moderate" /></label>
              <label className="field"><span>Eating out</span><input type="text" value={prefs.eatingOut ?? ''} onChange={(e) => setPref('eatingOut', e.target.value)} placeholder="Once a week" /></label>
            </div>
            <label className="row gap8" style={{ marginTop: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={p.diet?.highProtein !== false} onChange={(e) => setDiet('highProtein', e.target.checked)} /> Put high-protein meals first
            </label>
          </div>
        </div>

        <div className="col">
          <div className="panel pad">
            <div className="card-title">Where I live</div>
            <div className="small muted" style={{ margin: '3px 0 10px' }}>Used for local food, seasons, festivals and holidays. Alber never guesses it.</div>
            <div className="field-row">
              <label className="field"><span>Country</span><input type="text" value={prefs.country ?? p.region ?? ''} onChange={(e) => setPref('country', e.target.value)} /></label>
              <label className="field"><span>City</span><input type="text" value={prefs.city ?? p.location ?? ''} onChange={(e) => setPref('city', e.target.value)} /></label>
            </div>
            <div className="small muted" style={{ marginTop: 10 }}>Practitioners see only the country and city, and only if you share them.</div>
          </div>

          <div className="panel pad">
            <div className="card-title">Exercise</div>
            <div className="small muted" style={{ margin: '3px 0 10px' }}>Matches what you set today under Diet and exercise.</div>
            <div className="row wrap" style={{ gap: 7 }}>{EX_GOALS.map((g, i) => <Chip key={g} on={(p.exercise?.goalLabels || []).includes(g) || (i === 0)} onClick={() => {}}>{g}</Chip>)}</div>
            <div className="field-row" style={{ marginTop: 14 }}>
              <label className="field"><span>Level</span><select value={p.exercise?.level || 'intermediate'} onChange={(e) => setEx('level', e.target.value)}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
              <label className="field"><span>Days a week</span><input type="text" value={`${p.exercise?.daysMin ?? 3} to ${p.exercise?.daysMax ?? 4}`} readOnly /></label>
              <label className="field"><span>Workout length</span><input type="number" min="15" max="120" step="5" value={p.exercise?.sessionMin ?? 45} onChange={(e) => setEx('sessionMin', Number(e.target.value))} /></label>
            </div>
            <div className="lbl" style={{ marginTop: 14 }}>Where I can train</div>
            <div className="row wrap" style={{ gap: 7 }}>{TRAIN.map(([id, l]) => <Chip key={id} on={(p.exercise?.access || []).includes(id)} onClick={() => setEx('access', toggleIn(p.exercise?.access || [], id))}>{l}</Chip>)}</div>
            <div className="lbl" style={{ marginTop: 14 }}>Injuries or limits</div>
            <input type="text" value={prefs.injuries ?? ''} onChange={(e) => setPref('injuries', e.target.value)} style={{ width: '100%' }} placeholder="e.g. Left knee: avoid deep squats and jumps" />
          </div>

          <div className="panel pad">
            <div className="card-title">What a practitioner can see</div>
            <div className="small muted" style={{ margin: '3px 0 10px' }}>Only when you send a request or link to them. You choose each part, every time.</div>
            {SHARE_ROWS.map(([key, label]) => (
              <div className="share-row" key={key}>
                <div><b>{label}</b>{key === 'wellbeing' && <small>Only ever shared with a psychologist you link to</small>}</div>
                <Toggle on={!!p.shares?.[key]} onChange={(v) => commit({ ...p, shares: { ...p.shares, [key]: v } })} label={label} />
              </div>
            ))}
            <div className="share-row">
              <div><b>My planner blocks, notes and trackers</b></div>
              <span className="badge">Never shared</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
