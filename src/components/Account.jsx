import { useRef, useState } from 'react';
import { changePassword, fetchReminders, saveAvatar, saveReminders, sendReminderNow, setTwofa, updateProfile } from '../lib/api.js';
import { ProfileModal } from './ProfileForm.jsx';
import Avatar from './Avatar.jsx';
import { Modal, Spinner, Toggle, useLoad } from './ui.jsx';

// Read a picture file and shrink it to a small square data URL, so stored avatars stay tiny.
function fileToAvatar(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const size = 256;
      const c = document.createElement('canvas'); c.width = size; c.height = size;
      const ctx = c.getContext('2d');
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That image could not be read.')); };
    img.src = url;
  });
}

const VIS_LABEL = { everyone: 'Everyone', care: 'My care team only', nobody: 'Nobody' };

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hourLabel = (h) => (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);
const zones = () => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ['UTC']; } };

export function ForcePassword({ onDone }) {
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  async function go(e) {
    e.preventDefault();
    if (pw !== pw2) return setErr('The two passwords do not match.');
    try { await changePassword(cur, pw); onDone(); } catch (x) { setErr(x.message); }
  }
  return (
    <Modal title="Choose your own password" onClose={() => {}}>
      <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 12 }}>Your admin gave you a temporary password. Pick a new one that only you know.</p>
      <form className="form-grid" onSubmit={go}>
        <label className="wide">Temporary password<input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" autoFocus /></label>
        <label>New password<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></label>
        <label>Repeat it<input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></label>
        {err && <div className="error-note wide">{err}</div>}
        <div className="wide row" style={{ justifyContent: 'flex-end' }}><button className="btn-small btn-primary" disabled={!cur || pw.length < 8}>Save password</button></div>
      </form>
    </Modal>
  );
}

export default function Account({ user, onClose, onUser, onSignOut, onSecurity }) {
  const rem = useLoad(fetchReminders, []);
  const [p, setP] = useState({ name: user.name, email: user.email, tz: user.tz });
  const [pw, setPw] = useState({ cur: '', next: '' });
  const [msg, setMsg] = useState({});
  const [mailRes, setMailRes] = useState('');
  const [prof, setProf] = useState(false);
  const [tf, setTf] = useState(null); // null | { want: boolean, pw: string }
  const avatarRef = useRef(null);
  const say = (k, v) => setMsg((m) => ({ ...m, [k]: v }));

  async function onAvatar(e) {
    const file = e.target.files?.[0];
    if (file) {
      say('avatar', 'Uploading…');
      try { const data = await fileToAvatar(file); const out = await saveAvatar({ data }); onUser(out.user); say('avatar', 'Picture updated.'); }
      catch (x) { say('avatar', x.message); }
    }
    if (avatarRef.current) avatarRef.current.value = '';
  }
  async function removeAvatar() { try { const out = await saveAvatar({ data: null }); onUser(out.user); say('avatar', 'Picture removed.'); } catch (x) { say('avatar', x.message); } }
  async function setVis(visibility) { try { const out = await saveAvatar({ visibility }); onUser(out.user); } catch (x) { say('avatar', x.message); } }

  async function saveP() {
    try { const out = await updateProfile(p); onUser(out.user); say('profile', 'Saved'); } catch (e) { say('profile', e.message); }
  }
  async function savePw() {
    try { await changePassword(pw.cur, pw.next); setPw({ cur: '', next: '' }); say('pw', 'Password changed. Other devices were signed out.'); } catch (e) { say('pw', e.message); }
  }
  async function setRem(patch) {
    const next = { ...rem.data.settings, ...patch };
    rem.setData({ ...rem.data, settings: next });
    try { await saveReminders(next); } catch (e) { say('rem', e.message); rem.reload(); }
  }
  async function sendNow() {
    say('rem', 'Sending…');
    try { const r = await sendReminderNow(); setMailRes(''); say('rem', r.mode === 'smtp' ? 'Sent. Check your inbox.' : `Email is not connected yet, so it was saved as a web page: ${r.file}`); } catch (e) { say('rem', e.message); }
  }
  async function confirmTwofa() {
    try { const out = await setTwofa(tf.want, tf.pw); onUser(out.user); setTf(null); say('tf', tf.want ? '2-step sign-in is on. You will get a code by email each time you sign in.' : '2-step sign-in is off.'); } catch (e) { say('tf', e.message); }
  }
  const s = rem.data?.settings;
  return (
    <Modal title="Your account" onClose={onClose} wide>
      <div className="two-col" style={{ gap: 26, alignItems: 'start' }}>
        <div>
          <div className="lbl">Profile picture</div>
          <div className="row gap12" style={{ alignItems: 'center', marginBottom: 6 }}>
            <Avatar name={user.name} src={user.avatar} size="lg" />
            <div className="col" style={{ gap: 6 }}>
              <div className="row gap8">
                <input ref={avatarRef} type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={onAvatar} />
                <button className="btn-small" onClick={() => avatarRef.current?.click()}>{user.avatar ? 'Change' : 'Upload'}</button>
                {user.avatar && <button className="btn-small" onClick={removeAvatar}>Remove</button>}
              </div>
              <label className="small muted" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Who can see it
                <select value={user.avatarVis || 'care'} onChange={(e) => setVis(e.target.value)}>{Object.entries(VIS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </label>
            </div>
          </div>
          {msg.avatar && <div className="small muted" style={{ marginBottom: 6 }}>{msg.avatar}</div>}
          <div className="note-box" style={{ marginBottom: 14, fontSize: 12 }}>During this testing phase the Kairos admin can see your picture whatever you choose here.</div>
          <div className="lbl">Profile</div>
          <div className="form-grid">
            <label className="wide">Name<input type="text" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
            <label className="wide"><span>Email {user.role !== 'admin' && (user.emailVerified ? <span className="badge good" style={{ marginLeft: 6, display: 'inline-block' }}>verified</span> : <span className="badge warn" style={{ marginLeft: 6, display: 'inline-block' }}>not verified</span>)}</span><input type="email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} disabled={user.role !== 'admin'} title={user.role !== 'admin' ? 'Your verified address. Ask your admin if it has to change.' : ''} /></label>
            <label className="wide">Time zone<select value={p.tz} onChange={(e) => setP({ ...p, tz: e.target.value })}>{[...new Set([p.tz, ...zones()])].map((z) => <option key={z}>{z}</option>)}</select></label>
            <div className="wide row between"><span className="small muted">{msg.profile}</span><button className="btn-small btn-primary" onClick={saveP}>Save profile</button></div>
          </div>
          <div className="lbl" style={{ marginTop: 18 }}>Diet and exercise</div>
          <div className="row between"><span className="small muted" style={{ maxWidth: 260 }}>What Kairos plans your meals and workouts around.</span><button className="btn-small" onClick={() => setProf(true)}>Edit</button></div>
          {user.twofaAvailable && (
            <>
              <div className="lbl" style={{ marginTop: 18 }}>Sign-in security</div>
              <div className="kvrow"><span>2-step sign-in: a code by email each time you sign in</span><Toggle on={!!user.twofa} onChange={(v) => setTf({ want: v, pw: '' })} label="2-step sign-in" /></div>
              {tf && (
                <div className="note-box" style={{ marginTop: 8 }}>
                  <div className="small" style={{ marginBottom: 6 }}>Type your password to turn 2-step sign-in {tf.want ? 'on' : 'off'}.</div>
                  <div className="row gap8"><input type="password" value={tf.pw} onChange={(e) => setTf({ ...tf, pw: e.target.value })} autoComplete="current-password" autoFocus style={{ flex: 1 }} /><button className="btn-small btn-primary" onClick={confirmTwofa} disabled={!tf.pw}>Confirm</button><button className="btn-small" onClick={() => setTf(null)}>Cancel</button></div>
                </div>
              )}
              {msg.tf && <div className="small muted" style={{ marginTop: 6 }}>{msg.tf}</div>}
            </>
          )}
          <div className="lbl" style={{ marginTop: 18 }}>Change password</div>
          <div className="form-grid">
            <label>Current<input type="password" value={pw.cur} onChange={(e) => setPw({ ...pw, cur: e.target.value })} autoComplete="current-password" /></label>
            <label>New (8+ characters)<input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></label>
            <div className="wide row between"><span className="small muted">{msg.pw}</span><button className="btn-small" onClick={savePw} disabled={!pw.cur || pw.next.length < 8}>Change password</button></div>
          </div>
        </div>
        <div>
          <div className="lbl">Reminders</div>
          {!s ? <Spinner /> : (
            <>
              <div className="kvrow"><span>Sunday-style email asking for your priorities</span><Toggle on={s.weekly} onChange={(v) => setRem({ weekly: v })} label="Weekly email" /></div>
              <div className="kvrow"><span>Send it on</span><span className="row gap8"><select value={s.day} onChange={(e) => setRem({ day: Number(e.target.value) })}>{DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}</select><select value={s.hour} onChange={(e) => setRem({ hour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</select></span></div>
              <div className="kvrow"><span>Popup in the app if priorities are not set</span><Toggle on={s.popup} onChange={(v) => setRem({ popup: v })} label="Popup" /></div>
              <div className="kvrow"><span>Last-chance email on Wednesday evening</span><Toggle on={s.lastChance} onChange={(v) => setRem({ lastChance: v })} label="Last chance" /></div>
              <div className="kvrow"><span>Daily 9 PM "tick your blocks" email</span><Toggle on={s.daily} onChange={(v) => setRem({ daily: v })} label="Daily" /></div>
              <div className="row between" style={{ marginTop: 10 }}><span className="small muted" style={{ maxWidth: 260 }}>{msg.rem || 'Times use your time zone.'}{mailRes}</span><button className="btn-small" onClick={sendNow}>Send me one now</button></div>
            </>
          )}
        </div>
      </div>
      <div className="row between" style={{ marginTop: 18, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        <span className="small muted">Signed in as {user.email}</span>
        <span className="row gap8">
          {onSecurity && <button className="btn-small" onClick={onSecurity}>Security &amp; privacy</button>}
          <button className="btn-small danger" onClick={onSignOut}>Sign out</button>
        </span>
      </div>
      {prof && <ProfileModal onClose={() => setProf(false)} />}
    </Modal>
  );
}
