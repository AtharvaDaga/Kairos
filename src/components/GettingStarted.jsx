import { useEffect, useState } from 'react';
import { fetchOnboarding, saveOnboarding } from '../lib/api.js';

/**
 * A short checklist at the top of the Planner. Each item ticks itself when the person does the thing,
 * so a new user always sees the one next step.
 */
export default function GettingStarted({ refreshKey, onGo }) {
  const [ob, setOb] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { fetchOnboarding().then(setOb).catch(() => {}); }, [refreshKey]);
  if (!ob || ob.dismissed || !ob.wizardDone) return null;
  const done = ob.done === ob.total;
  const next = ob.steps.find((x) => !x.done);
  async function dismiss() { setOb({ ...ob, dismissed: true }); saveOnboarding({ dismissed: true }).catch(() => {}); }

  return (
    <div className="gs panel" role="region" aria-label="Getting started">
      <div className="row between wrap" style={{ gap: 10 }}>
        <div className="row gap12" style={{ minWidth: 0 }}>
          <div className="gs-ring" aria-hidden="true" style={{ '--p': `${(ob.done / ob.total) * 100}%` }}><b>{ob.done}/{ob.total}</b></div>
          <div style={{ minWidth: 0 }}>
            <div className="gs-title">{done ? 'You are all set up' : 'Getting started'}</div>
            <div className="small muted">{done ? 'Everything on the list is done. Nice.' : <>Next: <b style={{ color: 'var(--head)' }}>{next.label}</b></>}</div>
          </div>
        </div>
        <div className="row gap8">
          {!done && <button className="btn-small btn-primary" onClick={() => onGo(next.go)}>Do this now</button>}
          <button className="btn-small" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? 'Hide list' : 'See all steps'}</button>
          <button className="icon-btn sm" onClick={dismiss} aria-label="Hide Getting started" title="Hide this. You can bring it back from the ? button.">×</button>
        </div>
      </div>
      {open && (
        <ol className="gs-list">
          {ob.steps.map((s) => (
            <li key={s.id} className={s.done ? 'done' : ''}>
              <span className="gs-tick">{s.done ? '✓' : ''}</span>
              <div><b>{s.label}</b><small>{s.hint}</small></div>
              {!s.done && <button className="link-btn" onClick={() => onGo(s.go)}>Go</button>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
