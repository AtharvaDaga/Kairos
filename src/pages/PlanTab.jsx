import { useState } from 'react';
import Plan from './Plan.jsx';
import PlanSources from '../components/PlanSources.jsx';
import PlanSuccess from '../components/PlanSuccess.jsx';
import PdfImport from '../components/PdfImport.jsx';

// The Plan area has three views: this week's plan, where the plan comes from, and plan success.
export default function PlanTab({ weekId, go, onAccepted }) {
  const [view, setView] = useState('week');
  const [importId, setImportId] = useState(null);

  if (importId) return <PdfImport id={importId} onDone={() => { setImportId(null); setView('sources'); }} onCancel={() => setImportId(null)} />;

  return (
    <div className="page">
      <div className="row between wrap" style={{ gap: 12, marginBottom: 6 }}>
        <div><h2 className="page-h">Plan</h2><div className="small muted" style={{ marginTop: 4 }}>{view === 'week' ? 'The week Kairos built for you.' : view === 'sources' ? 'Where your diet and exercise plan comes from. You can only have one active at a time.' : 'How your plan is working, from what you did and what you got.'}</div></div>
        <div className="seg">
          <button className={view === 'week' ? 'on' : ''} onClick={() => setView('week')}>This week</button>
          <button className={view === 'sources' ? 'on' : ''} onClick={() => setView('sources')}>Where my plan comes from</button>
          <button className={view === 'success' ? 'on' : ''} onClick={() => setView('success')}>Success</button>
        </div>
      </div>
      {view === 'week' && <Plan weekId={weekId} go={go} onAccepted={onAccepted} embedded />}
      {view === 'sources' && <PlanSources onImport={(id) => setImportId(id)} onSuccess={() => setView('success')} />}
      {view === 'success' && <PlanSuccess onSources={() => setView('sources')} />}
    </div>
  );
}
