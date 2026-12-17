import { useEffect, useMemo, useState } from 'react';
import { addRow, createTracker, deleteRow, deleteTracker, fetchAreas, fetchFollowups, fetchTemplates, fetchTracker, fetchTrackers, patchRow, patchTracker } from '../lib/api.js';
import { Confirm, ErrorNote, Modal, Seg, Spinner, Toggle, useLoad } from '../components/ui.jsx';
import { DOMAINS } from '../lib/domains.js';

const TYPES = [['text', 'Short text'], ['longtext', 'Long text'], ['select', 'Choice'], ['date', 'Date'], ['number', 'Number'], ['url', 'Link'], ['checkbox', 'Yes / No']];
const STAGE_COLOR = ['mute', 'pro', 'spi', 'soc', 'per', 'mute'];
const fmtDate = (s) => (s ? new Date(`${s}T00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const titleKey = (t) => (t.fields.find((f) => f.type === 'text') || t.fields[0] || {}).key;

export default function Trackers() {
  const list = useLoad(fetchTrackers, []);
  const [sel, setSel] = useState(null);
  const [building, setBuilding] = useState(null); // null | {mode:'new'} | {mode:'edit'}
  const trackers = list.data?.trackers || [];
  useEffect(() => { if (!sel && trackers.length) setSel(trackers[0].id); }, [trackers, sel]);

  if (!list.data) return list.error ? <ErrorNote error={list.error} onRetry={list.reload} /> : <Spinner />;

  return (
    <div className="page trackers-grid">
      <div className="col">
        <div className="panel pad">
          <div className="row between" style={{ marginBottom: 6 }}><div className="card-title">My trackers</div></div>
          {trackers.map((t) => (
            <button key={t.id} className={`nav-i${sel === t.id ? ' on' : ''}`} onClick={() => setSel(t.id)}>{t.name}<span className="ct">{t.count}</span></button>
          ))}
          {!trackers.length && <p className="muted small" style={{ padding: '6px 2px' }}>No trackers yet. Create your first one, for example a job application list.</p>}
          <button className="btn-small btn-primary" style={{ marginTop: 10, width: '100%' }} onClick={() => setBuilding({ mode: 'new' })}>+ New tracker</button>
        </div>
        <FollowUps trackers={trackers} onOpen={setSel} />
      </div>

      {sel && trackers.find((t) => t.id === sel)
        ? <TrackerView key={sel} id={sel} onEdit={() => setBuilding({ mode: 'edit' })} onDeleted={() => { setSel(null); list.reload(); }} onChanged={list.reload} building={building} setBuilding={setBuilding} />
        : <div className="panel pad empty-state" style={{ gridColumn: 'span 1' }}><div className="card-title" style={{ fontSize: 28 }}>Track anything that has stages</div><p className="muted" style={{ maxWidth: 480, lineHeight: 1.6 }}>Job applications, networking contacts, assignments, a reading list. Pick a ready-made one or design your own fields.</p><button className="btn-small btn-primary" onClick={() => setBuilding({ mode: 'new' })}>Create a tracker</button></div>}

      {building?.mode === 'new' && <Builder mode="new" onClose={() => setBuilding(null)} onSaved={(t) => { setBuilding(null); setSel(t.id); list.reload(); }} />}
    </div>
  );
}

function FollowUps({ trackers, onOpen }) {
  const withFollow = trackers.filter((t) => t.followField);
  const [items, setItems] = useState([]);
  useEffect(() => {
    let off = false;
    Promise.all(withFollow.map((t) => fetchFollowups(t.id).then((r) => r.items.map((i) => ({ ...i, tracker: t }))).catch(() => []))).then((x) => { if (!off) setItems(x.flat().sort((a, b) => a.date.localeCompare(b.date))); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackers.map((t) => `${t.id}:${t.count}`).join('|')]);
  return (
    <div className="panel pad">
      <div className="card-title">Follow-ups due</div>
      <div className="small muted" style={{ margin: '3px 0 6px' }}>Next two weeks, from all your trackers</div>
      {items.length === 0 && <p className="muted small">Nothing due. Add a follow-up date to a row and it shows up here.</p>}
      {items.slice(0, 8).map((i) => (
        <button key={`${i.tracker.id}-${i.id}`} className="followup" onClick={() => onOpen(i.tracker.id)}>
          <span><b>{i.title}</b><small>{i.tracker.name}</small></span>
          <span className={`badge ${i.overdue ? 'bad' : i.thisWeek ? 'warn' : 'ok'}`}>{i.overdue ? 'overdue · ' : ''}{fmtDate(i.date)}</span>
        </button>
      ))}
    </div>
  );
}

function TrackerView({ id, onEdit, onDeleted, onChanged, building, setBuilding }) {
  const { data, error, reload, setData } = useLoad(() => fetchTracker(id), [id]);
  const [view, setView] = useState('board');
  const [editing, setEditing] = useState(null); // row | {new:true}
  const [confirm, setConfirm] = useState(false);
  const [drag, setDrag] = useState(null);
  const [q, setQ] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const { tracker: t, rows } = data;
  const board = t.fields.find((f) => f.key === t.boardField);
  const tk = titleKey(t);
  const shown = rows.filter((r) => !q || JSON.stringify(r.data).toLowerCase().includes(q.toLowerCase()));
  const mode = board ? view : 'table';

  async function move(rid, value) {
    setData({ ...data, rows: rows.map((r) => (r.id === rid ? { ...r, data: { ...r.data, [t.boardField]: value } } : r)) });
    try { await patchRow(id, rid, { [t.boardField]: value }); onChanged(); } catch { reload(); }
  }
  async function saveRow(row, form) {
    if (row.new) await addRow(id, form); else await patchRow(id, row.id, form);
    setEditing(null); reload(); onChanged();
  }
  async function removeRow(row) { await deleteRow(id, row.id); setEditing(null); reload(); onChanged(); }

  return (
    <div className="col">
      <div className="panel pad tracker-main">
        <div className="row between wrap" style={{ gap: 10 }}>
          <div>
            <div className="card-title" style={{ fontSize: 26 }}>{t.name}</div>
            <div className="small muted" style={{ marginTop: 3 }}>{rows.length} {rows.length === 1 ? 'row' : 'rows'}{t.areaId ? ` · counts toward ${t.areaId}` : ''}{t.alber ? ' · Alber can read this' : ''}{t.planner && t.followField ? ' · follow-ups go to the planner' : ''}</div>
          </div>
          <div className="row gap8 wrap">
            <input type="text" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 150 }} aria-label="Search rows" />
            {board && <Seg value={view} onChange={setView} small options={[{ id: 'board', label: 'Board' }, { id: 'table', label: 'Table' }]} />}
            <button className="btn-small" onClick={onEdit}>Edit fields</button>
            <button className="btn-small btn-primary" onClick={() => setEditing({ new: true, data: {} })}>+ Add</button>
          </div>
        </div>

        {rows.length === 0 && <div className="empty-note" style={{ padding: 40 }}>Nothing here yet. Add your first row.</div>}

        {mode === 'board' && rows.length > 0 && (
          <div className="board" style={{ gridTemplateColumns: `repeat(${board.options.length}, minmax(140px, 1fr))` }}>
            {board.options.map((opt, ci) => {
              const col = shown.filter((r) => r.data[t.boardField] === opt);
              return (
                <div key={opt} className="kcol" style={{ '--c': `var(--${STAGE_COLOR[ci % 6] === 'mute' ? 'mute' : STAGE_COLOR[ci % 6]})` }}
                  onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={() => { if (drag && drag.data[t.boardField] !== opt) move(drag.id, opt); setDrag(null); }}>
                  <div className="kh"><span>{opt}</span><span>{col.length}</span></div>
                  {col.map((r) => (
                    <div key={r.id} className="kcard" draggable onDragStart={() => setDrag(r)} onDragEnd={() => setDrag(null)} onClick={() => setEditing(r)} tabIndex={0} role="button" onKeyDown={(e) => e.key === 'Enter' && setEditing(r)}>
                      <b>{r.data[tk] || 'Untitled'}</b>
                      {t.fields.filter((f) => f.key !== tk && f.key !== t.boardField && r.data[f.key] && f.type !== 'longtext' && f.type !== 'url').slice(0, 2).map((f) => <span key={f.key}>{f.type === 'date' ? `${f.label}: ${fmtDate(r.data[f.key])}` : String(r.data[f.key])}</span>)}
                    </div>
                  ))}
                  {col.length === 0 && <div className="kcard empty">Drop here</div>}
                </div>
              );
            })}
          </div>
        )}

        {mode === 'table' && rows.length > 0 && (
          <div style={{ overflowX: 'auto', marginTop: 10 }}>
            <table className="t">
              <thead><tr>{t.fields.filter((f) => f.type !== 'longtext').map((f) => <th key={f.key}>{f.label}</th>)}</tr></thead>
              <tbody>{shown.map((r) => (
                <tr key={r.id} onClick={() => setEditing(r)} className="clickable-row">
                  {t.fields.filter((f) => f.type !== 'longtext').map((f) => <td key={f.key}>{f.type === 'date' ? fmtDate(r.data[f.key]) : f.type === 'checkbox' ? (r.data[f.key] ? '✓' : '') : f.type === 'url' && r.data[f.key] ? <a href={r.data[f.key]} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>link</a> : String(r.data[f.key] ?? '')}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>

      {editing && <RowForm tracker={t} row={editing} onClose={() => setEditing(null)} onSave={(f) => saveRow(editing, f)} onDelete={() => removeRow(editing)} />}
      {building?.mode === 'edit' && <Builder mode="edit" tracker={t} onClose={() => setBuilding(null)} onSaved={() => { setBuilding(null); reload(); onChanged(); }} onDelete={() => { setBuilding(null); setConfirm(true); }} />}
      {confirm && <Confirm danger confirmLabel="Delete tracker" text={`Delete "${t.name}" and all ${rows.length} rows in it? This cannot be undone.`} onNo={() => setConfirm(false)} onYes={async () => { await deleteTracker(id); onDeleted(); }} />}
    </div>
  );
}

function RowForm({ tracker, row, onClose, onSave, onDelete }) {
  const [f, setF] = useState(row.data || {});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  async function submit(e) { e.preventDefault(); setBusy(true); try { await onSave(f); } catch (x) { setErr(x.message); setBusy(false); } }
  return (
    <Modal title={row.new ? `Add to ${tracker.name}` : 'Edit row'} onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        {tracker.fields.map((fl, i) => (
          <label key={fl.key} className={fl.type === 'longtext' ? 'wide' : ''}>
            {fl.label}
            {fl.type === 'select' ? <select value={f[fl.key] ?? ''} onChange={(e) => set(fl.key, e.target.value)}><option value="">–</option>{fl.options.map((o) => <option key={o}>{o}</option>)}</select>
              : fl.type === 'longtext' ? <textarea rows={3} value={f[fl.key] ?? ''} onChange={(e) => set(fl.key, e.target.value)} />
                : fl.type === 'checkbox' ? <input type="checkbox" checked={!!f[fl.key]} onChange={(e) => set(fl.key, e.target.checked)} />
                  : <input type={fl.type === 'number' ? 'number' : fl.type === 'date' ? 'date' : fl.type === 'url' ? 'url' : 'text'} value={f[fl.key] ?? ''} onChange={(e) => set(fl.key, e.target.value)} autoFocus={i === 0} />}
          </label>
        ))}
        {err && <div className="error-note wide">{err}</div>}
        <div className="row between wide">
          {!row.new ? <button type="button" className="btn-small danger" onClick={onDelete}>Delete</button> : <span />}
          <div className="row gap8"><button type="button" className="btn-small" onClick={onClose}>Cancel</button><button className="btn-small btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
        </div>
      </form>
    </Modal>
  );
}

function Builder({ mode, tracker, onClose, onSaved, onDelete }) {
  const tpl = useLoad(fetchTemplates, []);
  const areas = useLoad(fetchAreas, []);
  const [name, setName] = useState(tracker?.name || '');
  const [fields, setFields] = useState(tracker?.fields || null);
  const [templateKey, setTemplateKey] = useState(null);
  const [boardField, setBoardField] = useState(tracker?.boardField || '');
  const [followField, setFollowField] = useState(tracker?.followField || '');
  const [areaId, setAreaId] = useState(tracker?.areaId || '');
  const [alber, setAlber] = useState(tracker?.alber ?? true);
  const [planner, setPlanner] = useState(tracker?.planner ?? true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const pick = (k) => {
    const t = tpl.data.templates.find((x) => x.key === k);
    setTemplateKey(k);
    setName(t.name); setFields(t.fields.map((f) => ({ ...f, options: f.options ? [...f.options] : undefined })));
    setBoardField(t.boardField || ''); setFollowField(t.followField || ''); setAreaId(t.areaId || '');
  };
  if (!fields && mode === 'new') {
    return (
      <Modal title="New tracker" onClose={onClose} wide>
        {!tpl.data ? <Spinner /> : (
          <>
            <p className="muted" style={{ marginBottom: 12, fontSize: 13 }}>Start from a ready-made tracker, or design your own from scratch.</p>
            <div className="tpl-grid">
              {tpl.data.templates.map((t) => (
                <button key={t.key} className="pcard" style={{ '--c': 'var(--acc)' }} onClick={() => pick(t.key)}><h4>{t.name}</h4><p>{t.description}</p></button>
              ))}
            </div>
          </>
        )}
      </Modal>
    );
  }
  const selectFields = fields.filter((f) => f.type === 'select');
  const dateFields = fields.filter((f) => f.type === 'date');
  const upd = (i, patch) => setFields(fields.map((f, k) => (k === i ? { ...f, ...patch } : f)));

  async function save() {
    setBusy(true); setErr('');
    const body = { name, fields, boardField: boardField || null, followField: followField || null, areaId: areaId || null, alber, planner, templateKey: templateKey || undefined };
    try {
      if (mode === 'new') { const out = await createTracker(body); await patchTracker(out.tracker.id, { alber, planner }); onSaved(out.tracker); }
      else { await patchTracker(tracker.id, body); onSaved(tracker); }
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  return (
    <Modal title={mode === 'new' ? 'Design your tracker' : `Edit ${tracker.name}`} onClose={onClose} wide>
      <div className="builder">
        <label className="field-l">Name<input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Job applications" /></label>
        <div className="lbl" style={{ marginTop: 14 }}>Fields</div>
        {fields.map((f, i) => (
          <div className="bfield" key={f.key || i}>
            <input type="text" value={f.label} onChange={(e) => upd(i, { label: e.target.value })} aria-label="Field name" placeholder="Field name" />
            <select value={f.type} onChange={(e) => upd(i, { type: e.target.value, options: e.target.value === 'select' ? f.options || ['To do', 'Doing', 'Done'] : undefined })} aria-label="Field type">{TYPES.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
            {f.type === 'select' ? <input type="text" value={(f.options || []).join(', ')} onChange={(e) => upd(i, { options: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} aria-label="Choices, separated by commas" placeholder="Choices, separated by commas" /> : <span />}
            <span className="row" style={{ gap: 4 }}>
              <button type="button" className="icon-btn sm" disabled={i === 0} onClick={() => { const n = [...fields]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setFields(n); }} aria-label="Move up">↑</button>
              <button type="button" className="icon-btn sm" onClick={() => setFields(fields.filter((_, k) => k !== i))} aria-label="Remove field" disabled={fields.length <= 1}>×</button>
            </span>
          </div>
        ))}
        <button type="button" className="link-btn" onClick={() => setFields([...fields, { label: '', type: 'text' }])} disabled={fields.length >= 20}>＋ Add a field</button>

        <div className="two-col" style={{ marginTop: 16, gap: 16 }}>
          <label className="field-l">Show as a board by<select value={boardField} onChange={(e) => setBoardField(e.target.value)}><option value="">No board, just a table</option>{selectFields.map((f) => <option key={f.key || f.label} value={f.key || f.label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}>{f.label}</option>)}</select></label>
          <label className="field-l">Follow-up date field<select value={followField} onChange={(e) => setFollowField(e.target.value)}><option value="">None</option>{dateFields.map((f) => <option key={f.key || f.label} value={f.key || f.label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}>{f.label}</option>)}</select></label>
          <label className="field-l">Counts toward (for your Growth score)<select value={areaId} onChange={(e) => setAreaId(e.target.value)}><option value="">Nothing</option>{DOMAINS.map((d) => <optgroup key={d.id} label={d.label}>{(areas.data?.areas || []).filter((a) => a.domain === d.id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>)}</select></label>
        </div>
        <div className="toggles">
          <div className="row between"><span>Let Alber read this tracker<small>So he can mention follow-ups and progress</small></span><Toggle on={alber} onChange={setAlber} label="Let Alber read this tracker" /></div>
          <div className="row between"><span>Add follow-ups to my planner<small>Rows with a date this week become small tasks</small></span><Toggle on={planner} onChange={setPlanner} label="Add follow-ups to my planner" /></div>
        </div>
        {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}
        <div className="row between" style={{ marginTop: 16 }}>
          {mode === 'edit' ? <button className="btn-small danger" onClick={onDelete}>Delete tracker</button> : <button className="btn-small" onClick={() => setFields(null)}>← Templates</button>}
          <div className="row gap8"><button className="btn-small" onClick={onClose}>Cancel</button><button className="btn-small btn-primary" onClick={save} disabled={busy || !name.trim() || !fields.some((f) => f.label.trim())}>{busy ? 'Saving…' : mode === 'new' ? 'Create tracker' : 'Save changes'}</button></div>
        </div>
      </div>
    </Modal>
  );
}
