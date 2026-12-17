// Talks to the Kairos server. In the desktop app and in a browser served by the
// server, the address is the page's own origin; `npm run dev` proxies /api to the server.
export const API_BASE = import.meta.env.VITE_API_BASE || (typeof location !== 'undefined' && location.protocol === 'file:' ? 'http://localhost:8787' : '');
const TOKEN_KEY = 'kairos-token';

export function getToken() {
  try { return window.localStorage.getItem(TOKEN_KEY) || window.sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
export function setToken(token, remember = true) {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.sessionStorage.removeItem(TOKEN_KEY);
    if (token) (remember ? window.localStorage : window.sessionStorage).setItem(TOKEN_KEY, token);
  } catch { /* storage unavailable */ }
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(path, { method = 'GET', body, keepalive = false } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, keepalive });
  } catch {
    throw new ApiError('Cannot reach the Kairos server. Is it running?', 0);
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new CustomEvent('kairos:signed-out'));
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data;
}

// ---------- accounts ----------
export const authStatus = () => api('/auth/status');
export const fetchPolicies = () => api('/auth/policies');
export const login = (login_, password, remember) => api('/auth/login', { method: 'POST', body: { login: login_, password, remember } });
export const register = (b) => api('/auth/register', { method: 'POST', body: b });
export const logout = () => api('/auth/logout', { method: 'POST' }).catch(() => {});
export const me = () => api('/auth/me');
export const changePassword = (current, next) => api('/auth/change-password', { method: 'POST', body: { current, next } });
export const updateProfile = (b) => api('/auth/profile', { method: 'PUT', body: b });
export const verifyEmail = (b) => api('/auth/verify', { method: 'POST', body: b });
export const resendVerify = (email) => api('/auth/verify/resend', { method: 'POST', body: { email } });
export const loginCode = (b) => api('/auth/login/code', { method: 'POST', body: b });
export const setTwofa = (enabled, password) => api('/auth/2fa', { method: 'PUT', body: { enabled, password } });

// ---------- planner ----------
export const fetchWeek = async (weekId) => (await api(`/weeks/${weekId}`)).tasks || [];
export const saveWeek = (weekId, tasks) => api(`/weeks/${weekId}`, { method: 'PUT', body: { tasks } });
export const saveWeekOnExit = (weekId, tasks) => { api(`/weeks/${weekId}`, { method: 'PUT', body: { tasks }, keepalive: true }).catch(() => {}); };
export const fetchSettings = () => api('/settings');
export const saveSettings = (settings) => api('/settings', { method: 'PUT', body: settings });
export const fetchConfig = () => api('/config');
export const askAlber = ({ message, history, context }) => api('/alber/chat', { method: 'POST', body: { message, history, context } });

// ---------- growth ----------
export const fetchGrowth = (week) => api(`/growth${week ? `?week=${week}` : ''}`);
export const fetchAreas = () => api('/areas');
export const saveArea = (id, patch) => api(`/areas/${id}`, { method: 'PUT', body: patch });
export const addArea = (b) => api('/areas', { method: 'POST', body: b });
export const removeArea = (id) => api(`/areas/${id}`, { method: 'DELETE' });
export const saveWeights = (w) => api('/weights', { method: 'PUT', body: w });
export const fetchHabits = (day) => api(`/habits${day ? `?day=${day}` : ''}`);
export const logHabit = (id, day, count) => api(`/habits/${id}/log`, { method: 'PUT', body: { day, count } });
export const fetchOutcomes = (week) => api(`/outcomes${week ? `?week=${week}` : ''}`);
export const logOutcome = (id, week, value, note) => api(`/outcomes/${id}/log`, { method: 'PUT', body: { week, value, note } });
export const addOutcome = (b) => api('/outcomes', { method: 'POST', body: b });
export const saveOutcome = (id, patch) => api(`/outcomes/${id}`, { method: 'PUT', body: patch });
export const removeOutcome = (id) => api(`/outcomes/${id}`, { method: 'DELETE' });
export const fetchOnboarding = () => api('/onboarding');
export const saveOnboarding = (b) => api('/onboarding', { method: 'PUT', body: b });
export const addDemo = () => api('/demo', { method: 'POST' });
export const clearDemo = () => api('/demo', { method: 'DELETE' });

// ---------- priorities and the auto-plan ----------
export const fetchPriorityStatus = () => api('/priorities/status');
export const fetchPriorities = (week) => api(`/priorities/${week}`);
export const fetchActivePlan = () => api('/plans/active');
export const savePriorities = (week, body) => api(`/priorities/${week}`, { method: 'PUT', body });
export const draftPlan = (week, body) => api(`/plan/${week}/draft`, { method: 'POST', body });
export const fetchPlan = (week) => api(`/plan/${week}`);
export const acceptPlan = (week, blockIds) => api(`/plan/${week}/accept`, { method: 'POST', body: { blockIds } });
export const tickMeal = (week, day, slot, done) => api(`/plan/${week}/ticks`, { method: 'PUT', body: { day, slot, done } });
export const swapMeal = (week, day, slot) => api(`/plan/${week}/swap`, { method: 'POST', body: { day, slot } });
export const fetchProfile = () => api('/profile');
export const saveProfile = (b) => api('/profile', { method: 'PUT', body: b });

// ---------- trackers ----------
export const fetchTemplates = () => api('/tracker-templates');
export const fetchTrackers = () => api('/trackers');
export const fetchTracker = (id) => api(`/trackers/${id}`);
export const createTracker = (b) => api('/trackers', { method: 'POST', body: b });
export const patchTracker = (id, b) => api(`/trackers/${id}`, { method: 'PATCH', body: b });
export const deleteTracker = (id) => api(`/trackers/${id}`, { method: 'DELETE' });
export const addRow = (id, data) => api(`/trackers/${id}/rows`, { method: 'POST', body: { data } });
export const patchRow = (id, rid, data) => api(`/trackers/${id}/rows/${rid}`, { method: 'PATCH', body: { data } });
export const deleteRow = (id, rid) => api(`/trackers/${id}/rows/${rid}`, { method: 'DELETE' });
export const fetchFollowups = (id) => api(`/trackers/${id}/followups`);

// ---------- reminders and admin ----------
export const fetchReminders = () => api('/reminders/settings');
export const saveReminders = (b) => api('/reminders/settings', { method: 'PUT', body: b });
export const sendReminderNow = () => api('/reminders/send-now', { method: 'POST' });
export const admin = {
  users: () => api('/admin/users'),
  createUser: (b) => api('/admin/users', { method: 'POST', body: b }),
  patchUser: (id, b) => api(`/admin/users/${id}`, { method: 'PATCH', body: b }),
  verifyUser: (id) => api(`/admin/users/${id}/verify`, { method: 'POST' }),
  resetPassword: (id) => api(`/admin/users/${id}/reset-password`, { method: 'POST' }),
  deleteUser: (id) => api(`/admin/users/${id}`, { method: 'DELETE' }),
  settings: () => api('/admin/settings'),
  saveSettings: (b) => api('/admin/settings', { method: 'PUT', body: b }),
  testEmail: (to) => api('/admin/email/test', { method: 'POST', body: { to } }),
  createTemplate: (b) => api('/admin/templates', { method: 'POST', body: b }),
  deleteTemplate: (id) => api(`/admin/templates/${id}`, { method: 'DELETE' }),
  audit: (limit = 30) => api(`/admin/audit?limit=${limit}`),
  overview: () => api('/admin/overview'),
  counts: () => api('/admin/counts'),
  accounts: (kind) => api(`/admin/accounts${kind ? `?kind=${kind}` : ''}`),
  practitioners: () => api('/admin/practitioners'),
  verifyPractitioner: (id, expiry) => api(`/admin/practitioners/${id}/verify`, { method: 'POST', body: { expiry } }),
  rejectPractitioner: (id, reason) => api(`/admin/practitioners/${id}/reject`, { method: 'POST', body: { reason } }),
  policies: () => api('/admin/policies'),
  publishPolicy: (b) => api('/admin/policies', { method: 'POST', body: b }),
  platform: () => api('/admin/platform'),
  moderateReview: (id, action) => api(`/admin/reviews/${id}/moderate`, { method: 'POST', body: { action } }),
  security: () => api('/admin/security'),
  connections: () => api('/admin/connections'),
  flagThread: (linkId, flagged) => api(`/admin/connections/${linkId}/flag`, { method: 'POST', body: { flagged } }),
};

// ---- v2.2: priority boxes, the generated weekly check-in, capacity ----
export const addCustomBox = (title, domain) => api('/boxes/custom', { method: 'POST', body: { title, domain } });
export const fetchCheckin = (week) => api(`/checkin/${week}`);
export const saveCheckin = (week, answers, note) => api(`/checkin/${week}`, { method: 'PUT', body: { answers, note } });
export const approveQuestion = (id, action, question) => api(`/outcomes/${id}/approve`, { method: 'POST', body: { action, question } });
export const fetchCapacity = (week) => api(`/capacity${week ? `?week=${week}` : ''}`);
// v3 plan sources / success / PDF import
export const fetchPlanSources = () => api('/plans/sources');
export const useStarterPlan = (key) => api('/plans/use', { method: 'POST', body: { key } });
export const fetchPlanSuccess = () => api('/plans/success');
export const importPlanPdf = (filename, data) => api('/plans/import', { method: 'POST', body: { filename, data } });
export const fetchImport = (id) => api(`/plans/import/${id}`);
export const editImportLine = (id, index, patch) => api(`/plans/import/${id}/line`, { method: 'PUT', body: { index, ...patch } });
export const acceptImport = (id, lines) => api(`/plans/import/${id}/accept`, { method: 'POST', body: { lines } });

// ---- v3: Care (profile, security, practitioners) ----
export const fetchCareProfile = () => api('/care/profile');
export const saveCareProfile = (b) => api('/care/profile', { method: 'PUT', body: b });
export const fetchSecurity = () => api('/care/security');
export const saveSecuritySettings = (b) => api('/care/security/settings', { method: 'PUT', body: b });
export const signOutSession = (id) => api(`/care/sessions/${id}`, { method: 'DELETE' });
export const signOutOthers = () => api('/care/sessions/signout-others', { method: 'POST' });
export const withdrawConsent = (kind) => api('/care/consents/withdraw', { method: 'POST', body: { kind } });
export const deleteAccount = () => api('/care/account', { method: 'DELETE' });
export const set2fa = (enabled, password) => api('/auth/2fa', { method: 'PUT', body: { enabled, password } });
// directory / care team (Phase 3)
export const fetchCareTeam = () => api('/care/team');
export const fetchDirectory = (params = '') => api(`/care/directory${params}`);
export const fetchPractitioner = (id) => api(`/care/practitioner/${id}`);
export const requestCare = (proId, b) => api(`/care/request/${proId}`, { method: 'POST', body: b });
export const endCareLink = (id) => api(`/care/link/${id}/end`, { method: 'POST' });
export const setLinkShares = (id, shares) => api(`/care/link/${id}/shares`, { method: 'PUT', body: { shares } });
// practitioner side
export const proMe = () => api('/pro/me');
export const saveProProfile = (b) => api('/pro/profile', { method: 'PUT', body: b });
export const proRequests = () => api('/pro/requests');
export const decideRequest = (id, action) => api(`/pro/requests/${id}/decide`, { method: 'POST', body: { action } });
export const proClients = () => api('/pro/clients');
export const proClient = (id) => api(`/pro/client/${id}`);
export const addClientNote = (id, body) => api(`/pro/client/${id}/note`, { method: 'POST', body: { body } });
export const proTemplates = () => api('/pro/templates');
export const addProTemplate = (b) => api('/pro/templates', { method: 'POST', body: b });
export const sendClientPlan = (id, b) => api(`/pro/client/${id}/plan`, { method: 'POST', body: b });
export const clientWellbeing = (id) => api(`/pro/client/${id}/wellbeing`);
export const proReviews = () => api('/pro/reviews');
export const replyReview = (id, reply) => api(`/pro/reviews/${id}/reply`, { method: 'POST', body: { reply } });
export const reportReview = (id, reason) => api(`/pro/reviews/${id}/report`, { method: 'POST', body: { reason } });
export const fetchAccessLog = () => api('/care/access-log');
// ---------- Messages hub ----------
export const fetchInbox = () => api('/inbox');
export const fetchInboxUnread = () => api('/inbox/unread');
export const fetchCareThread = (linkId, after = 0) => api(`/inbox/care/${linkId}?after=${after}`);
export const sendCareMessage = (linkId, body) => api(`/inbox/care/${linkId}/message`, { method: 'POST', body: { body } });
export const acceptRequest = (linkId) => api(`/inbox/care/${linkId}/accept`, { method: 'POST' });
export const declineRequest = (linkId) => api(`/inbox/care/${linkId}/decline`, { method: 'POST' });
export const deleteThread = (linkId) => api(`/inbox/care/${linkId}/delete`, { method: 'POST' });
export const fetchNotice = (id) => api(`/inbox/notice/${id}`);
export const deleteNotice = (id) => api(`/inbox/notice/${id}/delete`, { method: 'POST' });
export const saveAvatar = (body) => api('/care/avatar', { method: 'PUT', body });
export const fetchMyReview = (proId) => api(`/care/practitioner/${proId}/review`);
export const reviewPractitioner = (proId, b) => api(`/care/practitioner/${proId}/review`, { method: 'POST', body: b });
