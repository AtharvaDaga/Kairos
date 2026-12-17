import { useContext } from 'react';
import { fmtClock } from '../lib/time.js';
import { AreasContext } from '../lib/areasContext.js';
import { FlagIcon } from './Icons.jsx';
import { categoryOf } from '../lib/categories.js';

export default function TaskBlock({ task, pxPerMin, dayStartMin, selected, onSelect, onMoveStart, onResizeStart }) {
  const areas = useContext(AreasContext);
  const area = task.area ? areas[task.area] : null;
  const status = task.status && task.status !== 'planned' ? task.status : '';
  const top = (task.start - dayStartMin) * pxPerMin;
  const height = Math.max(task.duration * pxPerMin, 15);
  const compact = height < 30;

  return (
    <div
      data-task-block
      className={[
        'task-block',
        `cat-${categoryOf(task)}`,
        selected ? 'selected' : '',
        task.isExample ? 'example' : '',
        task.priority ? 'priority' : '',
        compact ? 'compact' : '',
        status ? `st-${status}` : '',
        area ? `dom-${area.domain}` : '',
      ].filter(Boolean).join(' ')}
      style={{ top, height }}
      onPointerDown={(e) => { onSelect(); onMoveStart(e); }}
      title={`${task.title || 'Untitled'} — ${fmtClock(task.start)}–${fmtClock(task.start + task.duration)}${area ? ` · ${area.name}` : ''}${status ? ` · ${status}` : ''}${task.priority ? ' (priority)' : ''}`}
    >
      {task.isExample && <span className="example-tag">example</span>}
      <div className="task-title">
        {status === 'done' && <span className="st-mark" aria-label="Done">✓</span>}
        {status === 'partly' && <span className="st-mark" aria-label="Partly done">½</span>}
        {status === 'skipped' && <span className="st-mark" aria-label="Skipped">✕</span>}
        {task.priority && <FlagIcon size={11} className="flag" />}
        <span className="task-title-text">{task.title || 'Untitled'}</span>
        {task.notes && <span className="notes-dot" aria-hidden="true" title="Has notes" />}
      </div>
      {!compact && (
        <div className="task-time">
          {fmtClock(task.start)}{'–'}{fmtClock(task.start + task.duration)}
          {area && <span className="area-tag">{area.name}</span>}
        </div>
      )}
      <div
        className="resize-handle"
        onPointerDown={(e) => { e.stopPropagation(); onResizeStart(e); }}
        aria-hidden="true"
      />
    </div>
  );
}
