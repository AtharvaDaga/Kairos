import { useState } from 'react';
import { admin, fetchTemplates } from '../lib/api.js';
import { DOMAINS } from '../lib/domains.js';
import { Confirm, ErrorNote, Modal, Spinner, Toggle, useLoad } from '../components/ui.jsx';

const TABS = [['users', 'Users'], ['practitioners', 'Practitioners'], ['connections', 'Connections'], ['terms', 'Terms'], ['platform', 'Platform'], ['security', 'Security'], ['settings', 'Settings']];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const TYPES = [['text', 'Short text'], ['longtext', 'Long text'], ['select', 'Choice'], ['date', 'Date'], ['number', 'Number'], ['url', 'Link'], ['checkbox', 'Yes / No']];
const ago = (s) => {
  if (!s) return 'Never';
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (m < 2) return 'Just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
};

export default function Admin({ me }) {
  const [tab, setTab] = useState('users');
  const pend = useLoad(admin.counts, []);
  const n = pend.data?.pending;
  return (
    <div className="page admin-v3">
      <div className="row between wrap" style={{ gap: 10 }}>
        <div className="admin-subnav" role="tablist">
          {TABS.map(([id, l]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={`care-subtab${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>
              {l}{id === 'practitioners' && n ? ` · ${n}` : ''}
            </button>
          ))}
        </div>
        <span className="badge">Admin · counts only</span>
      </div>
      <div style={{ marginTop: 16 }}>
        {tab === 'users' && <AccountsTab me={me} />}
        {tab === 'practitioners' && <PractitionersTab />}
        {tab === 'terms' && <TermsTab />}
        {tab === 'connections' && <ConnectionsTab />}
        {tab === 'platform' && <PlatformTab />}
        {tab === 'security' && <SecurityTab />}
        {tab === 'settings' && <SettingsTab />}
      </div>
    </div>
  );
}

const fmtDate = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const STATUS = { active: ['Active', 'good'], pending: ['Pending check', 'warn'], unverified: ['Unverified email', 'warn'], disabled: ['Disabled', 'bad'], rejected: ['Rejected', 'bad'] };

function Stat({ big, label, tone }) {
  return <div className={`panel pad stat-card${tone ? ' ' + tone : ''}`}><div className="stat-big">{big}</div><div className="small muted">{label}</div></div>;
}

function AccountsTab({ me }) {
  const counts = useLoad(admin.counts, []);
  const [kind, setKind] = useState('');
  const { data, error, reload } = useLoad(() => admin.accounts(kind), [kind]);
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(null);
  const [err, setErr] = useState('');
  const c = counts.data;
  const run = async (fn) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(e.message); } };
  const list = (data?.accounts || []).filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()));
  const chosen = sel && list.find((u) => u.id === sel);

  return (
    <div>
      <div className="stat-row">
        <Stat big={c?.accounts ?? '—'} label="Accounts" />
        <Stat big={c?.individuals ?? '—'} label="Individuals" />
        <Stat big={c?.practitioners ?? '—'} label={`Practitioners · ${c?.verified ?? 0} verified`} />
        <Stat big={c ? `${c.twofaPct}%` : '—'} label="Use 2-step sign-in" />
        <Stat big={c?.pending ?? '—'} label="Waiting for you" tone="accent" />
      </div>
      <div className="care-grid" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
        <div className="panel pad">
          <div className="row between wrap" style={{ gap: 10 }}>
            <div className="card-title">Accounts</div>
            <div className="row gap8">
              <input type="text" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="seg"><button className={kind === '' ? 'on' : ''} onClick={() => setKind('')}>All</button><button className={kind === 'individuals' ? 'on' : ''} onClick={() => setKind('individuals')}>Individuals</button><button className={kind === 'practitioners' ? 'on' : ''} onClick={() => setKind('practitioners')}>Practitioners</button></div>
            </div>
          </div>
          {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}
          {!data ? (error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />) : (
            <div style={{ overflowX: 'auto', marginTop: 10 }}>
              <table className="t">
                <thead><tr><th>Name</th><th>Role</th><th>Status</th><th>2-step</th><th>Joined</th><th>Last sign-in</th><th /></tr></thead>
                <tbody>
                  {list.map((u) => (
                    <tr key={u.id} className={sel === u.id ? 'on' : ''} style={{ opacity: u.status === 'disabled' ? 0.6 : 1, cursor: 'pointer' }} onClick={() => setSel(u.id)}>
                      <td><div className="row" style={{ gap: 9 }}><span className="av sm">{u.name[0]?.toUpperCase()}</span><div><b style={{ color: 'var(--head)' }}>{u.name}</b><div className="small muted">{u.email}</div></div></div></td>
                      <td>{u.roleLabel}</td>
                      <td><span className={`badge ${STATUS[u.status]?.[1] || ''}`}>{STATUS[u.status]?.[0] || u.status}</span></td>
                      <td>{u.twofa ? <span className="badge ok">On</span> : <span className="badge">Off</span>}</td>
                      <td className="muted small">{fmtDate(u.joined)}</td>
                      <td className="muted small">{u.lastLogin ? ago(u.lastLogin) : 'Never'}</td>
                      <td><button className="link-btn" onClick={(e) => { e.stopPropagation(); setSel(u.id); }}>Open</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="col">
          {chosen ? (
            <div className="panel pad">
              <div className="row gap12"><span className="av">{chosen.name[0]?.toUpperCase()}</span><div><div className="card-title" style={{ fontSize: 22 }}>{chosen.name}</div><div className="small muted">{chosen.roleLabel} · joined {fmtDate(chosen.joined)}</div></div></div>
              <div className="sec-line"><span>Email</span><b>{chosen.emailVerified ? 'Verified' : 'Not verified'}</b></div>
              <div className="sec-line"><span>2-step sign-in</span><b>{chosen.twofa ? 'On' : 'Off'}</b></div>
              <div className="sec-line"><span>Terms accepted</span><b>{chosen.termsVersion ? `v${chosen.termsVersion} · ${fmtDate(chosen.termsAt)}` : '—'}</b></div>
              <div className="sec-line"><span>Care links</span><b>{chosen.careLinks}</b></div>
              <div className="row gap8 wrap" style={{ marginTop: 14 }}>
                {!chosen.emailVerified && <button className="btn-small" onClick={() => run(() => admin.verifyUser(chosen.id))}>Mark email verified</button>}
                <button className="btn-small" onClick={() => run(async () => { const r = await admin.resetPassword(chosen.id); setShown({ title: `New password for ${chosen.name}`, pw: r.tempPassword }); })}>Reset password</button>
                {chosen.id !== me.id && <button className="btn-small danger" onClick={() => run(() => admin.patchUser(chosen.id, { active: chosen.status === 'disabled' }))}>{chosen.status === 'disabled' ? 'Enable' : 'Disable'}</button>}
              </div>
            </div>
          ) : <div className="panel pad"><div className="small muted">Select an account to see its health and actions.</div></div>}
          <div className="note-box"><b>What you cannot see.</b> A person's planner, meals, results, trackers, notes or messages. This screen is only about whether the account works.</div>
        </div>
      </div>
      {shown && <Modal title={shown.title} onClose={() => setShown(null)}><p className="muted small">Shown once. Kairos stores only a hash.</p><div className="temp-pw">{shown.pw}</div><div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 10 }}><button className="btn-small" onClick={() => navigator.clipboard?.writeText(shown.pw)}>Copy</button><button className="btn-small btn-primary" onClick={() => setShown(null)}>Done</button></div></Modal>}
    </div>
  );
}

const PRO_LABEL = { dietitian: 'Dietitian', nutritionist: 'Nutritionist', psychologist: 'Psychologist', counsellor: 'Counsellor' };
function PractitionersTab() {
  const { data, error, reload } = useLoad(admin.practitioners, []);
  const [sel, setSel] = useState(null);
  const [expiry, setExpiry] = useState('');
  const [checks, setChecks] = useState({});
  const [reject, setReject] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const chosen = sel != null ? data.practitioners.find((p) => p.id === sel) : data.practitioners.find((p) => p.status === 'pending');
  const run = async (fn) => { setErr(''); try { await fn(); setReject(false); setReason(''); reload(); } catch (e) { setErr(e.message); } };

  return (
    <div className="care-grid" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
      <div className="col">
        <div className="panel pad">
          <div className="card-title">Practitioner approvals</div>
          <div className="small muted" style={{ margin: '3px 0 6px' }}>Check each person against the official register, then verify. Nobody sees client pages until you do.</div>
          <div style={{ overflowX: 'auto' }}>
            <table className="t">
              <thead><tr><th>Name</th><th>Profession</th><th>Country</th><th>Register</th><th>Number</th><th>Expiry</th><th>Status</th></tr></thead>
              <tbody>
                {data.practitioners.map((p) => (
                  <tr key={p.id} className={chosen?.id === p.id ? 'on' : ''} style={{ cursor: 'pointer' }} onClick={() => { setSel(p.id); setChecks({}); setExpiry(p.expiry || ''); }}>
                    <td><b style={{ color: 'var(--head)' }}>{p.name}</b></td>
                    <td>{PRO_LABEL[p.profession] || p.profession}</td>
                    <td>{p.country === 'IN' ? 'India' : p.country === 'AU' ? 'Australia' : p.country}</td>
                    <td className="small">{p.register || '—'}</td>
                    <td className="small">{p.reg_number || '—'}</td>
                    <td className="small">{p.expiry ? fmtDate(p.expiry) : '—'}</td>
                    <td><span className={`badge ${p.status === 'verified' ? 'ok' : p.status === 'rejected' ? 'bad' : 'warn'}`}>{p.status === 'verified' ? 'Verified' : p.status === 'rejected' ? 'Rejected' : 'Pending'}</span></td>
                  </tr>
                ))}
                {!data.practitioners.length && <tr><td colSpan={7} className="muted small">No practitioner accounts yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        {chosen && (
          <div className="panel pad">
            <div className="row between"><div className="card-title">{chosen.name} · check</div><span className="small muted">Certificate image · admin only</span></div>
            <div className="small muted" style={{ margin: '3px 0 10px' }}>Open the official register's search page and confirm each line.</div>
            {err && <div className="error-note" style={{ marginBottom: 8 }}>{err}</div>}
            {[['name', 'Name matches the account'], ['number', 'Number and profession match the register'], ['current', 'Status is current, expiry date copied'], ['twofa', '2-step sign-in switched on']].map(([k, l]) => (
              <label className="row gap8" key={k} style={{ padding: '5px 0', cursor: 'pointer' }}>
                <input type="checkbox" checked={!!checks[k]} onChange={(e) => setChecks((x) => ({ ...x, [k]: e.target.checked }))} /> {l}{k === 'twofa' && chosen.twofa && <span className="badge ok" style={{ marginLeft: 6 }}>on</span>}
              </label>
            ))}
            <div className="row gap8 wrap" style={{ marginTop: 12, alignItems: 'flex-end' }}>
              <label className="field"><span>Registration expiry</span><input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
              <button className="btn-small btn-primary" disabled={chosen.status === 'verified' || !(checks.name && checks.number && checks.current)} onClick={() => run(() => admin.verifyPractitioner(chosen.id, expiry || null))}>Verify and set expiry</button>
              <button className="btn-small danger" onClick={() => setReject(true)}>Reject with reason</button>
            </div>
            {reject && (
              <div className="row gap8" style={{ marginTop: 10 }}>
                <input type="text" placeholder="Reason (shown to them)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ flex: 1 }} />
                <button className="btn-small danger" onClick={() => run(() => admin.rejectPractitioner(chosen.id, reason))} disabled={!reason.trim()}>Reject</button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="col">
        <div className="panel pad">
          <div className="card-title">Official registers</div>
          <div className="small muted" style={{ margin: '3px 0 8px' }}>Starting countries. More are added by you.</div>
          {data.registers.map((r) => <div className="sec-line" key={r.country}><span>{r.country}</span><b>{r.note}</b></div>)}
          <div className="small muted" style={{ marginTop: 8 }}>Check the live register page each time. Kairos does not copy a register.</div>
        </div>
        <div className="note-box"><b>Expiry.</b> When a registration expires, client pages lock the same day and the practitioner is asked to renew. Clients are told their link is paused.</div>
        <div className="note-box">Verification is a check of registration, not an endorsement of anyone's advice.</div>
      </div>
    </div>
  );
}

function TermsTab() {
  const { data, error, reload } = useLoad(admin.policies, []);
  const [pub, setPub] = useState(null);
  const [err, setErr] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const terms = data.policies.filter((p) => p.kind === 'terms');
  const privacy = data.policies.filter((p) => p.kind === 'privacy');
  const liveTerms = terms[0];
  return (
    <div className="care-grid">
      <div className="col">
        <div className="panel pad">
          <div className="row between"><div className="card-title">Terms versions</div><button className="btn-small btn-primary" onClick={() => setPub({ kind: 'terms', version: '', summary: '', body: '' })}>Publish new version</button></div>
          <div className="small muted" style={{ margin: '3px 0 8px' }}>Everyone must accept the current version to keep using Kairos.</div>
          <table className="t">
            <thead><tr><th>Version</th><th>Published</th><th>Status</th><th>Accepted</th></tr></thead>
            <tbody>
              {terms.map((p, i) => (
                <tr key={p.id}><td><b style={{ color: 'var(--head)' }}>v{p.version}</b></td><td className="small muted">{fmtDate(p.effective)}</td><td><span className={`badge ${i === 0 ? 'ok' : ''}`}>{i === 0 ? 'Current' : 'Retired'}</span></td><td><b>{p.accepted}/{p.total}</b></td></tr>
              ))}
            </tbody>
          </table>
          <div className="note-box" style={{ marginTop: 10 }}>Publishing a new version shows a short summary of what changed at the next sign-in. People read it, then accept to continue. Acceptances are stored with the date and version.</div>
        </div>
      </div>
      <div className="col">
        <div className="panel pad">
          <div className="card-title">Documents in v{liveTerms?.version || '—'}</div>
          <div className="small muted" style={{ margin: '3px 0 8px' }}>What people see as "Terms of Use in brief" on the login page.</div>
          {(liveTerms?.summary || '').split('\n').filter(Boolean).slice(0, 6).map((line, i) => {
            const [h, ...r] = line.split('::');
            return <div className="sec-line" key={i}><span style={{ maxWidth: '45%' }}>{h.trim()}</span><span className="small muted" style={{ textAlign: 'right', maxWidth: '50%' }}>{r.join('::').trim()}</span></div>;
          })}
          <div className="sec-line"><span>Privacy notice</span><span className="small muted">v{privacy[0]?.version || '—'} · {privacy[0] ? fmtDate(privacy[0].effective) : '—'}</span></div>
        </div>
      </div>
      {pub && <PublishPolicy draft={pub} onClose={() => setPub(null)} onDone={() => { setPub(null); reload(); }} />}
    </div>
  );
}

function PublishPolicy({ draft, onClose, onDone }) {
  const [f, setF] = useState(draft);
  const [err, setErr] = useState('');
  async function save() { try { await admin.publishPolicy(f); onDone(); } catch (e) { setErr(e.message); } }
  return (
    <Modal title="Publish a new version" onClose={onClose} wide>
      <div className="form-grid">
        <label>Kind<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="terms">Terms of Use</option><option value="privacy">Privacy notice</option></select></label>
        <label>Version<input type="text" value={f.version} onChange={(e) => setF({ ...f, version: e.target.value })} placeholder="1.1" /></label>
        <label className="wide">In-brief summary (one point per line: "Heading :: body")<textarea rows={5} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></label>
        <label className="wide">Full text<textarea rows={6} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
        {err && <div className="error-note wide">{err}</div>}
        <div className="row gap8 wide" style={{ justifyContent: 'flex-end' }}><button className="btn-small" onClick={onClose}>Cancel</button><button className="btn-small btn-primary" onClick={save} disabled={!f.version.trim()}>Publish</button></div>
      </div>
    </Modal>
  );
}

function PlatformTab() {
  const { data, error, reload } = useLoad(admin.platform, []);
  const [err, setErr] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const moderate = (id, action) => admin.moderateReview(id, action).then(reload).catch((e) => setErr(e.message));
  return (
    <div>
      <div className="stat-row">
        <Stat big={data.accounts} label="Accounts" />
        <Stat big={data.careLinks} label="Active care links" />
        <Stat big={data.avgSuccess == null ? '—' : `${data.avgSuccess}%`} label="Average plan success" />
        <Stat big={data.plansBought} label="Plans bought from Alber" />
      </div>
      <div className="care-grid">
        <div className="col">
          <div className="panel pad">
            <div className="card-title">Reviewed library, by region</div>
            <div className="small muted" style={{ margin: '3px 0 8px' }}>Alber suggests only from reviewed items for the person's region.</div>
            <div className="sec-line"><span>India</span><b>Reviewed content</b></div>
            <div className="sec-line"><span>Australia</span><b>Reviewed content</b></div>
            <div className="small muted" style={{ marginTop: 8 }}>Awaiting review items appear here as the library grows.</div>
          </div>
        </div>
        <div className="col">
          <div className="panel pad">
            <div className="card-title">Reported reviews</div>
            <div className="small muted" style={{ margin: '3px 0 8px' }}>Only reviews that someone reported. You check them against the review policy.</div>
            {err && <div className="error-note" style={{ marginBottom: 8 }}>{err}</div>}
            {data.reported.length === 0 && <div className="small muted">No reported reviews.</div>}
            {data.reported.map((r) => (
              <div className="row between" key={r.id} style={{ padding: '8px 0', borderTop: '1px solid var(--line2)', gap: 10 }}>
                <div><b>★ {r.rating}</b> <span className="small muted">{r.about} · {r.reason}</span></div>
                <span className="row gap8"><button className="btn-small" onClick={() => moderate(r.id, 'keep')}>Keep</button><button className="btn-small danger" onClick={() => moderate(r.id, 'remove')}>Remove</button></span>
              </div>
            ))}
          </div>
          <div className="note-box">Nothing on this page identifies a person's meals, results, trackers or notes.</div>
        </div>
      </div>
    </div>
  );
}

function SecurityTab() {
  const { data, error, reload } = useLoad(admin.security, []);
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const bar = (label, pct) => (
    <div style={{ marginBottom: 12 }}>
      <div className="row between small"><span>{label}</span><b>{pct}%</b></div>
      <div className="track" style={{ height: 8, borderRadius: 5, background: 'var(--track)', overflow: 'hidden', marginTop: 4 }}><div style={{ width: `${pct}%`, height: '100%', background: 'var(--acc)' }} /></div>
    </div>
  );
  return (
    <div className="care-grid">
      <div className="col">
        <div className="panel pad">
          <div className="card-title">2-step sign-in</div>
          <div className="small muted" style={{ margin: '3px 0 12px' }}>Policy and who has turned it on.</div>
          {bar('Admin', data.adoption.admin)}
          {bar('Dietitians, nutritionists and psychologists', data.adoption.practitioner)}
          {bar('Individuals', data.adoption.individual)}
          <div className="share-row"><div><b>Required for practitioners</b></div><Toggle on disabled label="req pros" /></div>
          <div className="share-row"><div><b>Required for admin</b></div><Toggle on disabled label="req admin" /></div>
          <div className="share-row"><div><b>Required for individuals</b></div><Toggle on={false} disabled label="req individuals" /></div>
        </div>
        <div className="panel pad">
          <div className="card-title">Protection in place</div>
          <div className="sec-line"><span>Passwords</span><b>Salted hash, leaked-password check</b></div>
          <div className="sec-line"><span>Sign-in attempts</span><b>Locked 15 min after 5 tries</b></div>
          <div className="sec-line"><span>Sessions</span><b>Idle timeout, device list</b></div>
          <div className="sec-line"><span>Certificates</span><b>Admin only</b></div>
          <div className="sec-line"><span>Plan data</span><b>Separate schema, own access role</b></div>
        </div>
      </div>
      <div className="col">
        <div className="panel pad">
          <div className="card-title">Admin actions</div>
          <div className="small muted" style={{ margin: '3px 0 8px' }}>Every admin action is recorded. Entries cannot be edited or deleted.</div>
          {data.audit.map((i, k) => (
            <div className="signin-row" key={k}><span className="small muted">{ago(i.at)}</span><span>{i.detail || i.action}</span><span className="badge">{i.action.split('.')[0]}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SettingsTab() {
  const [s, setS] = useState('email');
  return (
    <div>
      <div className="row gap8" style={{ marginBottom: 14 }}>
        {[['email', 'Email and reminders'], ['defaults', 'Defaults'], ['templates', 'Tracker templates'], ['audit', 'Full activity log']].map(([id, l]) => <button key={id} className={`chip${s === id ? ' on' : ''}`} onClick={() => setS(id)}>{l}</button>)}
      </div>
      {s === 'email' && <Email />}
      {s === 'defaults' && <Defaults />}
      {s === 'templates' && <Templates />}
      {s === 'audit' && <Audit />}
    </div>
  );
}

function Users({ me }) {
  const { data, error, reload } = useLoad(admin.users, []);
  const [adding, setAdding] = useState(false);
  const [shown, setShown] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const run = async (fn) => { setErr(''); try { await fn(); reload(); } catch (e) { setErr(e.message); } };
  const users = data.users.filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="panel pad">
      <div className="row between wrap" style={{ gap: 10 }}>
        <div><div className="card-title">Users</div><div className="small muted" style={{ marginTop: 3 }}>Everyone who can sign in · {data.users.length} account{data.users.length === 1 ? '' : 's'}</div></div>
        <div className="row gap8"><input type="text" placeholder="Search users" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" /><button className="btn-small btn-primary" onClick={() => setAdding(true)}>＋ Add user</button></div>
      </div>
      {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}
      <div style={{ overflowX: 'auto', marginTop: 10 }}>
        <table className="t">
          <thead><tr><th>Person</th><th>Role</th><th>Last seen</th><th>Life score</th><th>This week</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} style={{ opacity: u.active ? 1 : 0.55 }}>
                <td><div className="row" style={{ gap: 10 }}><span className="av sm">{u.name[0]?.toUpperCase()}</span><div><b style={{ color: 'var(--head)' }}>{u.name}{u.id === me.id ? ' (you)' : ''}</b><div className="small muted">{u.email}</div></div></div></td>
                <td><span className={`badge ${u.role === 'admin' ? 'ok' : 'good'}`}>{u.role === 'admin' ? 'Admin' : 'Member'}</span>{!u.active && <span className="badge bad" style={{ marginLeft: 6 }}>Disabled</span>}{u.role !== 'admin' && !u.emailVerified && <span className="badge warn" style={{ marginLeft: 6 }} title="They have not confirmed their email address yet">Email not verified</span>}{u.role !== 'admin' && u.twofa && <span className="badge ok" style={{ marginLeft: 6 }}>2-step on</span>}</td>
                <td className="muted">{ago(u.lastSeen)}</td>
                <td>{u.life === null ? <span className="muted">–</span> : <b>{Math.round(u.life)}</b>}</td>
                <td>{u.prioritiesSet ? <span className="badge good">{u.prioritiesSkipped ? 'Skipped' : 'Priorities set'}</span> : <span className="badge warn">Not set</span>}</td>
                <td>
                  <div className="row gap8 wrap" style={{ justifyContent: 'flex-end' }}>
                    {u.role !== 'admin' && !u.emailVerified && <button className="link-btn" onClick={() => run(() => admin.verifyUser(u.id))}>Mark verified</button>}
                    <button className="link-btn" onClick={() => run(async () => { const r = await admin.resetPassword(u.id); setShown({ title: `New password for ${u.name}`, pw: r.tempPassword, note: 'They will be asked to choose their own at the next sign-in.' }); })}>Reset password</button>
                    {u.id !== me.id && <button className="link-btn" onClick={() => run(() => admin.patchUser(u.id, { role: u.role === 'admin' ? 'member' : 'admin' }))}>{u.role === 'admin' ? 'Make member' : 'Make admin'}</button>}
                    {u.id !== me.id && <button className="link-btn" onClick={() => run(() => admin.patchUser(u.id, { active: !u.active }))}>{u.active ? 'Disable' : 'Enable'}</button>}
                    {u.id !== me.id && <button className="link-btn danger-t" onClick={() => setConfirm(u)}>Delete</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {adding && <AddUser onClose={() => setAdding(false)} onCreated={(r, name) => { setAdding(false); reload(); if (r.tempPassword) setShown({ title: `Account created for ${name}`, pw: r.tempPassword, note: 'Share this with them. They will be asked to change it when they first sign in.' }); }} />}
      {shown && <Modal title={shown.title} onClose={() => setShown(null)}><p className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>{shown.note}</p><div className="temp-pw">{shown.pw}</div><p className="small muted">This is shown once. Kairos only stores a hash, so it cannot show it again.</p><div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 10 }}><button className="btn-small" onClick={() => navigator.clipboard?.writeText(shown.pw)}>Copy</button><button className="btn-small btn-primary" onClick={() => setShown(null)}>Done</button></div></Modal>}
      {confirm && <Confirm danger confirmLabel="Delete account" text={`Delete ${confirm.name} (${confirm.email}) and everything in their account: planner, scores and trackers? This cannot be undone. Disabling the account instead keeps their data.`} onNo={() => setConfirm(null)} onYes={() => { const u = confirm; setConfirm(null); run(() => admin.deleteUser(u.id)); }} />}
    </div>
  );
}

function AddUser({ onClose, onCreated }) {
  const [f, setF] = useState({ name: '', email: '', role: 'member' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function go(e) { e.preventDefault(); try { onCreated(await admin.createUser(f), f.name); } catch (x) { setErr(x.message); } }
  return (
    <Modal title="Add a user" onClose={onClose}>
      <form className="form-grid" onSubmit={go}>
        <label>Name<input type="text" value={f.name} onChange={set('name')} autoFocus /></label>
        <label>Email<input type="email" value={f.email} onChange={set('email')} /></label>
        <label>Role<select value={f.role} onChange={set('role')}><option value="member">Member</option><option value="admin">Admin</option></select></label>
        <p className="small muted wide">Kairos makes a temporary password for you to pass on. They confirm their email with a code the first time they sign in. If email is not connected, use "Mark verified" on their row.</p>
        {err && <div className="error-note wide">{err}</div>}
        <div className="row gap8 wide" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn-small" onClick={onClose}>Cancel</button><button className="btn-small btn-primary" disabled={!f.name.trim() || !f.email.trim()}>Create account</button></div>
      </form>
    </Modal>
  );
}

function Templates() {
  const { data, error, reload } = useLoad(fetchTemplates, []);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  return (
    <div className="panel pad">
      <div className="row between"><div><div className="card-title">Tracker templates</div><div className="small muted" style={{ marginTop: 3 }}>What people can start from when they make a tracker. Add one here and it appears for everyone.</div></div><button className="btn-small btn-primary" onClick={() => setAdding(true)}>＋ New template</button></div>
      {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}
      {data.templates.map((t) => (
        <div className="row between" key={t.id} style={{ padding: '9px 0', borderTop: '1px solid var(--line)', gap: 12 }}>
          <div><b style={{ color: 'var(--head)' }}>{t.name}</b>{t.builtin && <span className="badge ok" style={{ marginLeft: 8 }}>Built in</span>}<div className="small muted">{t.description || '–'} · {t.fields.length} fields</div></div>
          {!t.builtin && <button className="link-btn danger-t" onClick={() => admin.deleteTemplate(t.id).then(reload).catch((e) => setErr(e.message))}>Delete</button>}
        </div>
      ))}
      {adding && <NewTemplate onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
    </div>
  );
}

function NewTemplate({ onClose, onSaved }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [fields, setFields] = useState([{ label: 'Name', type: 'text' }, { label: 'Status', type: 'select', options: ['To do', 'Doing', 'Done'] }, { label: 'Due', type: 'date' }]);
  const [err, setErr] = useState('');
  const upd = (i, patch) => setFields(fields.map((f, k) => (k === i ? { ...f, ...patch } : f)));
  async function save() {
    try { await admin.createTemplate({ name, description, fields }); onSaved(); } catch (e) { setErr(e.message); }
  }
  return (
    <Modal title="New tracker template" onClose={onClose} wide>
      <div className="builder">
        <div className="two-col" style={{ gap: 12 }}>
          <label className="field-l">Name<input type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
          <label className="field-l">Short description<input type="text" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        </div>
        <div className="lbl" style={{ marginTop: 14 }}>Fields</div>
        {fields.map((f, i) => (
          <div className="bfield" key={i}>
            <input type="text" value={f.label} onChange={(e) => upd(i, { label: e.target.value })} aria-label="Field name" />
            <select value={f.type} onChange={(e) => upd(i, { type: e.target.value, options: e.target.value === 'select' ? f.options || ['Option 1'] : undefined })}>{TYPES.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
            {f.type === 'select' ? <input type="text" value={(f.options || []).join(', ')} onChange={(e) => upd(i, { options: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} aria-label="Choices" /> : <span />}
            <button type="button" className="icon-btn sm" aria-label="Remove" onClick={() => setFields(fields.filter((_, k) => k !== i))} disabled={fields.length <= 1}>×</button>
          </div>
        ))}
        <button type="button" className="link-btn" onClick={() => setFields([...fields, { label: '', type: 'text' }])}>＋ Add a field</button>
        {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}
        <div className="row gap8" style={{ justifyContent: 'flex-end', marginTop: 14 }}><button className="btn-small" onClick={onClose}>Cancel</button><button className="btn-small btn-primary" onClick={save} disabled={!name.trim()}>Save template</button></div>
      </div>
    </Modal>
  );
}

function Email() {
  const { data, error, reload } = useLoad(admin.settings, []);
  const ov = useLoad(admin.overview, []);
  const [to, setTo] = useState('');
  const [res, setRes] = useState(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const e = data.emailDefaults;
  const save = async (patch) => { const next = { ...e, ...patch }; await admin.saveSettings({ emailDefaults: next }); setSaved('Saved'); setTimeout(() => setSaved(''), 1500); reload(); };
  const m = data.mail;
  async function test() { setBusy(true); setRes(null); try { setRes(await admin.testEmail(to || undefined)); } catch (x) { setRes({ error: x.message }); } finally { setBusy(false); } }
  return (
    <div className="panel pad">
      <div className="row between"><div className="card-title">Email and reminders</div><span className={`badge ${m.configured ? 'good' : 'warn'}`}>{m.configured ? `Connected · ${m.host}` : 'Not connected'}</span></div>
      {!m.configured && <div className="note-box" style={{ marginTop: 10 }}>Email is not connected, so reminder emails are saved as web pages in <code>{m.outbox}</code> instead of being sent. To send real email, fill in <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code> and <code>MAIL_FROM</code> in your <code>.env</code> file (Gmail works with an app password) and restart Kairos. Passwords stay in that file, never in the database.</div>}
      <div className="lbl" style={{ marginTop: 14 }}>Send a test</div>
      <div className="row gap8 wrap"><input type="email" placeholder="your address (default: yours)" value={to} onChange={(x) => setTo(x.target.value)} style={{ minWidth: 260 }} /><button className="btn-small btn-primary" onClick={test} disabled={busy}>{busy ? 'Sending…' : 'Send test email'}</button></div>
      {res && <div className={res.error ? 'error-note' : 'note-box'} style={{ marginTop: 8 }}>{res.error ? res.error : res.mode === 'smtp' ? 'Sent. Check the inbox.' : `Saved as a web page: ${res.file}`}</div>}

      <div className="lbl" style={{ marginTop: 18 }}>Default schedule for new accounts {saved && <b style={{ color: 'var(--acc-text)' }}>· {saved}</b>}</div>
      <div className="kvrow"><span>Weekly "set your priorities" email</span><Toggle on={e.weekly} onChange={(v) => save({ weekly: v })} label="Weekly email" /></div>
      <div className="kvrow"><span>Sent on</span><span className="row gap8"><select value={e.day} onChange={(x) => save({ day: Number(x.target.value) })}>{DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}</select><select value={e.hour} onChange={(x) => save({ hour: Number(x.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`}</option>)}</select></span></div>
      <div className="kvrow"><span>In-app popup if priorities are not set</span><Toggle on={e.popup} onChange={(v) => save({ popup: v })} label="Popup" /></div>
      <div className="kvrow"><span>Last-chance email on Wednesday evening</span><Toggle on={e.lastChance} onChange={(v) => save({ lastChance: v })} label="Last chance email" /></div>
      <div className="kvrow"><span>Daily 9 PM "tick your blocks" email</span><Toggle on={e.daily} onChange={(v) => save({ daily: v })} label="Daily email" /></div>
      <p className="small muted" style={{ marginTop: 10, lineHeight: 1.5 }}>Each person can change these for themselves in Account. Emails are sent by this computer, so it has to be on at the time; if it was off, the email goes out the next time Kairos starts (within 2 days).{ov.data?.lastWeeklySent ? ` Last weekly email: ${ago(ov.data.lastWeeklySent)}.` : ''}</p>
    </div>
  );
}

function Defaults() {
  const { data, error, reload } = useLoad(admin.settings, []);
  const [saved, setSaved] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const flash = (s) => { setSaved(s); setTimeout(() => setSaved(''), 1600); };
  return (
    <div className="panel pad">
      <div className="card-title">Defaults for new users {saved && <span className="small" style={{ color: 'var(--acc-text)', fontFamily: 'var(--font-ui)' }}>· {saved}</span>}</div>
      <div className="small muted" style={{ margin: '3px 0 10px' }}>Each person can change their own later. These only affect accounts created from now on.</div>
      <div className="kvrow"><span>Let people create their own account on the sign-in screen</span><Toggle on={data.allowSignup} onChange={async (v) => { await admin.saveSettings({ allowSignup: v }); reload(); flash('Saved'); }} label="Allow sign-up" /></div>
      <div className="kvrow" style={{ marginTop: 6 }}><span>Life score</span><span>Every part of life counts the same. Success is measured by results, not fixed weights.</span></div>
      <div className="kvrow" style={{ marginTop: 14 }}><span>Starter areas</span><span>A few areas across the four domains; nothing job-specific by default</span></div>
      <div className="kvrow"><span>Starter priority boxes</span><span>Diet, and Family and friends (editable, carried week to week)</span></div>
      <div className="kvrow"><span>Check-in questions</span><span>Built from each person&apos;s priorities</span></div>
    </div>
  );
}

function Audit() {
  const { data, error, reload } = useLoad(() => admin.audit(60), []);
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  return (
    <div className="panel pad">
      <div className="card-title">Activity log</div>
      <div className="small muted" style={{ margin: '3px 0 6px' }}>Account changes, password resets and settings changes. Every admin action is logged.</div>
      {data.items.map((i) => (
        <div key={i.id} className="row" style={{ gap: 12, padding: '7px 0', borderTop: '1px solid var(--line)', fontSize: 12.5, alignItems: 'flex-start' }}>
          <span className="muted" style={{ width: 96, flex: 'none' }}>{ago(i.at)}</span>
          <span><b style={{ color: 'var(--head)' }}>{i.actor}</b> · {i.action}{i.detail ? ` · ${i.detail}` : ''}</span>
        </div>
      ))}
    </div>
  );
}


function ConnectionsTab() {
  const { data, error, reload } = useLoad(admin.connections, []);
  const [busy, setBusy] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const rows = data.connections || [];
  const fmt = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const flag = async (r) => { setBusy(r.linkId); try { await admin.flagThread(r.linkId, !r.flagged); reload(); } finally { setBusy(''); } };
  return (
    <div>
      <div className="row between wrap"><div><h2 className="page-h" style={{ fontSize: 22 }}>Connections</h2><div className="small muted" style={{ marginTop: 4 }}>Which client is linked to which practitioner. You see the link and message counts, never the message content.</div></div><span className="badge">{rows.filter((r) => r.status === 'active').length} active</span></div>
      <table className="t" style={{ marginTop: 14 }}>
        <thead><tr><th>Client</th><th>Practitioner</th><th>Type</th><th>Status</th><th>Messages</th><th>Last</th><th>Retention</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={7} className="small muted">No connections yet.</td></tr>}
          {rows.map((r) => (
            <tr key={r.linkId}>
              <td><b style={{ color: 'var(--head)' }}>{r.clientName}</b></td>
              <td>{r.proName}</td>
              <td className="small">{r.profession || '—'}</td>
              <td><span className={`badge ${r.status === 'active' ? 'ok' : r.status === 'requested' ? 'warn' : ''}`}>{r.status}</span></td>
              <td>{r.messages}</td>
              <td className="small muted">{fmt(r.lastAt)}</td>
              <td><button className={`btn-small${r.flagged ? ' btn-primary' : ''}`} disabled={busy === r.linkId} onClick={() => flag(r)}>{r.flagged ? 'Kept permanently' : 'Keep permanently'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="note-box" style={{ marginTop: 14 }}>Deleted messages are purged after 30 days unless you mark a thread "Keep permanently". Marking a thread does not reveal its contents here.</div>
    </div>
  );
}
