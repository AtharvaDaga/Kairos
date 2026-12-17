import { useEffect, useState } from 'react';
import { authStatus, fetchPolicies, login, loginCode, register, resendVerify, setToken, verifyEmail } from '../lib/api.js';
import { Spark } from '../components/Charts.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';

const ROLES = [
  ['individual', 'Plan my own life'],
  ['dietitian', 'I am a dietitian or nutritionist'],
  ['psychologist', 'I am a psychologist or counsellor'],
];
const REGISTERS = {
  AU: { dietitian: 'Dietitians Australia / AHPRA', psychologist: 'AHPRA (Psychology Board of Australia)' },
  IN: { dietitian: 'Indian Dietetic Association (IDA) / RD', psychologist: 'Rehabilitation Council of India (RCI)' },
};

// The "Terms of Use, in brief" pop-up. Content comes from the server (a published policy version).
function TermsBrief({ policy, privacy, onClose }) {
  const p = policy || { version: '—', effective: '', summary: [] };
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal panel wide" role="dialog" aria-modal="true" aria-label="Terms of Use in brief">
        <div className="row between">
          <div className="login-title" style={{ fontSize: 26 }}>Terms of Use, in brief</div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="small muted" style={{ marginTop: 4 }}>Version {p.version}{p.effective ? ` · updated ${new Date(p.effective).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''} · a plain summary. The full text is what you accept.</div>
        <div className="terms-brief">
          {p.summary.map((s, i) => (<div key={i} className="terms-item"><b>{s.head}</b><p>{s.body}</p></div>))}
        </div>
        <div className="row between" style={{ marginTop: 14 }}>
          <span className="small muted">Read the full {policy ? <b>Terms</b> : 'Terms'}{privacy ? <> · <b>Privacy notice</b></> : ''}</span>
          <button className="btn-small btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

const FEATURES = [
  ['Weekly priorities that shape the whole week', 'Pick what matters on Sunday. Everything else follows.'],
  ['A growth score for every part of life', 'Professional, Personal, Spiritual and Social, in graphs and numbers.'],
  ['Alber plans around your schedule', 'Meals, workouts, applications and networking, fitted to your free time.'],
];

export default function Login({ theme, onTheme, onSignedIn }) {
  const [mode, setMode] = useState('signin');
  const [status, setStatus] = useState(null);
  const [f, setF] = useState({ name: '', email: '', login: '', password: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [help, setHelp] = useState(false);
  const [step, setStep] = useState({ id: 'form' }); // form | verify | code
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [role, setRole] = useState('individual');
  const [reg, setReg] = useState({ country: 'AU', register: '', regNumber: '' });
  const [consent, setConsent] = useState({ terms: false, health_storage: false });
  const [policies, setPolicies] = useState(null);
  const [showTerms, setShowTerms] = useState(false);

  useEffect(() => { fetchPolicies().then(setPolicies).catch(() => {}); }, []);

  // The activation link in the email opens Kairos with ?verify=...
  useEffect(() => {
    const u = new URL(window.location.href);
    const token = u.searchParams.get('verify');
    if (!token) return;
    u.searchParams.delete('verify');
    window.history.replaceState({}, '', u.pathname + u.search + u.hash);
    setBusy(true);
    verifyEmail({ token }).then((out) => { setToken(out.token, true); onSignedIn(out.user, false); }).catch((e) => setError(e.message)).finally(() => setBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    authStatus().then((s) => {
      setStatus(s);
      if (!s.hasUsers) setMode('create');
    }).catch((e) => setError(e.message));
  }, []);

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const first = status && !status.hasUsers;
  const canCreate = !status || status.allowSignup;

  function afterAuth(out) {
    if (out.needsVerify) { setStep({ id: 'verify', email: out.email, outbox: out.outbox }); setCode(''); setNote(''); return; }
    if (out.needs2fa) { setStep({ id: 'code', challenge: out.challenge, email: out.email, outbox: out.outbox }); setCode(''); setNote(''); return; }
    setToken(out.token, remember);
    onSignedIn(out.user, out.first);
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (mode === 'create') {
      if (f.password !== f.confirm) return setError('The two passwords do not match.');
    }
    setBusy(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const v = policies || {};
      const consents = [
        { kind: 'terms', version: v.terms?.version || '', agreed: consent.terms },
        { kind: 'disclaimer', version: v.terms?.version || '', agreed: consent.terms },
        { kind: 'health_storage', version: v.privacy?.version || '', agreed: consent.health_storage },
        { kind: 'privacy', version: v.privacy?.version || '', agreed: consent.health_storage },
      ];
      const out = mode === 'signin'
        ? await login(f.login.trim(), f.password, remember)
        : await register({
          name: f.name, email: f.email, password: f.password, tz, remember, role, consents,
          practitioner: role === 'individual' ? null : { profession: role === 'dietitian' ? 'dietitian' : 'psychologist', country: reg.country, register: reg.register || (REGISTERS[reg.country]?.[role] || ''), regNumber: reg.regNumber, regName: f.name },
        });
      afterAuth(out);
    } catch (err) {
      if (err.message.includes('confirm your email')) setStep({ id: 'verify', email: f.login.includes('@') ? f.login.trim() : '', outbox: true });
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const out = step.id === 'verify'
        ? await verifyEmail({ email: step.email, code: code.trim(), remember })
        : await loginCode({ challenge: step.challenge, code: code.trim(), remember });
      setToken(out.token, remember);
      onSignedIn(out.user, false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(''); setNote('');
    try {
      if (step.id === 'verify') { await resendVerify(step.email); setNote('A new email is on its way.'); }
      else {
        const out = await login(f.login.trim(), f.password, remember);
        if (out.needs2fa) { setStep({ id: 'code', challenge: out.challenge, email: out.email, outbox: out.outbox }); setNote('A new code is on its way.'); }
      }
    } catch (err) { setError(err.message); }
  }
  const back = () => { setStep({ id: 'form' }); setError(''); setNote(''); setCode(''); };

  return (
    <div className="login">
      <section className="login-hero" aria-label="About Kairos">
        <div className="row gap12">
          <div className="logo hero-logo"><span /></div>
          <div className="login-brand">Kairos</div>
        </div>
        <div>
          <h1 className="login-h">Plan the week.<br />Grow in every<br />part of life.</h1>
          <p className="login-p">One calm place for your schedule, your habits and your goals, with a coach who actually reads your calendar.</p>
        </div>
        <div className="login-feats">
          {FEATURES.map(([t, d]) => (
            <div key={t} className="login-feat"><span className="tick">✓</span><div><b>{t}</b><span>{d}</span></div></div>
          ))}
        </div>
        <div className="login-preview">
          <div className="big">61</div>
          <div><small>LIFE SCORE · SAMPLE</small><span>▲ 1 point this week</span></div>
          <Spark values={[47, 46, 49, 52, 54, 46, 52, 49, 50, 52, 55, 61]} w={120} h={38} color="#ffffff" />
        </div>
      </section>

      <section className="login-card-wrap">
        <div className="login-theme"><ThemeToggle theme={theme} onChange={onTheme} /></div>
        {step.id !== 'form' ? (
          <form className="panel login-card" onSubmit={submitCode} noValidate>
            <div className="login-title">{step.id === 'verify' ? 'Check your email' : 'Enter your sign-in code'}</div>
            <p className="muted" style={{ marginTop: 6, fontSize: 13, lineHeight: 1.55 }}>
              {step.id === 'verify'
                ? <>We sent an activation link and a 6-digit code to <b>{step.email || 'your email address'}</b>. Press the link in the email, or type the code here.</>
                : <>We sent a 6-digit code to <b>{step.email}</b>. It works once and expires in 10 minutes.</>}
            </p>
            {step.outbox && (
              <div className="note-box" style={{ marginTop: 14 }}>
                <b>Email is not connected on this computer yet,</b> so no real email was sent. {step.id === 'verify' ? 'Ask your admin to mark your account as verified (Admin tab, Users), or to connect email so codes can be sent.' : 'Ask your admin to connect email in the Admin tab, or turn 2-step sign-in off from Your account.'}
              </div>
            )}
            <label className="lbl" htmlFor="l-code" style={{ marginTop: 18 }}>6-digit code</label>
            <input id="l-code" className="input code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9 ]/g, ''))} autoFocus placeholder="000000" />
            {error && <div className="error-note" role="alert" style={{ marginTop: 12 }}>{error}</div>}
            {note && <div className="note-box" style={{ marginTop: 12 }}>{note}</div>}
            <button className="btn" type="submit" disabled={busy || code.replace(/\s/g, '').length < 6} style={{ marginTop: 16 }}>{busy ? 'One moment…' : step.id === 'verify' ? 'Activate and sign in' : 'Sign in'}</button>
            <div className="row between" style={{ marginTop: 14, fontSize: 12.5 }}>
              <button type="button" className="link-btn" onClick={resend}>Send a new {step.id === 'verify' ? 'email' : 'code'}</button>
              <button type="button" className="link-btn" onClick={back}>Back</button>
            </div>
          </form>
        ) : (
        <form className="panel login-card" onSubmit={submit} noValidate>
            <div className="login-title">{first ? 'Set up Kairos' : mode === 'signin' ? 'Welcome back' : 'Create your account'}</div>
            <p className="muted" style={{ marginTop: 6, fontSize: 13, lineHeight: 1.5 }}>
              {first ? 'The first account becomes the admin. You can add other people later.' : 'Sign in to your own planner. Each person has their own data.'}
            </p>
  
            {!first && (
              <div className="seg full" style={{ margin: '20px 0 8px' }}>
                <button type="button" className={mode === 'signin' ? 'on' : ''} onClick={() => { setMode('signin'); setError(''); }}>Sign in</button>
                <button type="button" className={mode === 'create' ? 'on' : ''} onClick={() => { setMode('create'); setError(''); }} disabled={!canCreate} title={canCreate ? '' : 'Sign-up is closed'}>Create account</button>
              </div>
            )}
  
            {mode === 'create' ? (
              <>
                <label className="lbl" htmlFor="l-name">Your name</label>
                <input id="l-name" className="input" type="text" autoComplete="name" value={f.name} onChange={set('name')} required />
                <label className="lbl" htmlFor="l-email" style={{ marginTop: 14 }}>Email</label>
                <input id="l-email" className="input" type="email" autoComplete="email" value={f.email} onChange={set('email')} required />
                {!first && (
                  <>
                    <div className="lbl" style={{ marginTop: 16 }}>What brings you here?</div>
                    <div className="role-pick">
                      {ROLES.map(([id, label]) => (
                        <button type="button" key={id} className={`role-opt${role === id ? ' on' : ''}`} aria-pressed={role === id} onClick={() => setRole(id)}>
                          <span className="radio" aria-hidden />{label}
                        </button>
                      ))}
                    </div>
                    <div className="small muted" style={{ marginTop: 6 }}>Practitioners are checked against an official register before client pages unlock.</div>
                    {role !== 'individual' && (
                      <div className="reg-fields">
                        <label className="lbl" htmlFor="l-country" style={{ marginTop: 12 }}>Where are you registered?</label>
                        <select id="l-country" className="input" value={reg.country} onChange={(e) => setReg((r) => ({ ...r, country: e.target.value, register: '' }))}>
                          <option value="AU">Australia</option>
                          <option value="IN">India</option>
                        </select>
                        <label className="lbl" htmlFor="l-reg" style={{ marginTop: 12 }}>Registration body</label>
                        <input id="l-reg" className="input" type="text" value={reg.register} placeholder={REGISTERS[reg.country]?.[role] || ''} onChange={(e) => setReg((r) => ({ ...r, register: e.target.value }))} />
                        <label className="lbl" htmlFor="l-regno" style={{ marginTop: 12 }}>Registration number</label>
                        <input id="l-regno" className="input" type="text" value={reg.regNumber} onChange={(e) => setReg((r) => ({ ...r, regNumber: e.target.value }))} />
                      </div>
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                <label className="lbl" htmlFor="l-login" style={{ marginTop: 14 }}>Email or username</label>
                <input id="l-login" className="input" type="text" autoComplete="username" value={f.login} onChange={set('login')} autoFocus required />
              </>
            )}
  
            <label className="lbl" htmlFor="l-pw" style={{ marginTop: 14 }}>Password</label>
            <div className="input-wrap">
              <input id="l-pw" className="input" type={show ? 'text' : 'password'} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={f.password} onChange={set('password')} required />
              <button type="button" className="link-btn" onClick={() => setShow((s) => !s)}>{show ? 'Hide' : 'Show'}</button>
            </div>
            {mode === 'create' && (
              <>
                <label className="lbl" htmlFor="l-pw2" style={{ marginTop: 14 }}>Confirm password <span className="muted" style={{ textTransform: 'none', letterSpacing: 0 }}>(at least 8 characters)</span></label>
                <input id="l-pw2" className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={f.confirm} onChange={set('confirm')} required />
              </>
            )}
  
            <div className="row between" style={{ margin: '14px 0 18px', fontSize: 12.5 }}>
              <label className="row gap8" style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Keep me signed in on this computer
              </label>
              {mode === 'signin' && <button type="button" className="link-btn" onClick={() => setHelp((h) => !h)}>Forgot password?</button>}
            </div>
            {help && <div className="note-box" style={{ marginBottom: 14 }}>Ask your admin to reset it from the Admin tab. If you are the admin, run <code>npm run reset-password -- you@example.com "new password"</code> in the project folder.</div>}
            {mode === 'create' && !first && (
              <div className="consents">
                <label className="consent-row">
                  <input type="checkbox" checked={consent.terms} onChange={(e) => setConsent((c) => ({ ...c, terms: e.target.checked }))} />
                  <span>I accept the <button type="button" className="link-btn" onClick={() => setShowTerms(true)}>Terms of Use</button> and the health and wellbeing disclaimer</span>
                </label>
                <label className="consent-row">
                  <input type="checkbox" checked={consent.health_storage} onChange={(e) => setConsent((c) => ({ ...c, health_storage: e.target.checked }))} />
                  <span>I agree to Kairos storing my health information (<button type="button" className="link-btn" onClick={() => setShowTerms(true)}>Privacy notice</button>)</span>
                </label>
              </div>
            )}
            {error && <div className="error-note" role="alert">{error}</div>}

            <button className="btn" type="submit" disabled={busy || (!status && !error) || (mode === 'create' && !first && (!consent.terms || !consent.health_storage))}>{busy ? 'One moment…' : mode === 'signin' ? 'Sign in' : first ? 'Create admin account' : 'Create account'}</button>
            {!first && (
              <div className="small muted" style={{ textAlign: 'center', marginTop: 12 }}>
                {mode === 'create' ? 'By continuing you accept the ' : ''}<button type="button" className="link-btn" onClick={() => setShowTerms(true)}>Terms of Use</button> {mode === 'create' ? 'and' : '·'} <button type="button" className="link-btn" onClick={() => setShowTerms(true)}>Privacy notice</button>{mode === 'create' ? '.' : ''}
              </div>
            )}

            <div className="note-box" style={{ marginTop: 22 }}>
              <b>Private by design.</b> Your data stays in the Postgres database on this computer. Passwords are stored hashed, never as plain text. Admins can reset a password but cannot read it.
            </div>
          </form>
        )}
      </section>
      {showTerms && <TermsBrief policy={policies?.terms} privacy={policies?.privacy} onClose={() => setShowTerms(false)} />}
    </div>
  );
}
