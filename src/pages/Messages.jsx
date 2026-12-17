import { useState } from 'react';
import { useLoad, ErrorNote, Spinner, Confirm } from '../components/ui.jsx';
import { fetchInbox, fetchCareThread, acceptRequest, declineRequest, deleteThread, fetchNotice, deleteNotice } from '../lib/api.js';
import Chat from '../components/Chat.jsx';
import Avatar from '../components/Avatar.jsx';
import { SharedProfile } from './Practitioner.jsx';

const fmtTime = (s) => (s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// The Messages hub: care requests, chats and info notices in one place.
export default function Messages({ user, go }) {
  const { data, error, reload } = useLoad(fetchInbox, []);
  const [sel, setSel] = useState(null);
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const threads = data.threads || [];
  const chosen = sel ? threads.find((t) => t.type === sel.type && t.id === sel.id) : threads[0];

  return (
    <div className="page">
      <div className="row between wrap" style={{ gap: 12 }}>
        <div><h2 className="page-h">Messages</h2><div className="small muted" style={{ marginTop: 4 }}>Requests, chats with your care team, and updates from Kairos. Delete a thread to remove it from here.</div></div>
      </div>
      <div className="find-grid" style={{ gridTemplateColumns: '300px 1fr', marginTop: 12 }}>
        <div className="panel pad" style={{ alignSelf: 'start' }}>
          <div className="lbl">Inbox · {threads.length}</div>
          {threads.length === 0 && <div className="small muted" style={{ marginTop: 6 }}>Nothing here yet. Requests, chats and updates will appear in this list.</div>}
          {threads.map((t) => (
            <button key={`${t.type}-${t.id}`} className={`inbox-row${chosen && chosen.type === t.type && chosen.id === t.id ? ' on' : ''}`} onClick={() => setSel({ type: t.type, id: t.id })}>
              {t.type === 'care'
                ? <Avatar name={t.other} src={t.avatar} size="sm" />
                : <span className="av sm notice-av" aria-hidden="true">{t.kind === 'verification' ? '✓' : t.kind === 'plan' ? '◆' : 'i'}</span>}
              <span className="ib-main">
                <b>{t.type === 'care' ? t.other : t.title}</b>
                <small>{t.type === 'care' ? (t.request ? (t.incoming ? 'New request' : 'Request sent') : t.preview) : t.preview}</small>
              </span>
              {t.unread > 0 && <span className="badge warn">{t.request && t.incoming ? 'New' : t.unread}</span>}
            </button>
          ))}
        </div>
        <div>
          {chosen ? (chosen.type === 'care'
            ? <CareThread key={`${chosen.id}`} thread={chosen} onChanged={reload} />
            : <NoticeView key={`n${chosen.id}`} id={chosen.id} onChanged={reload} go={go} />)
            : <div className="panel pad"><div className="small muted">Select a message.</div></div>}
        </div>
      </div>
    </div>
  );
}

function CareThread({ thread, onChanged }) {
  const { data, error, reload } = useLoad(() => fetchCareThread(thread.id), [thread.id]);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState('');
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  const act = async (fn) => { setErr(''); try { await fn(); onChanged(); reload(); } catch (e) { setErr(e.message); } };

  return (
    <div>
      <div className="panel pad">
        <div className="row between wrap" style={{ gap: 10 }}>
          <div className="row gap12">
            <Avatar name={data.other} src={data.avatar} size="lg" />
            <div>
              <div className="row gap8 wrap" style={{ alignItems: 'baseline' }}><div className="card-title" style={{ fontSize: 22 }}>{data.other}</div><span className="badge">{thread.role === 'pro' ? 'Client' : data.proLabel}</span></div>
              <div className="small muted" style={{ marginTop: 2 }}>{data.request ? (data.incoming ? 'Wants to work with you' : 'Waiting for them to accept your request') : data.status === 'ended' ? 'This link has ended' : 'Linked'}</div>
            </div>
          </div>
          <div className="row gap8">
            {data.request && data.incoming && <button className="btn-small btn-primary" onClick={() => act(() => acceptRequest(thread.id))}>Accept</button>}
            {data.request && data.incoming && <button className="btn-small danger" onClick={() => act(() => declineRequest(thread.id))}>Delete</button>}
            {!data.request && <button className="btn-small danger" onClick={() => setConfirm(true)}>Delete</button>}
            {data.request && !data.incoming && <button className="btn-small danger" onClick={() => act(() => declineRequest(thread.id))}>Withdraw</button>}
          </div>
        </div>
        {err && <div className="error-note" style={{ marginTop: 8 }}>{err}</div>}
        {data.request && data.incoming && data.requestMessage && <div className="note-box" style={{ marginTop: 12 }}><b>Their message.</b> {data.requestMessage}</div>}
      </div>

      {data.request && data.incoming && data.shared && (
        <>
          <SharedProfile s={data.shared} />
          <div className="note-box">Accepting confirms you will give guidance within your professional scope. You see only what this person chose to share.</div>
        </>
      )}

      {!data.request && (
        <div className="panel pad">
          <Chat linkId={thread.id} kind={data.kind} canSend={data.canSend} onSeen={onChanged} />
        </div>
      )}

      {confirm && <Confirm danger confirmLabel="Delete" text={`Delete this conversation with ${data.other}? It leaves your Messages and you cannot get the old messages back. The link itself stays active.`} onNo={() => setConfirm(false)} onYes={() => { setConfirm(false); act(() => deleteThread(thread.id)); }} />}
    </div>
  );
}

function NoticeView({ id, onChanged, go }) {
  const { data, error, reload } = useLoad(() => fetchNotice(id), [id]);
  if (!data) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;
  const n = data.notice;
  return (
    <div className="panel pad">
      <div className="row between wrap" style={{ gap: 10 }}>
        <div className="card-title" style={{ fontSize: 20 }}>{n.title}</div>
        <button className="btn-small danger" onClick={async () => { await deleteNotice(id); onChanged(); }}>Delete</button>
      </div>
      <div className="small muted" style={{ marginTop: 2 }}>{fmtTime(n.at)}</div>
      <p style={{ marginTop: 12, lineHeight: 1.6 }}>{n.body}</p>
      {n.kind === 'plan' && go && <div className="row gap8" style={{ marginTop: 10 }}><button className="btn-small btn-primary" onClick={() => go('plan')}>Open the Plan tab</button></div>}
    </div>
  );
}
