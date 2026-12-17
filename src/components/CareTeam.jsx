import { useState } from 'react';
import { useLoad, ErrorNote, Spinner, Toggle, Confirm } from './ui.jsx';
import { fetchCareTeam, fetchAccessLog, endCareLink, setLinkShares } from '../lib/api.js';
import ReviewBox from './ReviewBox.jsx';

const firstName = (n = '') => { const parts = String(n).replace(/\.$/, '').split(' ').filter(Boolean); const t = ['Dr', 'Mr', 'Ms', 'Mrs', 'Prof']; return (parts[0] && t.includes(parts[0].replace('.', '')) ? parts[1] : parts[0]) || n; };

const SHARE_ROWS = [
  ['growth', 'Plan progress and weekly summary'], ['profile', 'Body goals and food preferences'],
  ['hardPeriods', 'Hard-work periods'], ['wellbeing', 'Wellbeing results'],
];
const fmtDate = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fmtTime = (s) => new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function CareTeam({ go, onOpenSecurity }) {
  const { data, error, reload } = useLoad(fetchCareTeam, []);
  const log = useLoad(fetchAccessLog, []);
  const [confirm, setConfirm] = useState(null);
  const [err, setErr] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const toggleShare = async (link, key, v) => { try { await setLinkShares(link.id, { [key]: v }); reload(); } catch (e) { setErr(e.message); } };
  const end = async (id) => { try { await endCareLink(id); setConfirm(null); reload(); } catch (e) { setErr(e.message); } };

  return (
    <div>
      <div className="row between wrap" style={{ gap: 12 }}>
        <div><h2 className="page-h">Care</h2><div className="small muted" style={{ marginTop: 4 }}>The practitioners you work with, what each can see, and who looked at your data.</div></div>
        <button className="btn-small btn-primary" onClick={go}>Find a practitioner</button>
      </div>
      {err && <div className="error-note" style={{ marginTop: 10 }}>{err}</div>}
      <div className="care-grid">
        <div className="col">
          {data.links.length === 0 && <div className="panel pad"><div className="small muted">You have not linked to anyone yet. Find a dietitian or a psychologist to share a chosen part of your data and get a plan.</div></div>}
          {data.links.map((l) => (
            <div className="panel pad" key={l.id}>
              <div className="row between wrap" style={{ gap: 8 }}>
                <div className="row gap12">
                  <div className="av lg">{l.proName[0]}</div>
                  <div>
                    <div className="row gap8 wrap" style={{ alignItems: 'baseline' }}><div className="card-title" style={{ fontSize: 20 }}>{l.proName}</div><span className="badge ok">Verified</span><span className="badge">{l.proLabel}</span></div>
                    <div className="small muted" style={{ marginTop: 2 }}>{l.status === 'active' ? `Linked since ${fmtDate(l.since)}` : `Request sent ${fmtDate(l.since)} · waiting for ${l.kind === 'psychologist' ? 'them' : 'them'} to accept`}</div>
                  </div>
                </div>
                {l.status === 'active' ? <button className="btn-small danger" onClick={() => setConfirm(l)}>End link</button> : <span className="badge warn">Pending</span>}
              </div>
              {l.status === 'active' ? (
                <>
                  <div className="lbl" style={{ marginTop: 14 }}>What {firstName(l.proName)} can see</div>
                  {SHARE_ROWS.filter(([k]) => k !== 'wellbeing' || l.kind === 'psychologist').map(([key, label]) => (
                    <div className="share-row" key={key}><div><b>{label}</b></div><Toggle on={!!l.shares[key]} onChange={(v) => toggleShare(l, key, v)} label={label} /></div>
                  ))}
                  <ReviewBox proId={l.proId} proName={l.proName} />
                </>
              ) : (
                <div className="row gap8" style={{ marginTop: 12 }}>
                  <button className="btn-small danger" onClick={() => setConfirm(l)}>Withdraw</button>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="col">
          <div className="panel pad">
            <div className="row between"><div className="card-title">Who looked at my data</div><button className="link-btn" onClick={onOpenSecurity}>Download the log</button></div>
            <div className="small muted" style={{ margin: '3px 0 8px' }}>Every view by a practitioner is recorded here, and you can end a link any time.</div>
            {log.data?.events?.length ? log.data.events.map((e, i) => (
              <div className="signin-row" key={i}><span className="small muted">{fmtTime(e.at)}</span><span>{e.proName} opened your {e.what}</span><span className="badge">{e.what}</span></div>
            )) : <div className="small muted">No views yet.</div>}
          </div>
          <div className="note-box"><b>Admin sees counts only.</b> The Kairos admin can see that your account exists and whether it is verified. Not your planner, results, trackers, or anything a practitioner sees.</div>
          <div className="note-box">One dietitian or nutritionist and one psychologist at a time. Ending a link stops access straight away. Your practitioner keeps their own notes under their professional rules.</div>
        </div>
      </div>
      {confirm && <Confirm danger confirmLabel={confirm.status === 'active' ? 'End link' : 'Withdraw'} text={confirm.status === 'active' ? `End your link with ${confirm.proName}? They lose access straight away.` : `Withdraw your request to ${confirm.proName}?`} onNo={() => setConfirm(null)} onYes={() => end(confirm.id)} />}
    </div>
  );
}
