import { FlagIcon } from './Icons.jsx';
import { dayLabel, sortedAgenda } from '../lib/exporters.js';
import { fmtClock } from '../lib/time.js';

// The "Priority" section under the calendar: every task flagged as priority
// this week, in the order they happen. Click one to open it in the editor.
export default function PriorityList({ tasks, weekStart, selectedId, onSelect }) {
  const items = sortedAgenda(tasks.filter((t) => t.priority));

  return (
    <section className="priority-section" aria-labelledby="priority-heading">
      <h2 id="priority-heading">
        <FlagIcon size={16} className="flag" />
        Priority
        {items.length > 0 && <span className="priority-count">{items.length}</span>}
      </h2>

      {items.length === 0 ? (
        <p className="priority-empty">No priority tasks this week.</p>
      ) : (
        <ul className="priority-list">
          {items.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className={`priority-item${t.id === selectedId ? ' selected' : ''}`}
                onClick={() => onSelect(t.id)}
              >
                <FlagIcon size={13} className="flag" />
                <span className="priority-main">
                  <span className="priority-title">{t.title || 'Untitled'}</span>
                  {t.notes && <span className="priority-notes">{t.notes}</span>}
                </span>
                <span className="priority-when">
                  {dayLabel(weekStart, t.day)}
                  <br />
                  {fmtClock(t.start)}{'–'}{fmtClock(t.start + t.duration)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
