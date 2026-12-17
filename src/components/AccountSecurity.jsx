import { useState } from 'react';
import {
  deleteAccount, fetchSecurity, saveSecuritySettings, set2fa, signOutOthers, signOutSession,
  withdrawConsent, API_BASE, getToken, changePassword, fetchAccessLog,
} from '../lib/api.js';
import { ErrorNote, Modal, Spinner, Toggle, useLoad } from './ui.jsx';

const CONSENT_LABEL = { terms: 'Terms of Use', disclaimer: 'Health and wellbeing disclaimer', health_storage: 'Storing my health information', privacy: 'Privacy notice', practitioner_terms: 'Practitioner terms' };
const fmt = (d) => new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

async function downloadExport() {
  const res = await fetch(`${API_BASE}/api/care/export`, { headers: { Authorization: `Bearer ${getToken()}` } });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'kairos-data.json'; a.click();
  URL.revokeObjectURL(url);
}

// Security & privacy for every role. Individuals can turn 2-step off; practitioners and admins cannot.
export default function AccountSecurity({ user, onUser, onOpenCare }) {
  const { data, error, reload, setData } = useLoad(fetchSecurity, []);
  const whoViewed = useLoad(() => (user && (user.role === 'member' || user.role === 'individual') ? fetchAccessLog() : Promise.resolve({ events: [] })), []);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [twoBusy, setTwoBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const required = data.twofaRequired;
  async function toggle2fa(on) {
    setErr(''); setMsg('');
    const password = window.prompt(on ? 'Enter your password to turn on 2-step sign-in:' : 'Enter your password to turn off 2-step sign-in:');
    if (password === null) return;
    setTwoBusy(true);
    try { const r = await set2fa(on, password); onUser?.(r.user); setData({ ...data, twofa: r.user.twofa }); setMsg(on ? '2-step sign-in is on.' : '2-step sign-in is off.'); }
    catch (e) { setErr(e.message); } finally { setTwoBusy(false); }
  }
  async function changePw(e) {
    e.preventDefault(); setErr(''); setMsg('');
    try { await changePassword(pw.current, pw.next); setPw({ current: '', next: '' }); setMsg('Password changed. Other devices were signed out.'); reload(); }
    catch (x) { setErr(x.message); }
  }
  const setting = async (k, v) => { try { const r = await saveSecuritySettings({ [k]: v }); setData({ ...data, settings: r.settings }); } catch (x) { setErr(x.message); } };
  const endSession = async (id) => { try { await signOutSession(id); reload(); } catch (x) { setErr(x.message); } };
  const others = async () => { try { await signOutOthers(); reload(); } catch (x) { setErr(x.message); } };
  const withdraw = async (kind) => { try { await withdrawConsent(kind); reload(); setMsg('Agreement withdrawn. Any practitioner links were ended.'); } catch (x) { setErr(x.message); } };

  const idleMin = data.settings.idleMinutes || (required ? 15 : 30);

  return (
    <div className="care-head-wrap">
      <div className="row between wrap" style={{ gap: 12 }}>
        <div>
          <h2 className="page-h">Security and privacy</h2>
          <div className="small muted" style={{ marginTop: 4 }}>How your account is protected{required ? '. Required settings are marked.' : ', and what you can control.'}</div>
        </div>
        {required ? <span className="badge ok">Protected</span> : !data.twofa && <span className="badge warn">Recommended: turn on 2-step</span>}
      </div>
      {required
        ? <div className="note-box" style={{ marginTop: 10 }}><b>2-step sign-in is required for your role.</b> Every sign-in needs a code as well as your password, because you can see other people's information.</div>
        : !data.twofa && <div className="note-box" style={{ marginTop: 10 }}><b>We recommend turning 2-step sign-in on.</b> A stolen password alone then cannot open your planner, plan or results.</div>}
      {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}
      {msg && <div className="note-box" style={{ marginTop: 10 }}>{msg}</div>}

      <div className="care-grid">
        <div className="col">
          <div className="panel pad">
            <div className="row between"><div className="card-title">2-step sign-in</div>{required ? <span className="row gap8"><span className="small muted">Required</span><Toggle on disabled label="2-step" /></span> : <Toggle on={data.twofa} onChange={toggle2fa} disabled={twoBusy} label="2-step sign-in" />}</div>
            <div className="small muted" style={{ marginTop: 3 }}>After your password, enter a 6-digit code. It works once and expires in 10 minutes.</div>
            <div className="sec-line"><span>Method</span><span className="seg two"><button className="on" type="button">Email code</button><button type="button" disabled>Authenticator app · coming</button></span></div>
            <div className="sec-line"><span>Code goes to</span><b>{data.email} {data.emailVerified && <span className="small muted">· verified</span>}</b></div>
            <div className="sec-line"><span>Backup codes</span><span className="small muted">Create 8 backup codes · coming</span></div>
          </div>

          <div className="panel pad">
            <div className="card-title">Password</div>
            <div className="small muted" style={{ margin: '3px 0 10px' }}>At least 8 characters. Kairos stores only a salted hash.</div>
            <form className="row gap8 wrap" onSubmit={changePw}>
              <label className="field grow"><span>Current</span><input type="password" value={pw.current} onChange={(e) => setPw((x) => ({ ...x, current: e.target.value }))} autoComplete="current-password" /></label>
              <label className="field grow"><span>New</span><input type="password" value={pw.next} onChange={(e) => setPw((x) => ({ ...x, next: e.target.value }))} autoComplete="new-password" /></label>
              <button className="btn-small btn-primary" type="submit" disabled={!pw.current || pw.next.length < 8} style={{ alignSelf: 'flex-end' }}>Change password</button>
            </form>
          </div>

          <div className="panel pad">
            <div className="row between"><div className="card-title">Signed-in devices</div><button className="link-btn" onClick={others}>Sign out everywhere else</button></div>
            {data.sessions.map((s) => (
              <div className="device-row" key={s.id}>
                <div><b>{s.device}</b><small>{s.ip || 'this computer'}</small></div>
                <span className="small muted">{s.current ? 'Now' : fmt(s.lastUsed)}</span>
                {s.current ? <span className="badge ok">This device</span> : <><span className="badge">Active</span><button className="link-btn" onClick={() => endSession(s.id)}>Sign out</button></>}
              </div>
            ))}
          </div>

          <div className="panel pad">
            <div className="card-title">Sign-in protection</div>
            <div className="share-row"><div><b>Email me when a new device signs in</b></div><Toggle on={data.settings.newDeviceEmail} onChange={(v) => setting('newDeviceEmail', v)} label="New device email" /></div>
            <div className="share-row"><div><b>Sign out after {idleMin} minutes without use</b><small>Shorter on shared computers</small></div><Toggle on={idleMin > 0} onChange={(v) => setting('idleMinutes', v ? (required ? 15 : 30) : 0)} label="Idle timeout" /></div>
            <div className="share-row"><div><b>Block sign-in after 5 wrong tries for 15 minutes</b><small>Always on</small></div><Toggle on disabled label="Lockout" /></div>
            <div className="lbl" style={{ marginTop: 10 }}>Recent sign-ins</div>
            {data.events.map((e, i) => (
              <div className="signin-row" key={i}><span className="small muted">{fmt(e.at)}</span><span>{e.device}{e.ip ? ` · ${e.ip}` : ''}</span><span className={`badge ${e.result === 'ok' ? 'ok' : e.result === 'blocked' ? 'bad' : 'warn'}`}>{e.result === 'ok' ? 'Signed in' : e.result === 'blocked' ? 'Blocked' : 'Wrong password'}</span></div>
            ))}
            {!data.events.length && <div className="small muted">No sign-ins recorded yet.</div>}
          </div>
        </div>

        <div className="col">
          <div className="panel pad">
            <div className="card-title">Your data</div>
            <div className="small muted" style={{ margin: '3px 0 10px' }}>{data.practitioner ? 'Client information is never kept on your computer after you sign out.' : 'It is yours. Download it or delete it whenever you like.'}</div>
            <div className="row gap8 wrap">
              <button className="btn-small" onClick={downloadExport}>Download everything (JSON)</button>
            </div>
            <div className="row between" style={{ marginTop: 14 }}>
              <div><b>Delete my account</b><div className="small muted">Removes your data within 30 days. {data.practitioner ? 'Client links end straight away.' : 'Practitioner links end straight away.'}</div></div>
              <button className="btn-small danger" onClick={() => setConfirm('delete')}>Delete</button>
            </div>
          </div>

          <div className="panel pad">
            <div className="card-title">Terms and consents</div>
            {data.consents.map((c) => (
              <div className="consent-line" key={c.kind + c.version}>
                <span>{CONSENT_LABEL[c.kind] || c.kind}</span>
                <span>{c.version ? <b>v{c.version}</b> : ''} {c.agreed ? <span className="small muted">· {c.kind === 'health_storage' ? 'Agreed' : 'accepted'}{c.agreed_at ? ` ${fmtDate(c.agreed_at)}` : ''}</span> : <span className="badge warn">withdrawn</span>}
                  {c.kind === 'health_storage' && c.agreed && <button className="link-btn" style={{ marginLeft: 8 }} onClick={() => withdraw('health_storage')}>withdraw</button>}</span>
              </div>
            ))}
            <div className="small muted" style={{ marginTop: 8 }}>Read the Terms of Use and Privacy notice any time.</div>
          </div>

          {data.adminActions && (
            <div className="panel pad">
              <div className="card-title">Admin actions</div>
              <div className="small muted" style={{ margin: '3px 0 8px' }}>Every admin action is recorded and cannot be edited.</div>
              {data.adminActions.map((a, i) => <div className="signin-row" key={i}><span className="small muted">{fmt(a.at)}</span><span>{a.detail || a.action}</span><span className="badge">{a.action.split('.')[0]}</span></div>)}
              {!data.adminActions.length && <div className="small muted">No actions yet.</div>}
            </div>
          )}
          {data.myAccessLog && (
            <div className="panel pad">
              <div className="card-title">Your access log</div>
              <div className="small muted" style={{ margin: '3px 0 8px' }}>Every time you open a client, it is recorded. Clients see this too.</div>
              {data.myAccessLog.map((a, i) => <div className="signin-row" key={i}><span className="small muted">{fmt(a.at)}</span><span>Opened {a.name} · {a.what}</span><span className="badge">{a.what}</span></div>)}
              {!data.myAccessLog.length && <div className="small muted">No client views yet.</div>}
            </div>
          )}
          {!data.adminActions && !data.myAccessLog && (
            <div className="panel pad">
              <div className="row between"><div className="card-title">Who looked at my data</div>{onOpenCare && <button className="link-btn" onClick={onOpenCare}>Open Care</button>}</div>
              <div className="small muted" style={{ margin: '3px 0 8px' }}>Every view by a practitioner is recorded.</div>
              {(whoViewed.data?.events || []).map((e, i) => <div className="signin-row" key={i}><span className="small muted">{fmt(e.at)}</span><span>{e.proName} · {e.what}</span><span className="badge">{e.what}</span></div>)}
              {!(whoViewed.data?.events || []).length && <div className="small muted">No views yet.</div>}
            </div>
          )}
        </div>
      </div>

      {confirm === 'delete' && (
        <Modal title="Delete your account?" onClose={() => setConfirm(null)}>
          <p className="muted" style={{ lineHeight: 1.5 }}>This removes your account and data. {data.practitioner ? 'Client links end immediately.' : 'Practitioner links end immediately.'} This cannot be undone.</p>
          <div className="row gap8" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button className="btn-small" onClick={() => setConfirm(null)}>Cancel</button>
            <button className="btn-small danger" onClick={async () => { try { await deleteAccount(); window.location.reload(); } catch (x) { setErr(x.message); setConfirm(null); } }}>Delete my account</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
