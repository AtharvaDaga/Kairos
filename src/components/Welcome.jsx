import { useEffect, useState } from 'react';
import { fetchAreas, fetchOutcomes, fetchProfile, saveArea, saveOnboarding, saveOutcome, saveProfile } from '../lib/api.js';
import { DOMAINS } from '../lib/domains.js';
import { ProfileForm } from './ProfileForm.jsx';
import { Spinner } from './ui.jsx';

const STEPS = ['Welcome', 'About you', 'What matters', 'Results', 'Ready'];

/**
 * The first-time guide. Five short steps, every one skippable. It asks the things Kairos needs once
 * (diet, exercise, what to spend time on), so the rest of the app never has to ask again.
 */
export default function Welcome({ user, onFinish }) {
  const [step, setStep] = useState(0);
  const [prof, setProf] = useState(null);
  const [areas, setAreas] = useState(null);
  const [results, setResults] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const first = user.name.split(' ')[0];

  useEffect(() => { fetchProfile().then(setProf).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { if (step === 2 && !areas) fetchAreas().then((r) => setAreas(r.areas)).catch((e) => setErr(e.message)); }, [step, areas]);
  useEffect(() => { if (step === 3 && !results) fetchOutcomes().then((r) => setResults(r.outcomes)).catch((e) => setErr(e.message)); }, [step, results]);

  async function next() {
    setErr(''); setBusy(true);
    try {
      if (step === 1 && prof) await saveProfile({ diet: prof.diet, exercise: prof.exercise });
      if (step === 2) await saveOnboarding({ areasDone: true });
      setStep((s) => s + 1);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function finish(goTo) {
    setBusy(true);
    try { await saveOnboarding({ wizardDone: true }); } catch { /* the guide still closes */ }
    onFinish(goTo);
  }
  const patchArea = (id, change) => { setAreas((l) => l.map((a) => (a.id === id ? { ...a, ...change } : a))); saveArea(id, change).catch((e) => setErr(e.message)); };
  const patchResult = (id, change) => { setResults((l) => l.map((a) => (a.id === id ? { ...a, ...change } : a))); saveOutcome(id, change).catch((e) => setErr(e.message)); };

  return (
    <div className="wizard-back" role="dialog" aria-modal="true" aria-label="Welcome to Kairos">
      <div className="wizard panel">
        <div className="wiz-steps" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => <span key={s} className={i === step ? 'on' : i < step ? 'done' : ''}><i>{i < step ? '✓' : i + 1}</i>{s}</span>)}
        </div>

        <div className="wiz-body">
          {step === 0 && (
            <>
              <h2 className="wiz-h">Welcome, {first}.</h2>
              <p className="wiz-p">Kairos helps you plan your week, do it, and see whether it is working. Here is the whole idea in four moves. The next few screens take about two minutes, and you can skip any of them.</p>
              <div className="wiz-flow">
                <div><b>1 · Set priorities</b><span>Keep a few boxes for what matters most, such as diet and family. You can add your own, and they carry from week to week.</span></div>
                <div><b>2 · Kairos builds your week</b><span>It fits your priorities, meals and workouts into your free time. You review it first.</span></div>
                <div><b>3 · Tick things off</b><span>Open the <em>Today</em> tab beside your planner and mark blocks Done, Partly or Skipped.</span></div>
                <div><b>4 · See what is working</b><span>Growth compares your effort with your results and tells you what to change.</span></div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="wiz-h">About you</h2>
              <p className="wiz-p">Tell Kairos once how you eat and exercise, and it plans meals and workouts around that. You will not be asked again each week.</p>
              {prof ? <ProfileForm prof={prof} setProf={setProf} /> : <Spinner />}
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="wiz-h">What do you want to spend your time on?</h2>
              <p className="wiz-p">These are the things Kairos tracks, with a weekly target for each. Switch off what does not apply, and change the numbers to what a good week looks like for you. You can change all of this later on the Targets tab.</p>
              {!areas ? <Spinner /> : DOMAINS.map((d) => (
                <div key={d.id} className="wiz-group">
                  <div className="row gap8 small muted upper"><span className="dd" style={{ background: `var(--${d.id})` }} />{d.label}</div>
                  {areas.filter((a) => a.domain === d.id).map((a) => (
                    <div className="wiz-row" key={a.id} style={{ opacity: a.active ? 1 : 0.5 }}>
                      <label className="row gap8" style={{ cursor: 'pointer', flex: 1 }}><input type="checkbox" checked={a.active} onChange={(e) => patchArea(a.id, { active: e.target.checked })} /> {a.name}</label>
                      <span className="row gap8 small"><input type="number" min="1" max="200" value={a.target} disabled={!a.active} onChange={(e) => patchArea(a.id, { target: Number(e.target.value) || 1 })} style={{ width: 62 }} aria-label={`Weekly target for ${a.name}`} /> <span className="muted">{a.unit} a week</span></span>
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}

          {step === 3 && (
            <>
              <h2 className="wiz-h">How will you know it is working?</h2>
              <p className="wiz-p">Time spent is only half the story. Once a week Kairos asks a few short questions built from your priorities and compares your answers with your effort. If you put in the hours and the result is not there, it tells you to change your approach. Switch off anything you do not want to be asked.</p>
              {!results ? <Spinner /> : DOMAINS.map((d) => {
                const list = results.filter((o) => o.domainId === d.id || o.domain === d.id);
                if (!list.length) return null;
                return (
                  <div key={d.id} className="wiz-group">
                    <div className="row gap8 small muted upper"><span className="dd" style={{ background: `var(--${d.id})` }} />{d.label}</div>
                    <div className="row wrap" style={{ gap: 7, marginTop: 6 }}>{list.map((o) => <button key={o.id} type="button" aria-pressed={o.active} className={`chip${o.active ? ' on' : ''}`} onClick={() => patchResult(o.id, { active: !o.active })}>{o.active ? '✓ ' : ''}{o.name}</button>)}</div>
                  </div>
                );
              })}
              <p className="small muted" style={{ marginTop: 12 }}>Everyone measures these differently, so you can rename them, change goals and add your own on the Targets tab.</p>
            </>
          )}

          {step === 4 && (
            <>
              <h2 className="wiz-h">You are ready.</h2>
              <p className="wiz-p">Your first step is to tell Kairos what matters this week. It takes about a minute, and Kairos builds a plan you can review before anything is added.</p>
              <div className="wiz-flow">
                <div><b>Always here</b><span>The <em>Getting started</em> list on your Planner ticks itself off as you go.</span></div>
                <div><b>Stuck?</b><span>The <em>?</em> button at the top right explains every tab in plain words.</span></div>
              </div>
            </>
          )}
          {err && <div className="error-note" style={{ marginTop: 12 }}>{err}</div>}
        </div>

        <div className="wiz-foot">
          <button type="button" className="link-btn" onClick={() => finish(null)} disabled={busy}>{step === 4 ? 'Explore on my own' : 'Skip the guide'}</button>
          <div className="row gap8">
            {step > 0 && step < 4 && <button type="button" className="btn-small" onClick={() => setStep((s) => s - 1)} disabled={busy}>Back</button>}
            {step < 4
              ? <button type="button" className="btn-small btn-primary" onClick={next} disabled={busy || (step === 1 && !prof)}>{busy ? 'Saving…' : step === 0 ? 'Show me' : 'Continue'}</button>
              : <button type="button" className="btn-small btn-primary" onClick={() => finish('priorities')} disabled={busy}>Set this week's priorities →</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
