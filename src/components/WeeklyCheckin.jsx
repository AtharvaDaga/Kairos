import { useEffect, useState } from 'react';
import { approveQuestion, fetchCheckin, saveCheckin } from '../lib/api.js';
import { ErrorNote, Modal, Spinner } from './ui.jsx';

const hintFor = (q) => q.hint || (q.kind === 'rating' ? '1 poor, 5 great' : q.kind === 'percent' ? 'Percentage' : q.unit || 'A number');

/**
 * "How did Week N go?" The questions are built from the person's priority boxes: reviewed bank questions when a box
 * matches one, otherwise questions Alber drafted that wait here for a yes. Answers save together with an optional note.
 */
export default function WeeklyCheckin({ week, onClose, onSaved }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [answers, setAnswers] = useState({});
  const [note, setNote] = useState('');
  const [edit, setEdit] = useState(null); // { id, text }
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetchCheckin(week.id).then((d) => {
      if (!live) return;
      setData(d); setNote(d.note || '');
      setAnswers(Object.fromEntries(d.groups.flatMap((g) => g.questions).map((q) => [q.id, q.value])));
    }).catch((e) => live && setError(e));
    return () => { live = false; };
  }, [week.id]);

  const patchQ = (id, patch) => setData((d) => ({ ...d, groups: d.groups.map((g) => ({ ...g, questions: g.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)) })) }));
  const dropQ = (id) => setData((d) => ({ ...d, groups: d.groups.map((g) => ({ ...g, questions: g.questions.filter((q) => q.id !== id) })).filter((g) => g.questions.length) }));

  async function decide(q, action, text) {
    setErr('');
    try {
      await approveQuestion(q.id, action, text);
      if (action === 'discard') dropQ(q.id); else patchQ(q.id, { approved: true, ...(text ? { text } : {}) });
      setEdit(null);
    } catch (e) { setErr(e.message); }
  }

  async function save() {
    setBusy(true); setErr('');
    try { await saveCheckin(week.id, answers, note); onSaved?.(); onClose(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  const title = `How did ${week.title.split(' of ')[0]} go?`;
  return (
    <Modal title={title} onClose={onClose} wide>
      {!data ? (error ? <ErrorNote error={error} /> : <Spinner />) : (
        <>
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 8 }}>About a minute. These questions are built from your priorities, so they change when your priorities do. Leave any you do not want to answer.</p>
          <div className="row gap8 wrap small" style={{ marginBottom: 6 }}>
            <span className="muted">Built from</span>
            {data.groups.filter((g) => g.boxId).map((g) => <span key={g.boxId} className="chip on" style={{ '--c': `var(--${g.domain || 'acc'})` }}>{g.title}</span>)}
          </div>
          {data.groups.length === 0 && <p className="muted" style={{ marginTop: 14 }}>You have no priority boxes yet, so there is nothing to ask. Add one in Priorities.</p>}
          {data.groups.map((g) => (
            <div key={g.boxId || 'other'} style={{ marginTop: 14 }}>
              <div className="row gap8 small muted upper"><span className="dd" style={{ background: g.domain ? `var(--${g.domain})` : 'var(--mute)' }} />{g.title}</div>
              {g.questions.map((q) => (
                <div key={q.id}>
                  {q.approved === false && (
                    <div className="note-box" style={{ marginTop: 8 }}>
                      {edit?.id === q.id ? (
                        <div className="row gap8 wrap"><input type="text" value={edit.text} onChange={(e) => setEdit({ id: q.id, text: e.target.value })} style={{ flex: 1, minWidth: 220 }} aria-label="Question" /><button className="btn-small btn-primary" onClick={() => decide(q, 'edit', edit.text)}>Save question</button><button className="btn-small" onClick={() => setEdit(null)}>Cancel</button></div>
                      ) : (
                        <div className="row between wrap" style={{ gap: 8 }}>
                          <span className="small"><b>Alber drafted this question.</b> Keep it and it repeats every week, so you can see a trend.</span>
                          <span className="row gap8"><button className="btn-small btn-primary" onClick={() => decide(q, 'keep')}>Keep</button><button className="btn-small" onClick={() => setEdit({ id: q.id, text: q.text })}>Edit</button><button className="btn-small" onClick={() => decide(q, 'discard')}>Do not track</button></span>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="result-row">
                    <div><b>{q.text}</b><small>{hintFor(q)}{q.source === 'drafted' && q.approved === false ? ' · drafted by Alber' : ''}</small></div>
                    {q.kind === 'rating' ? (
                      <div className="rate" role="group" aria-label={q.text}>
                        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={answers[q.id] === n ? 'on' : ''} aria-pressed={answers[q.id] === n} onClick={() => setAnswers({ ...answers, [q.id]: answers[q.id] === n ? null : n })}>{n}</button>)}
                      </div>
                    ) : (
                      <input type="number" min="0" max={q.kind === 'percent' ? 100 : undefined} value={answers[q.id] ?? ''} placeholder={q.kind === 'percent' ? '%' : q.unit || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value === '' ? null : Number(e.target.value) })} style={{ width: 84 }} aria-label={q.text} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
          <div style={{ marginTop: 16 }}>
            <div className="lbl">Anything you want to say about the week? <span className="muted" style={{ textTransform: 'none', letterSpacing: 0 }}>(optional)</span></div>
            <textarea rows={3} value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} placeholder="A line or two is enough. Alber looks for what keeps coming back." style={{ width: '100%' }} />
            {data.recurring?.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>Alber noticed {data.recurring.map((r) => `${r.label.toLowerCase()} (${r.weeks} of the last 4 weeks)`).join(', ')}.</div>}
          </div>
        </>
      )}
      {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}
      <div className="row gap8" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
        <button className="btn-small" onClick={onClose}>Cancel</button>
        <button className="btn-small btn-primary" onClick={save} disabled={busy || !data}>{busy ? 'Saving…' : 'Save check-in'}</button>
      </div>
    </Modal>
  );
}
