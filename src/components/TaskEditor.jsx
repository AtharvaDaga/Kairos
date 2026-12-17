import { useContext, useEffect, useRef } from 'react';
import { AreasContext } from '../lib/areasContext.js';
import { STATUS, DOMAINS } from '../lib/domains.js';
import { DAY_NAMES, STEP_MIN, fmtClock, timeOptions } from '../lib/time.js';
import { FlagIcon } from './Icons.jsx';
import { CATEGORIES, categoryOf } from '../lib/categories.js';

export default function TaskEditor({ task, autoFocus, onChange, onDelete, onClose }) {
  const titleRef = useRef(null);
  const areas = useContext(AreasContext);
  const taskId = task ? task.id : null;

  // After clicking an empty slot the browser moves focus to the page as the
  // click finishes, which would swallow the first keystrokes. Focusing on the
  // next tick (after the click is done) lets you just start typing.
  useEffect(() => {
    if (!autoFocus || !taskId) return undefined;
    const timer = setTimeout(() => titleRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [autoFocus, taskId]);

  if (!task) return null;

  const options = timeOptions();
  const endMin = task.start + task.duration;

  return (
    <div className="task-editor">
      <div className="task-editor-row title-row">
        <input
          key={task.id}
          ref={titleRef}
          type="text"
          value={task.title}
          placeholder="What are you doing?"
          onChange={(e) => onChange({ title: e.target.value })}
        />
        <button className="icon-btn" onClick={onClose} aria-label="Close editor">&times;</button>
      </div>

      <div className="task-editor-row">
        <label>
          <span>Day</span>
          <select value={task.day} onChange={(e) => onChange({ day: Number(e.target.value) })}>
            {DAY_NAMES.map((d, i) => (
              <option key={d} value={i}>{d}</option>
            ))}
          </select>
        </label>

        <label>
          <span>Start</span>
          <select
            value={task.start}
            onChange={(e) => {
              const start = Number(e.target.value);
              const duration = Math.max(STEP_MIN, endMin - start);
              onChange({ start, duration });
            }}
          >
            {options.filter((o) => o.value < endMin).map((o) => (
              <option key={o.value} value={o.value}>{fmtClock(o.value)}</option>
            ))}
          </select>
        </label>

        <label>
          <span>End</span>
          <select
            value={endMin}
            onChange={(e) => {
              const end = Number(e.target.value);
              const duration = Math.max(STEP_MIN, end - task.start);
              onChange({ duration });
            }}
          >
            {options.filter((o) => o.value > task.start).map((o) => (
              <option key={o.value} value={o.value}>{fmtClock(o.value)}</option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className={`priority-toggle${task.priority ? ' on' : ''}`}
          aria-pressed={Boolean(task.priority)}
          onClick={() => onChange({ priority: !task.priority })}
        >
          <FlagIcon size={14} />
          {task.priority ? 'Priority' : 'Mark as priority'}
        </button>

        <div className="spacer" />

        <button className="danger" onClick={onDelete}>Delete</button>
      </div>

      <div className="task-editor-row">
        <div className="cat-picker" role="radiogroup" aria-label="Category">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={categoryOf(task) === c.id}
              className={`cat-chip cat-${c.id}${categoryOf(task) === c.id ? ' on' : ''}`}
              onClick={() => onChange({ category: c.id })}
            >
              <span className="cat-dot" />
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="task-editor-row">
        <label>
          <span>Counts toward</span>
          <select value={task.area || ''} onChange={(e) => onChange({ area: e.target.value || null })}>
            <option value="">Nothing (just a block)</option>
            {DOMAINS.map((d) => (
              <optgroup key={d.id} label={d.label}>
                {Object.entries(areas).filter(([, a]) => a.domain === d.id).map(([id, a]) => <option key={id} value={id}>{a.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        {task.area && (
          <div className="status-pick" role="radiogroup" aria-label="How it went">
            {STATUS.map((st) => (
              <button key={st.id} type="button" role="radio" aria-checked={(task.status || 'planned') === st.id} className={`st-chip st-${st.id}${(task.status || 'planned') === st.id ? ' on' : ''}`} onClick={() => onChange({ status: st.id })}>{st.label}</button>
            ))}
          </div>
        )}
      </div>

      <div className="task-editor-row">
        <label className="notes-label">
          <span>Notes</span>
          <textarea
            rows={2}
            value={task.notes || ''}
            placeholder={'Any details, links, or reminders for this task…'}
            onChange={(e) => onChange({ notes: e.target.value })}
          />
        </label>
      </div>
    </div>
  );
}
