import { useState } from 'react';
import {
  proMe, saveProProfile, proClients, proClient, addClientNote,
  proTemplates, addProTemplate, sendClientPlan, clientWellbeing, proReviews, replyReview, reportReview,
} from '../lib/api.js';
import { ErrorNote, Spinner, Toggle, useLoad } from '../components/ui.jsx';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const ago = (s) => { if (!s) return ''; const d = Math.round((Date.now() - new Date(s).getTime()) / 86400000); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`; };

export function practitionerTabs(role) {
  return role === 'psychologist'
    ? [['clients', 'Clients'], ['notes', 'Notes'], ['profile', 'Profile']]
    : [['clients', 'Clients'], ['builder', 'Plan builder'], ['templates', 'Templates'], ['profile', 'Profile']];
}

export default function Practitioner({ user, tab, onTab }) {
  const me = useLoad(proMe, []);
  if (!me.data) return me.error ? <ErrorNote error={me.error} onRetry={me.reload} /> : <Spinner />;
  if (me.data.status !== 'verified') {
    return (
      <div className="page"><div className="panel pad" style={{ maxWidth: 640, margin: '40px auto' }}>
        <div className="card-title" style={{ fontSize: 22 }}>Your account is being checked</div>
        <p className="muted" style={{ lineHeight: 1.6, marginTop: 8 }}>An admin verifies your registration against the official register before your client pages unlock. {me.data.status === 'rejected' ? <><b>It was not approved.</b> {me.data.reviewNote ? `Reason: ${me.data.reviewNote}.` : ''}</> : 'This usually takes a little while. You will get an email when it is done.'}</p>
        <div className="sec-line"><span>Registration</span><b>{me.data.register} · {me.data.regNumber}</b></div>
        <div className="sec-line"><span>2-step sign-in</span><b>{me.data.twofa ? 'On' : 'Off'}</b></div>
      </div></div>
    );
  }
  return (
    <div className="page">
      {tab === 'clients' && <Clients pro={me.data} />}
      {tab === 'notes' && <Clients pro={me.data} notesOnly />}
      {tab === 'builder' && <PlanBuilder pro={me.data} />}
      {tab === 'templates' && <Templates />}
      {tab === 'profile' && <PublicProfile pro={me.data} onSaved={me.reload} />}
    </div>
  );
}

export function SharedProfile({ s }) {
  if (!s) return null;
  return (
    <div className="care-grid">
      {s.bodyGoal !== undefined && (
        <div className="panel pad">
          <div className="card-title">Body and goals</div>
          <div className="row wrap" style={{ gap: 6, margin: '8px 0' }}>{(s.bodyDetail?.goals || []).map((g) => <span key={g} className="chip static">{g}</span>)}</div>
          <div className="sec-line"><span>Height · weight</span><b>{s.bodyDetail?.height || '—'} cm · {s.bodyDetail?.weight || '—'} kg</b></div>
          <div className="sec-line"><span>Target</span><b>{s.bodyDetail?.target ? `${s.bodyDetail.target} kg${s.bodyDetail.by ? ` by ${s.bodyDetail.by}` : ''}` : '—'}</b></div>
          {s.healthNotes && <div className="small muted" style={{ marginTop: 8 }}>"{s.healthNotes}"</div>}
        </div>
      )}
      {s.hardPeriods && (
        <div className="panel pad">
          <div className="card-title">Hard-work periods</div>
          <div className="month-strip" style={{ marginTop: 10 }}>{MONTHS.map((m) => {
            const lv = (s.hardPeriods || []).some((h) => h.level === 'heavy' && (h.from + h.to).includes(m)) ? 'heavy' : (s.hardPeriods || []).some((h) => (h.from + h.to).includes(m)) ? 'busy' : '';
            return <span key={m} className={`mcell ${lv}`}>{m}</span>;
          })}</div>
          {(s.hardPeriods || []).map((h, i) => <div className="sec-line" key={i}><span>{h.from}{h.to ? ` – ${h.to}` : ''}</span><b>{h.label}</b></div>)}
        </div>
      )}
      {s.food && (
        <div className="panel pad">
          <div className="card-title">Food preferences</div>
          <div className="sec-line"><span>How they eat</span><b>{s.food.prefs?.howIEat || s.food.diet?.style || '—'}</b></div>
          <div className="sec-line"><span>Avoids</span><b>{(s.food.prefs?.allergies || s.food.diet?.avoid || []).join(', ') || 'None'}</b></div>
          <div className="sec-line"><span>Cuisines</span><b>{(s.food.prefs?.cuisines || []).join(', ') || '—'}</b></div>
          <div className="sec-line"><span>Cooking time</span><b>{s.food.diet?.cookMinutes ? `${s.food.diet.cookMinutes} min a meal` : '—'}</b></div>
        </div>
      )}
      {(s.exercise || s.location) && (
        <div className="panel pad">
          <div className="card-title">Exercise and location</div>
          {s.exercise && <div className="sec-line"><span>Level · days</span><b>{s.exercise.level} · {s.exercise.daysMin} to {s.exercise.daysMax}</b></div>}
          {s.exercise && <div className="sec-line"><span>Where</span><b>{(s.exercise.access || []).join(', ')}</b></div>}
          {s.location && <div className="sec-line"><span>Location</span><b>{[s.location.city, s.location.country].filter(Boolean).join(', ') || '—'}</b></div>}
          <div className="sec-line"><span>Weekly summary</span>{s.growth ? <b>Shared</b> : <span className="badge">Not shared</span>}</div>
        </div>
      )}
    </div>
  );
}

function Clients({ pro, notesOnly }) {
  const { data, error, reload } = useLoad(proClients, []);
  const [sel, setSel] = useState(null);
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const chosen = sel != null ? data.clients.find((c) => c.clientId === sel) : data.clients[0];
  return (
    <div>
      <div className="row between wrap"><div><h2 className="page-h">Clients</h2><div className="small muted" style={{ marginTop: 4 }}>You see only what each client chose to share. Never their planner, diet or private notes beyond what they share.</div></div></div>
      <div className="find-grid" style={{ gridTemplateColumns: '240px 1fr' }}>
        <div className="panel pad">
          <div className="lbl">Clients · {data.clients.length}</div>
          {data.clients.length === 0 && <div className="small muted">No clients yet. Accept a request to start.</div>}
          {data.clients.map((c) => (
            <button key={c.clientId} className={`inbox-row${chosen?.clientId === c.clientId ? ' on' : ''}`} onClick={() => setSel(c.clientId)}>
              <span className="av sm">{c.name[0]}</span><span className="ib-main"><b>{c.name}</b><small>since {fmtDate(c.since)}</small></span>
            </button>
          ))}
          <div className="note-box" style={{ marginTop: 12 }}>You see only what each client chose to share.</div>
        </div>
        <div>{chosen ? <ClientDetail clientId={chosen.clientId} pro={pro} notesOnly={notesOnly} /> : <div className="panel pad"><div className="small muted">Select a client.</div></div>}</div>
      </div>
    </div>
  );
}

function ClientDetail({ clientId, pro, notesOnly }) {
  const { data, error, reload } = useLoad(() => proClient(clientId), [clientId]);
  const wb = useLoad(() => (pro.kind === 'psychologist' ? clientWellbeing(clientId) : Promise.resolve({ shared: false })), [clientId]);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const saveNote = async () => { setErr(''); try { await addClientNote(clientId, note); setNote(''); reload(); } catch (e) { setErr(e.message); } };
  return (
    <div>
      <div className="panel pad">
        <div className="row between"><div className="card-title" style={{ fontSize: 22 }}>{data.name}</div></div>
      </div>
      {pro.kind === 'psychologist' && wb.data?.shared && (
        <div className="panel pad">
          <div className="card-title">Wellbeing report</div>
          <div className="small muted" style={{ margin: '3px 0 8px' }}>From the weekly notes the client shares. Patterns only — never the full text of a planner.</div>
          {(wb.data.weeks || []).slice(0, 6).map((w, i) => (
            <div className="sec-line" key={i}><span>{fmtDate(w.week)}</span><b>{(w.themes || []).map((t) => t.label).join(', ') || '—'}</b><span className={`badge ${w.sentiment < 0 ? 'warn' : 'ok'}`}>{w.sentiment < 0 ? 'low' : 'ok'}</span></div>
          ))}
        </div>
      )}
      {!notesOnly && <SharedProfile s={data} />}
      <div className="panel pad">
        <div className="row between"><div className="card-title">Your notes</div><span className="badge">Private to you</span></div>
        <div className="small muted" style={{ margin: '3px 0 8px' }}>Only you ever see these. The client and the admin never do.</div>
        {err && <div className="error-note" style={{ marginBottom: 8 }}>{err}</div>}
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} style={{ width: '100%' }} placeholder="e.g. Session 6: exam pressure. Try one fixed evening call a week." />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}><button className="btn-small btn-primary" onClick={saveNote} disabled={!note.trim()}>Add note</button></div>
        {(data.notes || []).map((n) => <div className="note-item" key={n.id}><div className="small muted">{fmtDate(n.created_at)}</div>{n.body}</div>)}
      </div>
    </div>
  );
}

const LIBRARY = { meal: ['Oats, banana and eggs', 'Poha with peanuts', 'Dal, rice and salad', 'Chickpea bowl', 'Paneer wrap', 'Tofu stir fry', 'Veg omelette', 'Yogurt and nuts'], workout: ['Push · Gym 45 min', 'Walk 30 min', 'Legs · Gym 45 min', 'Mobility 20 min'] };
const ROWS = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Workout'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function PlanBuilder({ pro }) {
  const clients = useLoad(proClients, []);
  const [clientId, setClientId] = useState(null);
  const [cat, setCat] = useState('meal');
  const [title, setTitle] = useState('Fat loss 1,600');
  const [grid, setGrid] = useState(() => ROWS.map(() => DAYS.map(() => '')));
  const [msg, setMsg] = useState('');
  const set = (r, d, v) => setGrid((g) => g.map((row, ri) => (ri === r ? row.map((c, di) => (di === d ? v : c)) : row)));
  const filled = grid.flat().filter(Boolean).length;
  const daysFilled = DAYS.filter((_, d) => ROWS.some((_, r) => grid[r][d])).length;
  const assign = async () => {
    if (!clientId) { setMsg('Pick a client first.'); return; }
    const body = { days: DAYS.map((_, d) => ({ day: DAYS[d], items: ROWS.map((r, ri) => ({ slot: r, text: grid[ri][d] })).filter((x) => x.text) })) };
    try { await sendClientPlan(clientId, { kind: cat === 'workout' ? 'exercise' : 'mixed', title, body }); setMsg('Plan assigned to the client.'); } catch (e) { setMsg(e.message); }
  };
  const saveTpl = async () => { try { await addProTemplate({ kind: 'diet', title, body: { grid } }); setMsg('Saved as a template.'); } catch (e) { setMsg(e.message); } };
  return (
    <div>
      <div className="row between wrap" style={{ gap: 10 }}>
        <div><h2 className="page-h">Plan builder</h2><div className="small muted" style={{ marginTop: 4 }}>Type an item into a slot. The same screen builds your templates for other clients.</div></div>
        <div className="row gap8">
          <select value={clientId || ''} onChange={(e) => setClientId(Number(e.target.value) || null)}><option value="">Choose a client…</option>{(clients.data?.clients || []).map((c) => <option key={c.clientId} value={c.clientId}>{c.name}</option>)}</select>
          <button className="btn-small" onClick={saveTpl}>Save as template</button>
          <button className="btn-small btn-primary" onClick={assign}>Assign to client</button>
        </div>
      </div>
      {msg && <div className="note-box" style={{ marginTop: 10 }}>{msg}</div>}
      <div className="find-grid" style={{ gridTemplateColumns: '220px 1fr' }}>
        <div className="panel pad">
          <div className="lbl">Library</div>
          <div className="seg two" style={{ marginBottom: 8 }}><button className={cat === 'meal' ? 'on' : ''} onClick={() => setCat('meal')}>Meals</button><button className={cat === 'workout' ? 'on' : ''} onClick={() => setCat('workout')}>Workouts</button></div>
          <div className="chip-col">{LIBRARY[cat].map((x) => <span key={x} className="lib-item">{x}</span>)}</div>
          <div className="small muted" style={{ marginTop: 10 }}>Type any item straight into a slot on the right.</div>
        </div>
        <div className="panel pad" style={{ overflowX: 'auto' }}>
          <input className="plan-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <table className="plan-grid">
            <thead><tr><th />{DAYS.map((d) => <th key={d} style={{ textAlign: 'center' }}>{d}</th>)}</tr></thead>
            <tbody>
              {ROWS.map((row, ri) => (
                <tr key={row}><th>{row}</th>{DAYS.map((d, di) => (
                  <td key={d}><input value={grid[ri][di]} onChange={(e) => set(ri, di, e.target.value)} placeholder="+ add" aria-label={`${row} ${d}`} /></td>
                ))}</tr>
              ))}
            </tbody>
          </table>
          <div className="stat-row" style={{ marginTop: 14 }}>
            <div className="panel pad stat-card"><div className="stat-big">{filled}</div><div className="small muted">items in the plan</div></div>
            <div className="panel pad stat-card"><div className="stat-big">{daysFilled} of 7</div><div className="small muted">days filled</div></div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Templates() {
  const { data, error, reload } = useLoad(proTemplates, []);
  const [title, setTitle] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const add = async () => { if (!title.trim()) return; await addProTemplate({ kind: 'diet', title }); setTitle(''); reload(); };
  return (
    <div>
      <div className="row between wrap"><div><h2 className="page-h">Templates</h2><div className="small muted" style={{ marginTop: 4 }}>Reusable plans you start a client from. Save one from the Plan builder, or add a title here.</div></div>
        <div className="row gap8"><input type="text" placeholder="New template title" value={title} onChange={(e) => setTitle(e.target.value)} /><button className="btn-small btn-primary" onClick={add}>Add</button></div>
      </div>
      <div className="pro-grid" style={{ marginTop: 16 }}>
        {data.templates.map((t) => <div className="panel pad" key={t.id}><b style={{ color: 'var(--head)' }}>{t.title}</b><div className="small muted">{t.kind} · {fmtDate(t.created_at)}</div></div>)}
        {!data.templates.length && <div className="small muted">No templates yet.</div>}
      </div>
    </div>
  );
}

function PublicProfile({ pro, onSaved }) {
  const reviews = useLoad(proReviews, []);
  const [f, setF] = useState({ headline: pro.headline, bio: pro.bio, specialties: pro.specialties || [], languages: pro.languages || [], fee: pro.fee, accepting: pro.accepting });
  const [saved, setSaved] = useState('');
  const [newSpec, setNewSpec] = useState('');
  const save = async (patch) => { const next = { ...f, ...patch }; setF(next); try { await saveProProfile(next); setSaved('Saved'); setTimeout(() => setSaved(''), 1400); onSaved?.(); } catch (e) { setSaved(e.message); } };
  const total = (reviews.data?.distribution || []).reduce((a, b) => a + b, 0);
  return (
    <div>
      <div className="row between wrap" style={{ gap: 10 }}>
        <div><h2 className="page-h">My public profile</h2><div className="small muted" style={{ marginTop: 4 }}>What people see when they look for a {pro.proLabel.toLowerCase()}. {saved && <b style={{ color: 'var(--acc-text)' }}>· {saved}</b>}</div></div>
        <span className="badge ok">Verified · {pro.regNumber}</span>
      </div>
      <div className="care-grid">
        <div className="col">
          <div className="panel pad">
            <div className="lbl">About me</div>
            <textarea rows={3} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} onBlur={() => save({})} style={{ width: '100%' }} />
            <div className="lbl" style={{ marginTop: 14 }}>Headline</div>
            <input type="text" value={f.headline} onChange={(e) => setF({ ...f, headline: e.target.value })} onBlur={() => save({})} style={{ width: '100%' }} />
            <div className="lbl" style={{ marginTop: 14 }}>Focus areas</div>
            <div className="row wrap" style={{ gap: 6 }}>
              {f.specialties.map((s) => <button key={s} className="chip on" onClick={() => save({ specialties: f.specialties.filter((x) => x !== s) })}>{s} ×</button>)}
              <input type="text" value={newSpec} placeholder="+ Add" onChange={(e) => setNewSpec(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newSpec.trim()) { save({ specialties: [...f.specialties, newSpec.trim()] }); setNewSpec(''); } }} style={{ width: 120 }} />
            </div>
            <div className="field-row" style={{ marginTop: 14 }}>
              <label className="field grow"><span>Languages (comma separated)</span><input type="text" value={f.languages.join(', ')} onChange={(e) => setF({ ...f, languages: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} onBlur={() => save({})} /></label>
              <label className="field grow"><span>Fee</span><input type="text" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} onBlur={() => save({})} placeholder="From 1,500 a month" /></label>
            </div>
          </div>
          <div className="panel pad">
            <div className="card-title">Taking new clients</div>
            <div className="share-row"><div><b>Open to new requests</b></div><Toggle on={f.accepting} onChange={(v) => save({ accepting: v })} label="Accepting" /></div>
            <div className="sec-line"><span>Clients' average plan success</span><b>{pro.success == null ? '—' : `${pro.success}%`}</b></div>
            <div className="sec-line"><span>Current clients</span><b>{pro.clients}</b></div>
          </div>
        </div>
        <div className="col">
          <div className="panel pad">
            <div className="row between"><div className="card-title">Reviews</div><div>★ <b>{reviews.data?.rating ?? '–'}</b> ({total})</div></div>
            <div className="small muted" style={{ margin: '3px 0 8px' }}>Only people linked for at least 4 weeks can review. You can reply once and report a review that breaks the policy.</div>
            {[5, 4, 3, 2, 1].map((star, i) => {
              const n = (reviews.data?.distribution || [])[i] || 0;
              return <div className="row gap8 small" key={star} style={{ alignItems: 'center' }}><span>{star}★</span><div className="track" style={{ flex: 1, height: 7, borderRadius: 4, background: 'var(--track)', overflow: 'hidden' }}><div style={{ width: total ? `${(n / total) * 100}%` : 0, height: '100%', background: '#c9922f' }} /></div><span>{n}</span></div>;
            })}
          </div>
          <div className="panel pad">
            <div className="card-title">Latest</div>
            {(reviews.data?.reviews || []).length === 0 && <div className="small muted">No reviews yet.</div>}
            {(reviews.data?.reviews || []).map((r) => <ReviewItem key={r.id} r={r} onReload={reviews.reload} />)}
          </div>
        </div>
      </div>
    </div>
  );
}

function ReviewItem({ r, onReload }) {
  const [reply, setReply] = useState(r.reply || '');
  const [editing, setEditing] = useState(false);
  return (
    <div style={{ padding: '10px 0', borderTop: '1px solid var(--line2)' }}>
      <div className="row between"><b style={{ color: 'var(--head)' }}>{'★'.repeat(r.rating)}<span className="muted">{'★'.repeat(5 - r.rating)}</span></b>{r.weeks != null && <span className="small muted">Linked {r.weeks} weeks</span>}</div>
      {r.body && <div className="small" style={{ marginTop: 3 }}>{r.body}</div>}
      {r.reply && !editing && <div className="small muted" style={{ marginTop: 4 }}><b>You replied:</b> {r.reply}</div>}
      <div className="row gap8" style={{ marginTop: 4 }}>
        {editing ? (
          <><input type="text" value={reply} onChange={(e) => setReply(e.target.value)} style={{ flex: 1 }} /><button className="link-btn" onClick={async () => { await replyReview(r.id, reply); setEditing(false); onReload(); }}>Save</button></>
        ) : (
          <><button className="link-btn" onClick={() => setEditing(true)}>Reply</button><button className="link-btn danger-t" onClick={async () => { await reportReview(r.id, 'Reported'); onReload(); }}>Report</button></>
        )}
      </div>
    </div>
  );
}
