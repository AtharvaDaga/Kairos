// Bottom-right nudge shown while this week's priorities are not set. Closing it
// ("Remind me later") hides it until the app is opened again; setting or skipping ends it.
export default function PriorityPopup({ status, onSet, onLater }) {
  if (!status) return null;
  const week = status.title.split(' of ')[0];
  return (
    <div className="toast" role="alert" aria-live="polite">
      <div className="row between" style={{ alignItems: 'flex-start', gap: 8 }}>
        <div className="row gap12" style={{ alignItems: 'flex-start' }}>
          <div className="orb" style={{ width: 34, height: 34, flex: 'none' }}><i style={{ width: 12, height: 12 }} /></div>
          <div>
            <div className="toast-title">You haven't set your priorities for {week}</div>
            <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5, marginTop: 6 }}>Until you do, Alber can't plan your meals, workouts or time for what matters. It takes about a minute.</div>
          </div>
        </div>
        <button className="icon-btn sm" onClick={onLater} aria-label="Remind me later">✕</button>
      </div>
      <div className="row gap8" style={{ marginTop: 14 }}>
        <button className="btn" style={{ height: 38, fontSize: 13, flex: 1.3 }} onClick={onSet}>Set priorities</button>
        <button className="btn ghost" style={{ height: 38, fontSize: 13, flex: 1 }} onClick={onLater}>Remind me later</button>
      </div>
      <div className="small muted" style={{ marginTop: 9, textAlign: 'center' }}>Shows again next time you open the app</div>
    </div>
  );
}
