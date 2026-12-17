import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Login from './pages/Login.jsx';
import Planner from './pages/Planner.jsx';
import Growth from './pages/Growth.jsx';
import Targets from './pages/Targets.jsx';
import PlanTab from './pages/PlanTab.jsx';
import Trackers from './pages/Trackers.jsx';
import Admin from './pages/Admin.jsx';
import Priorities from './pages/Priorities.jsx';
import Care from './pages/Care.jsx';
import Messages from './pages/Messages.jsx';
import Avatar from './components/Avatar.jsx';
import Practitioner, { practitionerTabs } from './pages/Practitioner.jsx';
import AccountSecurity from './components/AccountSecurity.jsx';
import Account, { ForcePassword } from './components/Account.jsx';
import PriorityPopup from './components/PriorityPopup.jsx';
import Welcome from './components/Welcome.jsx';
import HelpModal from './components/HelpModal.jsx';
import { ProfileModal } from './components/ProfileForm.jsx';
import ThemeToggle from './components/ThemeToggle.jsx';
import { AreasContext } from './lib/areasContext.js';
import { addDays, isoDate, mondayOf, weekOfYearLabel } from './lib/time.js';
import { fetchAreas, fetchInboxUnread, fetchOnboarding, fetchPriorityStatus, fetchSettings, getToken, logout, me, saveSettings, setToken } from './lib/api.js';

const THEME_KEY = 'kairos-theme';
const PREFS_KEY = 'kairos-prefs';
const TABS = [['planner', 'Planner'], ['growth', 'Growth'], ['plan', 'Plan'], ['trackers', 'Trackers'], ['targets', 'Targets']];
const TAB_HINT = {
  planner: 'Your week as a calendar, with Alber and your daily check-in',
  growth: 'How each part of life is going, and what to change',
  plan: 'The week Kairos built for you: workouts, meals and shopping',
  trackers: 'Your own lists, with columns you choose',
  care: 'Your profile, practitioners and privacy',
  targets: 'What a good week looks like, and the results you track',
  messages: 'Requests, chats with your care team, and updates',
  admin: 'People, email and settings (admins only)',
};

const firstNameOf = (n = '') => { const parts = String(n).replace(/\.$/, '').split(' ').filter(Boolean); const t = ['Dr', 'Mr', 'Ms', 'Mrs', 'Prof']; return (parts[0] && t.includes(parts[0].replace('.', '')) ? parts[1] : parts[0]) || n; };
const lsGet = (k) => { try { return window.localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { window.localStorage.setItem(k, v); } catch { /* storage unavailable */ } };

function parseWeek(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  return mondayOf(new Date(y, m - 1, d));
}
const validHours = (s, e) => Number.isInteger(s) && Number.isInteger(e) && s >= 0 && e <= 24 && e > s;

function readPrefs() {
  let p = {};
  try { p = JSON.parse(lsGet(PREFS_KEY)) || {}; } catch { /* ignore */ }
  return {
    startHour: validHours(p.startHour, p.endHour) ? p.startHour : 6,
    endHour: validHours(p.startHour, p.endHour) ? p.endHour : 22,
    weekStart: mondayOf(new Date()),
    page: TABS.some(([id]) => id === p.page) ? p.page : 'planner',
  };
}
function initialTheme() {
  const v = lsGet(THEME_KEY);
  return v === 'dark' || v === 'light' ? v : 'dark';
}

export default function App() {
  const [auth, setAuth] = useState(getToken() ? 'checking' : 'out'); // checking | out | in
  const [user, setUser] = useState(null);
  const [theme, setTheme] = useState(initialTheme);
  const [prefs, setPrefsState] = useState(readPrefs);
  const [page, setPage] = useState(prefs.page);
  const [dbStatus, setDbStatus] = useState('checking');
  const [inboxUnread, setInboxUnread] = useState(0);
  const [areas, setAreas] = useState({});
  const [tab, setTab] = useState('alber');
  const [prio, setPrio] = useState(null);       // status of this week's priorities
  const [prioWeek, setPrioWeek] = useState(null);
  const [popupHidden, setPopupHidden] = useState(false);
  const [popupReady, setPopupReady] = useState(false);
  const [account, setAccount] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [planWeek, setPlanWeek] = useState(null);
  const [welcome, setWelcome] = useState(false);
  const [help, setHelp] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [obKey, setObKey] = useState(0);
  const settingsReady = useRef(false);

  const setPrefs = useCallback((patch) => setPrefsState((p) => ({ ...p, ...patch })), []);
  const chooseTheme = useCallback((t) => { setTheme(t); lsSet(THEME_KEY, t); }, []);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  // Who am I? (a saved sign-in is checked with the server)
  useEffect(() => {
    if (!getToken()) return;
    me().then((r) => { setUser(r.user); setAuth('in'); }).catch(() => { setToken(''); setAuth('out'); });
  }, []);
  useEffect(() => {
    const out = () => { setToken(''); setUser(null); setAuth('out'); settingsReady.current = false; };
    window.addEventListener('kairos:signed-out', out);
    return () => window.removeEventListener('kairos:signed-out', out);
  }, []);

  // Once signed in: restore preferences from the database, load areas and priorities status.
  useEffect(() => {
    if (auth !== 'in') return;
    let off = false;
    fetchSettings().then((st) => {
      if (off) return;
      setDbStatus('connected');
      if (st.theme === 'dark' || st.theme === 'light') { setTheme(st.theme); lsSet(THEME_KEY, st.theme); }
      if (validHours(st.startHour, st.endHour)) setPrefs({ startHour: st.startHour, endHour: st.endHour });
    }).catch(() => { if (!off) setDbStatus('offline'); }).finally(() => { if (!off) settingsReady.current = true; });
    fetchPriorityStatus().then((s) => { if (!off) { setPrio(s); setPrioWeek(s.weekId); } }).catch(() => {});
    if (user && (user.role === 'member' || user.role === 'individual')) fetchOnboarding().then((o) => { if (!off && !o.wizardDone && !o.dismissed) setWelcome(true); }).catch(() => {});
    const t = setTimeout(() => setPopupReady(true), 1800);
    return () => { off = true; clearTimeout(t); };
  }, [auth, setPrefs]);

  useEffect(() => { if (auth === 'in') fetchAreas().then((r) => setAreas(Object.fromEntries(r.areas.filter((a) => a.active).map((a) => [a.id, { name: a.name, domain: a.domain, kind: a.kind }])))).catch(() => {}); }, [auth, page]);

  // Unread count for the Messages tab dot. Refreshes on a timer and when the Messages tab is opened.
  useEffect(() => {
    if (auth !== 'in') return undefined;
    let off = false;
    const check = () => fetchInboxUnread().then((r) => { if (!off) setInboxUnread(r.total || 0); }).catch(() => {});
    check();
    const t = setInterval(() => { if (!document.hidden) check(); }, 15000);
    return () => { off = true; clearInterval(t); };
  }, [auth, page]);

  // Remember preferences
  useEffect(() => {
    lsSet(PREFS_KEY, JSON.stringify({ startHour: prefs.startHour, endHour: prefs.endHour, page: TABS.some(([id]) => id === page) ? page : 'planner' }));
    if (auth !== 'in' || !settingsReady.current) return undefined;
    const timer = setTimeout(() => { saveSettings({ theme, startHour: prefs.startHour, endHour: prefs.endHour }).catch(() => {}); }, 400);
    return () => clearTimeout(timer);
  }, [theme, prefs.startHour, prefs.endHour, page, auth]);

  // A link from the reminder email opens the priorities screen.
  useEffect(() => {
    if (auth !== 'in') return;
    const u = new URL(window.location.href);
    if (u.searchParams.get('go') === 'priorities') { setPage('priorities'); u.searchParams.delete('go'); window.history.replaceState({}, '', u.pathname + u.search + u.hash); }
  }, [auth]);

  const go = useCallback((where, week) => {
    if (where === 'planner:alber') { setTab('alber'); setPage('planner'); return; }
    if (where === 'priorities') setPlanWeek(week || prioWeek);
    if (where === 'plan' && week) setPlanWeek(week);
    setPage(where);
  }, [prioWeek]);

  const obGo = useCallback((where) => {
    if (where === 'profile') { setProfileOpen(true); return; }
    if (where === 'planner') { setTab('today'); setPage('planner'); return; }
    go(where);
  }, [go]);
  const refreshPrio = () => fetchPriorityStatus().then((s) => { setPrio(s); setPrioWeek(s.weekId); }).catch(() => {});
  const signedIn = (u) => { setUser(u); setAuth('in'); setPage('planner'); };
  async function signOut() { await logout(); setToken(''); setUser(null); setAuth('out'); setAccount(false); settingsReady.current = false; setPrio(null); setPopupReady(false); setPopupHidden(false); }

  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const status = useMemo(() => ({
    checking: { label: 'Connecting to Postgres…', cls: 'checking' },
    connected: { label: 'Saved to Postgres', cls: 'connected' },
    offline: { label: "Server offline — changes aren't saved", cls: 'offline' },
  }[dbStatus]), [dbStatus]);

  if (auth === 'checking') return <div className="boot">Kairos is starting…</div>;
  if (auth === 'out') return <Login theme={theme} onTheme={chooseTheme} onSignedIn={signedIn} />;

  const prioPending = !!prio && !prio.isSet && !prio.skipped;
  const roleLabel = { admin: 'Admin', dietitian: 'Dietitian', psychologist: 'Psychologist' }[user.role] || 'Member';
  const individual = user.role === 'member' || user.role === 'individual';
  const practitioner = user.role === 'dietitian' || user.role === 'psychologist';
  const showPopup = individual && prioPending && prio.popup && popupReady && !popupHidden && page !== 'priorities' && !user.mustChange && !welcome;
  const proTabs = practitioner ? practitionerTabs(user.role) : [];
  const tabs = user.role === 'admin' ? [...TABS, ['messages', 'Messages'], ['admin', 'Admin']] : practitioner ? [['messages', 'Messages'], ...proTabs] : individual ? [...TABS, ['messages', 'Messages'], ['care', 'Care']] : TABS;
  const proPage = practitioner && page !== 'messages' && !proTabs.some(([id]) => id === page) ? proTabs[0][0] : page;
  const activeTab = page === 'priorities' ? 'planner' : page === 'messages' ? 'messages' : (practitioner ? proPage : page);
  const monday = mondayOf(new Date());

  return (
    <AreasContext.Provider value={areas}>
      <div className="app">
        <header className="app-header">
          <div className="brand">
            <div className="logo" aria-hidden="true"><span /></div>
            <div>
              <h1>Kairos</h1>
              <p className="subtitle">{hello}, {firstNameOf(user.name)} · {weekOfYearLabel(monday)}</p>
            </div>
          </div>
          <nav className="tabs" aria-label="Main">
            {tabs.map(([id, label]) => (
              <button key={id} title={TAB_HINT[id]} className={`tab${activeTab === id ? ' on' : ''}`} aria-current={activeTab === id ? 'page' : undefined} onClick={() => setPage(id)}>
                {label}{id === 'planner' && prioPending && <span className="dd-red" aria-label="priorities not set" />}{id === 'messages' && inboxUnread > 0 && <span className="tab-count" aria-label={`${inboxUnread} unread`}>{inboxUnread}</span>}
              </button>
            ))}
          </nav>
          <div className="header-right">
            <div className={`db-status ${status.cls}`} title={dbStatus === 'offline' ? 'Run npm run server (and check Postgres is running)' : undefined}><span className="dot" />{status.label}</div>
            <button className="userchip" onClick={() => setAccount(true)} aria-label="Your account">
              <Avatar name={user.name} src={user.avatar} />
              <span className="uc-text"><b>{firstNameOf(user.name)}</b><small>{roleLabel}</small></span>
            </button>
            <button className="icon-btn help-btn" onClick={() => setHelp(true)} aria-label="Help: how Kairos fits together" title="Help: how Kairos fits together">?</button>
            <ThemeToggle theme={theme} onChange={chooseTheme} />
          </div>
        </header>

        <div className={`view${!practitioner && page === 'planner' && !securityOpen ? ' planner' : ' scroll'}`}>
          {securityOpen && <div className="page"><button className="link-btn" onClick={() => setSecurityOpen(false)} style={{ marginBottom: 10 }}>‹ Back</button><AccountSecurity user={user} onUser={setUser} onOpenCare={individual ? () => { setSecurityOpen(false); setPage('care'); } : undefined} /></div>}
          {!securityOpen && page === 'messages' && <Messages user={user} go={go} />}
          {!securityOpen && practitioner && page !== 'messages' && <Practitioner user={user} tab={proPage} onTab={setPage} />}
          {!securityOpen && !practitioner && page === 'planner' && <Planner user={user} prefs={prefs} setPrefs={setPrefs} onDbStatus={setDbStatus} prioritiesPending={prioPending} goPriorities={() => go('priorities')} tab={tab} setTab={setTab} obKey={`${obKey}-${page}`} onObGo={obGo} />}
          {!securityOpen && !practitioner && page === 'growth' && <Growth go={go} prefs={prefs} setPrefs={setPrefs} />}
          {!securityOpen && !practitioner && page === 'plan' && <PlanTab weekId={planWeek || prioWeek || isoDate(monday)} go={go} onAccepted={refreshPrio} />}
          {!securityOpen && !practitioner && page === 'trackers' && <Trackers />}
          {!securityOpen && !practitioner && page === 'targets' && <Targets />}
          {!securityOpen && page === 'admin' && user.role === 'admin' && <Admin me={user} />}
          {!securityOpen && !practitioner && page === 'care' && <Care user={user} onUser={setUser} go={go} />}
          {page === 'priorities' && (planWeek || prioWeek) && (
            <Priorities key={planWeek || prioWeek} weekId={planWeek || prioWeek} onWeek={(w) => setPlanWeek(w)} onClose={() => setPage('planner')}
              onBuilt={(w) => { refreshPrio(); setPlanWeek(w); setPage('plan'); }}
              onSaved={() => { refreshPrio(); setPage('planner'); }} />
          )}
        </div>

        {showPopup && <PriorityPopup status={prio} onSet={() => go('priorities')} onLater={() => setPopupHidden(true)} />}
        {account && <Account user={user} onClose={() => setAccount(false)} onUser={setUser} onSignOut={signOut} onSecurity={() => { setAccount(false); setSecurityOpen(true); }} />}
        {welcome && !user.mustChange && <Welcome user={user} onFinish={(goTo) => { setWelcome(false); setObKey((k) => k + 1); if (goTo) go(goTo); }} />}
        {help && <HelpModal onClose={() => setHelp(false)} onGuide={() => setWelcome(true)} onChecklist={() => { setObKey((k) => k + 1); setPage('planner'); }} />}
        {profileOpen && <ProfileModal intro="Tell Kairos once how you eat and exercise. It plans your meals and workouts around this." onClose={() => setProfileOpen(false)} onSaved={() => setObKey((k) => k + 1)} />}
        {user.mustChange && <ForcePassword onDone={() => me().then((r) => setUser(r.user))} />}
      </div>
    </AreasContext.Provider>
  );
}
