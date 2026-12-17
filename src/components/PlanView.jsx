import { useLoad, ErrorNote, Spinner } from './ui.jsx';
import { fetchActivePlan } from '../lib/api.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SLOT_ORDER = ['Breakfast', 'Snack', 'Lunch', 'Dinner', 'Workout'];

export default function PlanView() {
  const { data, error, reload } = useLoad(fetchActivePlan, []);
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const plan = data.plan;
  if (!plan) return null;

  const items = plan.items || [];
  const slots = [...new Set(items.map((i) => i.slot || 'Other'))].sort((a, b) => {
    const ia = SLOT_ORDER.indexOf(a), ib = SLOT_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const cell = (slot, day) => items.filter((i) => (i.slot || 'Other') === slot && (!i.day || i.day === day)).map((i) => i.text).filter(Boolean);
  const who = plan.source === 'practitioner' ? `From ${plan.proName || 'your practitioner'}` : plan.source === 'imported' ? 'Your own plan' : 'Made by Alber';

  return (
    <div className="panel pad" style={{ marginBottom: 16 }}>
      <div className="row between wrap">
        <div><div className="card-title">{plan.title}</div><div className="small muted" style={{ marginTop: 3 }}>{who} · updated {new Date(plan.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</div></div>
        <span className="badge ok">Active</span>
      </div>
      {!items.length ? (
        <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>This plan has no day-by-day lines yet.</p>
      ) : (
        <div style={{ overflowX: 'auto', marginTop: 10 }}>
          <table className="t" style={{ tableLayout: 'fixed', width: '100%' }}>
            <thead><tr><th style={{ width: 96 }} />{DAYS.map((d) => <th key={d} style={{ textAlign: 'center' }}>{d}</th>)}</tr></thead>
            <tbody>
              {slots.map((slot) => (
                <tr key={slot}>
                  <th style={{ whiteSpace: 'nowrap' }}>{slot}</th>
                  {DAYS.map((d) => <td key={d} className="small" style={{ minWidth: 90, verticalAlign: 'top', textAlign: 'center' }}>{cell(slot, d).map((t, i) => <div key={i}>{t}</div>)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}