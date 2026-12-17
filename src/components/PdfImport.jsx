import { useState } from 'react';
import { useLoad, ErrorNote, Spinner } from './ui.jsx';
import { fetchImport, editImportLine, acceptImport } from '../lib/api.js';

const STATUS_TONE = { clear: 'ok', 'check-quantity': 'info', 'intensity-missing': 'info', unreadable: 'warn', allergen: 'bad' };

export default function PdfImport({ id, onDone, onCancel }) {
  const { data, error, reload } = useLoad(() => fetchImport(id), [id]);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const labels = data.statusLabels || {};
  const rows = data.rows || [];
  const accept = async () => {
    setBusy(true); setErr('');
    try { const keep = rows.map((r, i) => i).filter((i) => rows[i].status !== 'unreadable'); await acceptImport(id, keep); onDone?.(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const saveLine = async (i, patch) => { try { await editImportLine(id, i, patch); setEdit(null); reload(); } catch (e) { setErr(e.message); } };

  return (
    <div className="page">
      <div className="row between wrap" style={{ gap: 12 }}>
        <div>
          <h2 className="page-h">Check what Alber read from your PDF</h2>
          <div className="small muted" style={{ marginTop: 4 }}>{data.filename} · {data.pages} page{data.pages === 1 ? '' : 's'} · {data.counts.total} lines found</div>
        </div>
        <div className="row gap8">
          <button className="btn-small" onClick={onCancel}>Upload a different file</button>
          <button className="btn-small btn-primary" disabled={busy} onClick={accept}>{busy ? 'Adding…' : 'Add checked lines to my plan'}</button>
        </div>
      </div>
      {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}

      <div className="care-grid" style={{ gridTemplateColumns: '280px 1fr' }}>
        <div className="col">
          <div className="panel pad">
            <div className="lbl">Your file · page 1</div>
            <div className="pdf-preview">{rows.slice(0, 9).map((r, i) => <div key={i} className={`pdf-line ${r.status}`} style={{ width: `${55 + ((r.item.length * 3) % 40)}%` }} />)}</div>
            <div className="small muted" style={{ marginTop: 8 }}>Highlighted lines need a look. Green lines were read clearly.</div>
          </div>
        </div>
        <div className="col">
          <div className="panel pad" style={{ overflowX: 'auto' }}>
            <table className="t">
              <thead><tr><th>Day</th><th>Slot</th><th>What Alber read</th><th>Amount</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className={r.status === 'allergen' ? 'row-bad' : ''}>
                    <td><b style={{ color: 'var(--head)' }}>{r.day || '—'}</b></td>
                    <td className="small">{r.slot || '—'}</td>
                    <td>{edit?.i === i ? <input value={edit.item} onChange={(e) => setEdit({ ...edit, item: e.target.value })} style={{ width: '100%' }} /> : r.item}</td>
                    <td className="small">{edit?.i === i ? <input value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} style={{ width: 80 }} /> : (r.amount || '—')}</td>
                    <td><span className={`badge ${STATUS_TONE[r.status] || ''}`}>{labels[r.status] || r.status}</span></td>
                    <td>{edit?.i === i ? <button className="link-btn" onClick={() => saveLine(i, { item: edit.item, amount: edit.amount, status: 'clear' })}>Save</button> : <button className="link-btn" onClick={() => setEdit({ i, item: r.item, amount: r.amount })}>Edit</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="stat-row" style={{ marginBottom: 0 }}>
            <div className="panel pad stat-card"><div className="stat-big">{data.counts.clear}</div><div className="small muted">lines read clearly</div></div>
            <div className="panel pad stat-card"><div className="stat-big">{data.counts.toCheck}</div><div className="small muted">to check</div></div>
            <div className="panel pad stat-card"><div className="stat-big">{data.counts.unreadable}</div><div className="small muted">could not be read</div></div>
          </div>
          {data.lowKcal && <div className="note-box"><b>Safety check.</b> The PDF sets {data.lowKcal} kcal a day. Kairos does not load plans below {data.minKcal} kcal without a practitioner. Ask your dietitian, or choose a different target.</div>}
          <div className="note-box">Alber reads what is written. It does not change quantities or add advice of its own. You stay in control: nothing goes into your plan until you confirm.</div>
        </div>
      </div>
    </div>
  );
}
