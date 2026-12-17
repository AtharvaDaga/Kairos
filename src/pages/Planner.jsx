import { useCallback, useEffect, useRef, useState } from 'react';
import Toolbar from '../components/Toolbar.jsx';
import WeekGrid from '../components/WeekGrid.jsx';
import TaskEditor from '../components/TaskEditor.jsx';
import PriorityList from '../components/PriorityList.jsx';
import PrintAgenda from '../components/PrintAgenda.jsx';
import AlberPanel from '../components/AlberPanel.jsx';
import AlberContext from '../components/AlberContext.jsx';
import CheckIn from '../components/CheckIn.jsx';
import GettingStarted from '../components/GettingStarted.jsx';
import { Seg } from '../components/ui.jsx';
import { addDays, isoDate, mondayOf, weekId, weekOfYearLabel, weekRangeLabel } from '../lib/time.js';
import { exportXlsx } from '../lib/exporters.js';
import { sampleTasks } from '../lib/sampleData.js';
import { fetchWeek, saveWeek, saveWeekOnExit } from '../lib/api.js';

let taskSeq = 0;
const newId = () => { taskSeq += 1; return `task-${Date.now()}-${taskSeq}`; };

export default function Planner({ user, prefs, setPrefs, onDbStatus, prioritiesPending, goPriorities, tab, setTab, obKey, onObGo }) {
  const weekStart = prefs.weekStart;
  const config = { startHour: prefs.startHour, endHour: prefs.endHour };
  const [tasks, setTasks] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [justCreatedId, setJustCreatedId] = useState(null);
  const saveTimer = useRef(null);
  const loadToken = useRef(0);
  const pending = useRef(null);
  const currentWeekId = weekId(weekStart);

  useEffect(() => {
    let cancelled = false;
    const token = ++loadToken.current;
    setSelectedId(null);
    onDbStatus('checking');
    fetchWeek(currentWeekId)
      .then((rows) => {
        if (cancelled || loadToken.current !== token) return;
        onDbStatus('connected');
        setTasks(rows.length ? rows : sampleTasks());
      })
      .catch(() => {
        if (cancelled || loadToken.current !== token) return;
        onDbStatus('offline');
        setTasks((prev) => (prev.length ? prev : sampleTasks()));
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentWeekId]);

  // Save what is pending when the window closes or this page is left.
  const flush = useCallback(() => {
    if (!pending.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveWeekOnExit(pending.current.weekId, pending.current.tasks);
    pending.current = null;
  }, []);
  useEffect(() => {
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('beforeunload', flush); window.removeEventListener('pagehide', flush); flush(); };
  }, [flush]);

  function persist(nextTasks) {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const real = nextTasks.filter((t) => !t.isExample);
    pending.current = { weekId: currentWeekId, tasks: real };
    saveTimer.current = setTimeout(() => {
      pending.current = null;
      saveWeek(currentWeekId, real).then(() => onDbStatus('connected')).catch(() => onDbStatus('offline'));
    }, 500);
  }
  function updateTasks(updater) {
    setTasks((current) => {
      const next = typeof updater === 'function' ? updater(current) : updater;
      persist(next);
      return next;
    });
  }

  function handleCreate(day, start) {
    const id = newId();
    updateTasks((cur) => [...cur.filter((t) => !t.isExample), { id, day, start, duration: 30, title: '', notes: '', priority: false, category: 'work', area: null, status: 'planned', source: 'user' }]);
    setSelectedId(id);
    setJustCreatedId(id);
  }
  const handleUpdate = (id, patch) => updateTasks((cur) => cur.map((t) => (t.id === id ? { ...t, ...patch, isExample: false } : t)));
  const handleDelete = (id) => { updateTasks((cur) => cur.filter((t) => t.id !== id)); setSelectedId(null); };
  const handleSelect = (id) => { setSelectedId(id); setJustCreatedId(null); };

  const goToWeek = (monday) => setPrefs({ weekStart: monday });
  const selectedTask = tasks.find((t) => t.id === selectedId) || null;
  const hasExamples = tasks.some((t) => t.isExample);

  return (
    <>
      <div className="planner-view">
        <main className="main-col">
          <GettingStarted refreshKey={obKey} onGo={onObGo} />
          <Toolbar
            weekOfYear={weekOfYearLabel(weekStart)}
            weekRange={weekRangeLabel(weekStart)}
            onPrev={() => goToWeek(addDays(weekStart, -7))}
            onNext={() => goToWeek(addDays(weekStart, 7))}
            onToday={() => goToWeek(mondayOf(new Date()))}
            startHour={config.startHour}
            endHour={config.endHour}
            onStartHourChange={(h) => setPrefs({ startHour: Math.min(h, config.endHour - 1) })}
            onEndHourChange={(h) => setPrefs({ endHour: Math.max(h, config.startHour + 1) })}
            onExportXlsx={() => exportXlsx(tasks, weekStart, config)}
            onExportPdf={() => window.print()}
            hasExamples={hasExamples}
            onClearExamples={() => updateTasks((cur) => cur.filter((t) => !t.isExample))}
            onPriorities={goPriorities}
            prioritiesPending={prioritiesPending}
          />
          <WeekGrid weekStart={weekStart} tasks={tasks} config={config} selectedId={selectedId} onSelect={handleSelect} onCreate={handleCreate} onUpdate={handleUpdate} />
          <TaskEditor
            task={selectedTask}
            autoFocus={selectedTask?.id === justCreatedId}
            onChange={(patch) => selectedTask && handleUpdate(selectedTask.id, patch)}
            onDelete={() => selectedTask && handleDelete(selectedTask.id)}
            onClose={() => setSelectedId(null)}
          />
        </main>

        <aside className="side-col">
          <Seg value={tab} onChange={setTab} options={[{ id: 'alber', label: 'Alber' }, { id: 'today', label: 'Today' }]} />
          <div className="side-pane alber-pane" hidden={tab !== 'alber'}>
            <AlberPanel tasks={tasks} weekStart={weekStart} config={config} userName={user.name.split(' ')[0]} weekLabel={`${weekOfYearLabel(weekStart)} (${weekRangeLabel(weekStart)})`} />
            <div className="alber-ctx">
              <AlberContext onOpenProfile={() => onObGo?.('profile')} />
            </div>
          </div>
          <div className="side-pane scroll" hidden={tab !== 'today'}>
            <CheckIn tasks={tasks} weekStart={weekStart} config={config} makeId={newId} onApply={(next) => updateTasks(next)} onStatus={(id, status) => handleUpdate(id, { status })} onSelect={handleSelect} />
          </div>
          <PriorityList tasks={tasks} weekStart={weekStart} selectedId={selectedId} onSelect={handleSelect} />
        </aside>
      </div>
      <PrintAgenda tasks={tasks} weekStart={weekStart} config={config} />
    </>
  );
}
