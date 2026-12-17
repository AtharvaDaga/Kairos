import { useMemo, useState } from 'react';
import { useLoad, ErrorNote, Spinner } from './ui.jsx';
import { fetchDirectory } from '../lib/api.js';
import PractitionerProfile from './PractitionerProfile.jsx';

const firstName = (n = '') => { const parts = String(n).replace(/\.$/, '').split(' ').filter(Boolean); const t = ['Dr', 'Mr', 'Ms', 'Mrs', 'Prof']; return (parts[0] && t.includes(parts[0].replace('.', '')) ? parts[1] : parts[0]) || n; };

const WHO = [['dietitian', 'Dietitian'], ['nutritionist', 'Nutritionist'], ['psychologist', 'Psychologist']];
const SORTS = [['match', 'Best match'], ['rating', 'Rating'], ['success', 'Success'], ['price', 'Price']];

export default function FindPractitioner({ onRequested }) {
  const [kind, setKind] = useState('');
  const [country, setCountry] = useState('');
  const [text, setText] = useState('');
  const [focus, setFocus] = useState('');
  const [lang, setLang] = useState('');
  const [sort, setSort] = useState('match');
  const [open, setOpen] = useState(null);
  const query = `${kind ? `?kind=${kind === 'nutritionist' ? 'dietitian' : kind}` : ''}${country ? `${kind ? '&' : '?'}country=${country}` : ''}`;
  const { data, error, reload } = useLoad(() => fetchDirectory(query), [query]);

  const list = useMemo(() => {
    let l = data?.practitioners || [];
    if (text) l = l.filter((p) => `${p.name} ${(p.specialties || []).join(' ')} ${p.headline}`.toLowerCase().includes(text.toLowerCase()));
    if (focus) l = l.filter((p) => (p.specialties || []).some((s) => s.toLowerCase().includes(focus.toLowerCase())));
    if (lang) l = l.filter((p) => (p.languages || []).includes(lang));
    const by = { rating: (a, b) => (b.rating || 0) - (a.rating || 0), success: (a, b) => (b.success || 0) - (a.success || 0), price: () => 0, match: (a, b) => (b.rating || 0) - (a.rating || 0) };
    return [...l].sort(by[sort]);
  }, [data, text, focus, lang, sort]);

  const allFocus = [...new Set((data?.practitioners || []).flatMap((p) => p.specialties || []))].slice(0, 6);
  const allLang = [...new Set((data?.practitioners || []).flatMap((p) => p.languages || []))].slice(0, 4);

  if (open) return <PractitionerProfile id={open} onBack={() => setOpen(null)} onRequested={() => { setOpen(null); onRequested?.(); }} />;

  return (
    <div>
      <div className="row between wrap" style={{ gap: 12 }}>
        <div><h2 className="page-h">Find a practitioner</h2><div className="small muted" style={{ marginTop: 4 }}>Practitioners checked against the official register of their country.</div></div>
        <div className="seg">{SORTS.map(([id, l]) => <button key={id} className={sort === id ? 'on' : ''} onClick={() => setSort(id)}>{l}</button>)}</div>
      </div>
      <div className="find-grid">
        <div className="find-filters">
          <div className="panel pad">
            <div className="lbl">Search</div>
            <input type="text" placeholder="Name or focus" value={text} onChange={(e) => setText(e.target.value)} style={{ width: '100%' }} />
          </div>
          <div className="panel pad">
            <div className="lbl">Who</div>
            <div className="chip-col">{WHO.map(([id, l]) => <button key={id} className={`chip${kind === id ? ' on' : ''}`} onClick={() => setKind(kind === id ? '' : id)}>{l}</button>)}</div>
          </div>
          <div className="panel pad">
            <div className="lbl">Country</div>
            <div className="chip-col">{[['IN', 'India'], ['AU', 'Australia']].map(([id, l]) => <button key={id} className={`chip${country === id ? ' on' : ''}`} onClick={() => setCountry(country === id ? '' : id)}>{l}</button>)}</div>
          </div>
          {allFocus.length > 0 && <div className="panel pad"><div className="lbl">Focus</div><div className="chip-col">{allFocus.map((f) => <button key={f} className={`chip${focus === f ? ' on' : ''}`} onClick={() => setFocus(focus === f ? '' : f)}>{f}</button>)}</div></div>}
          {allLang.length > 0 && <div className="panel pad"><div className="lbl">Language</div><div className="chip-col">{allLang.map((l) => <button key={l} className={`chip${lang === l ? ' on' : ''}`} onClick={() => setLang(lang === l ? '' : l)}>{l}</button>)}</div></div>}
        </div>
        <div className="find-results">
          {!data ? (error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />) : (
            <>
              <div className="small muted" style={{ marginBottom: 10 }}>{list.length} practitioner{list.length === 1 ? '' : 's'}</div>
              {list.map((p) => (
                <div className="panel pad pro-row" key={p.id}>
                  <div className="av lg">{p.name[0]}</div>
                  <div className="pro-main">
                    <div className="row gap8 wrap" style={{ alignItems: 'baseline' }}>
                      <b className="pro-name">{p.name}</b><span className="badge ok">Verified</span><span className="badge">{p.proLabel}</span>
                    </div>
                    <div className="small muted" style={{ margin: '3px 0 7px' }}>{p.country === 'IN' ? 'India' : p.country === 'AU' ? 'Australia' : p.country} · {(p.languages || []).join(', ')}{p.validTo ? ` · register checked, valid to ${new Date(p.validTo).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}` : ''}</div>
                    <div className="row wrap" style={{ gap: 6 }}>{(p.specialties || []).map((s) => <span key={s} className="chip static">{s}</span>)}</div>
                  </div>
                  <div className="pro-side">
                    <div className="pro-rate">★ <b>{p.rating ?? '–'}</b>{p.reviews ? ` (${p.reviews} reviews)` : ''}</div>
                    {p.success != null && <div className="small muted">Clients' plan success <b>{p.success}%</b></div>}
                    {p.fee && <div className="small muted">{p.fee}</div>}
                    <div className="row gap8" style={{ marginTop: 8 }}>
                      <button className="btn-small" onClick={() => setOpen(p.id)}>View profile</button>
                      <button className="btn-small btn-primary" onClick={() => setOpen(p.id)}>Request</button>
                    </div>
                  </div>
                </div>
              ))}
              {list.length === 0 && <div className="small muted">No practitioners match. Verified practitioners appear here once an admin approves them.</div>}
              <div className="note-box" style={{ marginTop: 14 }}>Ratings come only from people who were linked for at least 4 weeks. Success is the average plan success of the practitioner's clients and appears after 5 clients. Kairos never asks a current client to write a review.</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
