import { FlagIcon } from './Icons.jsx';
import { dayLabel, layoutLanes, sortedAgenda, visibleTasks } from '../lib/exporters.js';
import { DAY_NAMES, addDays, fmtClock, weekOfYearLabel, weekRangeLabel } from '../lib/time.js';

// Printed-page budget (landscape, with the 8mm margins from index.css; this is
// a little under the usable height of both A4 and Letter). The calendar takes
// whatever is left after the title, the header row and the priority list, so
// everything lands on one page whenever it reasonably can.
const PAGE_CONTENT_MM = 255;
const FIXED_MM = 33; // title + day header row + padding + "Priority" heading
const ITEM_MM = 5.6; // one priority line
const NOTE_MM = 3.6; // extra line when a priority task has notes
const MIN_BODY_MM = 140;
const MAX_BODY_MM = 200;

// Only visible when printing / saving as PDF (see the @media print rules in
// index.css). It draws the same week-at-a-glance calendar as the page, using
// the hour range currently selected in the toolbar, with the priority list
// underneath.
export default function PrintAgenda({ tasks, weekStart, config }) {
  const startMin = config.startHour * 60;
  const endMin = config.endHour * 60;
  const totalMin = endMin - startMin;

  const { items } = layoutLanes(visibleTasks(tasks, startMin, endMin));
  const priorityTasks = sortedAgenda(tasks.filter((t) => t.priority));

  const priorityMm = priorityTasks.length === 0
    ? ITEM_MM
    : priorityTasks.reduce((n, t) => n + ITEM_MM + (t.notes ? NOTE_MM : 0), 0);
  const bodyMm = Math.max(MIN_BODY_MM, Math.min(MAX_BODY_MM, PAGE_CONTENT_MM - FIXED_MM - priorityMm));
  const mmPerMin = bodyMm / totalMin;

  const hourMarks = [];
  for (let h = config.startHour; h <= config.endHour; h++) hourMarks.push(h);
  const pct = (minutes) => `${((minutes - startMin) / totalMin) * 100}%`;

  return (
    <div className="print-agenda">
      <div className="pc-title">
        <h1>Week Planner</h1>
        <div className="pc-sub">
          {weekOfYearLabel(weekStart)} &middot; {weekRangeLabel(weekStart)}
        </div>
      </div>

      <div className="pc-head">
        <div className="pc-corner" />
        {DAY_NAMES.map((name, i) => (
          <div key={name} className="pc-headcell">
            {name} <b>{addDays(weekStart, i).getDate()}</b>
          </div>
        ))}
      </div>

      <div className="pc-bodywrap">
        <div className="pc-body" style={{ height: `${bodyMm}mm` }}>
          <div className="pc-times">
            {hourMarks.map((h) => (
              <div key={h} className="pc-time" style={{ top: pct(h * 60) }}>
                {fmtClock(h * 60)}
              </div>
            ))}
          </div>

          {DAY_NAMES.map((name, day) => (
            <div key={name} className={`pc-col${day >= 5 ? ' weekend' : ''}`}>
              {items.filter((t) => t.day === day).map((t) => {
                const heightMm = (t.e - t.s) * mmPerMin;
                return (
                  <div
                    key={t.id}
                    className={`pc-task cat-${t.category || 'work'}${t.priority ? ' priority' : ''}${heightMm < 5 ? ' short' : ''}`}
                    style={{
                      top: pct(t.s),
                      height: `${((t.e - t.s) / totalMin) * 100}%`,
                      left: `${(t.lane / t.laneCount) * 100}%`,
                      width: `${100 / t.laneCount}%`,
                    }}
                  >
                    <div className="pc-task-title">
                      {t.priority && <FlagIcon size={8} className="flag" />}
                      {t.title || 'Untitled'}
                    </div>
                    {heightMm >= 7 && (
                      <div className="pc-task-time">
                        {fmtClock(t.start)}{'–'}{fmtClock(t.start + t.duration)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="pc-priority">
        <h2>
          <FlagIcon size={11} className="flag" />
          Priority
        </h2>
        {priorityTasks.length === 0 ? (
          <p>No priority tasks this week.</p>
        ) : (
          <ul>
            {priorityTasks.map((t) => (
              <li key={t.id}>
                <b>{t.title || 'Untitled'}</b>
                <span className="pc-when">
                  {dayLabel(weekStart, t.day)}, {fmtClock(t.start)}{'–'}{fmtClock(t.start + t.duration)}
                </span>
                {t.notes && <span className="pc-notes">{t.notes}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
