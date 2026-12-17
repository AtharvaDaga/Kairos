import { useRef, useCallback, useEffect, useState } from 'react';
import TaskBlock from './TaskBlock.jsx';
import { DAY_NAMES, STEP_MIN, addDays, clamp, sameDay, snap } from '../lib/time.js';

// Pixels per minute for the grid — controls how tall each 15-minute row is.
const PX_PER_MIN = 1.2;

// Breathing room above the first hour line and below the last one, so the
// first and last time labels (which sit centred on their lines) aren't cut
// in half by the sticky header or the bottom edge.
const GRID_PAD = 14;

function fmtHourLabel(h) {
  if (h >= 24) return '11:59 PM';
  const ampm = h < 12 ? 'AM' : 'PM';
  let hh = h % 12;
  if (hh === 0) hh = 12;
  return `${hh} ${ampm}`;
}

export default function WeekGrid({ weekStart, tasks, config, selectedId, onSelect, onCreate, onUpdate }) {
  const colRefs = useRef([]);
  const dragRef = useRef(null);

  const dayStartMin = config.startHour * 60;
  const dayEndMin = config.endHour * 60;
  const totalMin = dayEndMin - dayStartMin;
  const height = totalMin * PX_PER_MIN;

  const hourMarks = [];
  for (let h = config.startHour; h <= config.endHour; h++) hourMarks.push(h);

  const today = new Date();

  // Re-render every minute so the "now" marker moves.
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const nowMin = today.getHours() * 60 + today.getMinutes();

  // Start the view near the current time (this week) or the morning (other weeks)
  // instead of always at the very top.
  const scrollRef = useRef(null);
  const weekKey = weekStart.getTime();
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const hasToday = DAY_NAMES.some((_, i) => sameDay(addDays(weekStart, i), new Date()));
    let anchor = hasToday ? nowMin - 90 : 8 * 60;
    anchor = clamp(anchor, dayStartMin, dayEndMin);
    el.scrollTop = Math.max(0, (anchor - dayStartMin) * PX_PER_MIN - 20);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekKey]);

  const minuteFromClientY = useCallback((clientY, colEl) => {
    const rect = colEl.getBoundingClientRect();
    return dayStartMin + (clientY - rect.top) / PX_PER_MIN;
  }, [dayStartMin]);

  function handleColumnPointerDown(e, dayIndex) {
    if (e.target.closest('[data-task-block]')) return;
    const colEl = colRefs.current[dayIndex];
    if (!colEl) return;
    const rawMin = minuteFromClientY(e.clientY, colEl);
    const start = clamp(snap(rawMin), dayStartMin, dayEndMin - STEP_MIN);
    onCreate(dayIndex, start);
  }

  function handlePointerMove(e) {
    const drag = dragRef.current;
    if (!drag) return;
    const deltaMin = (e.clientY - drag.startClientY) / PX_PER_MIN;

    if (drag.mode === 'move') {
      let newDay = drag.origDay;
      for (let i = 0; i < colRefs.current.length; i++) {
        const el = colRefs.current[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (e.clientX >= rect.left && e.clientX < rect.right) {
          newDay = i;
          break;
        }
      }
      const newStart = clamp(snap(drag.origStart + deltaMin), dayStartMin, dayEndMin - drag.origDuration);
      onUpdate(drag.id, { day: newDay, start: newStart });
    } else if (drag.mode === 'resize') {
      const maxDuration = dayEndMin - drag.origStart;
      const newDuration = clamp(snap(drag.origDuration + deltaMin), STEP_MIN, maxDuration);
      onUpdate(drag.id, { duration: newDuration });
    }
  }

  function endDrag() {
    dragRef.current = null;
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', endDrag);
  }

  function beginDrag(mode, task, e) {
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = {
      mode,
      id: task.id,
      startClientY: e.clientY,
      origDay: task.day,
      origStart: task.start,
      origDuration: task.duration,
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', endDrag);
  }

  return (
    <div className="grid-wrap">
      <div className="grid-scroll" ref={scrollRef}>
        <div className="grid-inner">
          <div className="grid-header">
            <div className="head-cell corner" />
            {DAY_NAMES.map((name, i) => {
              const d = addDays(weekStart, i);
              const isToday = sameDay(d, today);
              const isWeekend = i >= 5;
              return (
                <div
                  key={name}
                  className={['head-cell', isWeekend ? 'weekend' : '', isToday ? 'is-today' : ''].filter(Boolean).join(' ')}
                >
                  <div className="dayname">{name}</div>
                  <div className="daydate">{d.getDate()}</div>
                </div>
              );
            })}
          </div>

          <div className="grid-body" style={{ height: height + GRID_PAD * 2 }}>
            <div className="time-col">
              {hourMarks.map((h) => (
                <div
                  key={h}
                  className="hour-label"
                  style={{ top: GRID_PAD + (h * 60 - dayStartMin) * PX_PER_MIN }}
                >
                  {fmtHourLabel(h)}
                </div>
              ))}
            </div>

            {DAY_NAMES.map((_, dayIndex) => {
              const isWeekend = dayIndex >= 5;
              const d = addDays(weekStart, dayIndex);
              const isToday = sameDay(d, today);
              const dayTasks = tasks.filter((t) => t.day === dayIndex);
              return (
                <div
                  key={dayIndex}
                  className={['day-col', isWeekend ? 'weekend' : '', isToday ? 'is-today-col' : ''].filter(Boolean).join(' ')}
                >
                  <div
                    ref={(el) => { colRefs.current[dayIndex] = el; }}
                    className="day-lane"
                    style={{
                      top: GRID_PAD,
                      height,
                    }}
                    onPointerDown={(e) => handleColumnPointerDown(e, dayIndex)}
                  >
                    {isToday && nowMin >= dayStartMin && nowMin <= dayEndMin && (
                      <div className="now-line" style={{ top: (nowMin - dayStartMin) * PX_PER_MIN }} aria-hidden="true" />
                    )}
                    {dayTasks.map((task) => (
                      <TaskBlock
                        key={task.id}
                        task={task}
                        pxPerMin={PX_PER_MIN}
                        dayStartMin={dayStartMin}
                        selected={task.id === selectedId}
                        onSelect={() => onSelect(task.id)}
                        onMoveStart={(e) => beginDrag('move', task, e)}
                        onResizeStart={(e) => beginDrag('resize', task, e)}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
