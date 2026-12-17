import { saveOnboarding } from '../lib/api.js';
import { Modal } from './ui.jsx';

const WHERE = [
  ['Planner', 'Your week as a calendar. Add and drag blocks. Beside it: Alber (your day coach) and Today (tick blocks, free time, daily habits).'],
  ['Growth', 'How each part of life is going: Professional, Personal, Spiritual, Social. Compares your effort with your results and suggests what to change.'],
  ['Plan', 'The week Kairos built for you: workouts, meals and a shopping list. Review it and change what you do not want.'],
  ['Trackers', 'Your own lists with columns you choose, such as books to read, a job search or a budget.'],
  ['Targets', 'What a good week looks like for you, and the results you track.'],
  ['★ Priorities', 'Your priority boxes. They carry from week to week until you delete them, and you can change them any time, even mid-week.'],
];

export default function HelpModal({ onClose, onGuide, onChecklist }) {
  return (
    <Modal title="How Kairos fits together" onClose={onClose} wide>
      <p className="muted" style={{ fontSize: 13, lineHeight: 1.55, marginBottom: 6 }}>Each week: <b>set priorities</b>, let Kairos <b>build your week</b>, <b>tick things off</b> as you go, and check <b>Growth</b> to see what is working.</p>
      <div className="help-list">
        {WHERE.map(([n, d]) => <div key={n}><b>{n}</b><span>{d}</span></div>)}
      </div>
      <div className="row wrap" style={{ gap: 8, marginTop: 16 }}>
        <button className="btn-small" onClick={() => { onClose(); onGuide(); }}>Show the welcome guide again</button>
        <button className="btn-small" onClick={() => { saveOnboarding({ dismissed: false }).catch(() => {}); onChecklist(); onClose(); }}>Show the Getting started list</button>
      </div>
    </Modal>
  );
}
