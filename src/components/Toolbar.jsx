function fmtHourOption(h) {
  if (h >= 24) return '11:59 PM';
  const ampm = h < 12 ? 'AM' : 'PM';
  let hh = h % 12;
  if (hh === 0) hh = 12;
  return `${hh} ${ampm}`;
}

// "From" can be any hour from 12 AM to 11 PM; "To" any hour from 1 AM up to
// the very end of the day (24 = 11:59 PM).
const START_OPTIONS = Array.from({ length: 24 }, (_, h) => h);
const END_OPTIONS = Array.from({ length: 24 }, (_, i) => i + 1);

export default function Toolbar({
  weekOfYear,
  weekRange,
  onPrev,
  onNext,
  onToday,
  startHour,
  endHour,
  onStartHourChange,
  onEndHourChange,
  onExportXlsx,
  onExportPdf,
  hasExamples,
  onClearExamples,
  onPriorities,
  prioritiesPending,
}) {
  return (
    <div className="toolbar">
      <div className="weeknav">
        <button className="icon-btn" onClick={onPrev} aria-label="Previous week">&#8592;</button>
        <div className="range">
          <div className="range-week">{weekOfYear}</div>
          <div className="range-dates">{weekRange}</div>
        </div>
        <button className="icon-btn" onClick={onNext} aria-label="Next week">&#8594;</button>
        <button onClick={onToday}>Today</button>
      </div>

      <div className="toolbar-controls">
        <label className="field">
          <span>From</span>
          <select value={startHour} onChange={(e) => onStartHourChange(Number(e.target.value))}>
            {START_OPTIONS.map((h) => (
              <option key={h} value={h}>{fmtHourOption(h)}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>To</span>
          <select value={endHour} onChange={(e) => onEndHourChange(Number(e.target.value))}>
            {END_OPTIONS.map((h) => (
              <option key={h} value={h}>{fmtHourOption(h)}</option>
            ))}
          </select>
        </label>

        <div className="spacer" />

        {hasExamples && <button onClick={onClearExamples}>Clear examples</button>}
        <button onClick={onPriorities} className={prioritiesPending ? 'pri-btn pending' : 'pri-btn'}>★ Priorities{prioritiesPending && <span className="dd-red" aria-label="not set" />}</button>
        <button onClick={onExportPdf}>Export PDF</button>
        <button className="btn-primary" onClick={onExportXlsx}>Export Excel</button>
      </div>
    </div>
  );
}
