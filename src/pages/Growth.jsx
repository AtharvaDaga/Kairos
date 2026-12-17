import { useState } from 'react';
import { addDemo, clearDemo, fetchGrowth } from '../lib/api.js';
import WeeklyCheckin from '../components/WeeklyCheckin.jsx';
import { DOMAINS, domainLabel, fmtNum } from '../lib/domains.js';
import { Badge, Delta, ErrorNote, Modal, Seg, Spinner, useLoad } from '../components/ui.jsx';
import { LineChart, MiniBars, Radar, Ring, Spark, StackedBars } from '../components/Charts.jsx';
import { addDays } from '../lib/time.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const parse = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dom = (d) => ({ '--c': `var(--${d})`, '--cbg': `var(--${d}-bg)` });

function AreaRow({ a }) {
  const p = Math.round((a.pct ?? 0) * 100);
  return (
    <div className="arow" style={dom(a.domain)}>
      <div className="nm" title={a.name}>{a.name}</div>
      <div className="bar"><i style={{ width: `${p}%` }} /><b /></div>
      <div className="nums">{fmtNum(a.done)} / {fmtNum(a.target)} {a.unit}</div>
      <div className="pc">{p}%</div>
    </div>
  );
}

function Overview({ g, onDomain, go, onLog }) {
  const [shown, setShown] = useState(['life']);
  const toggle = (id) => setShown((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const series = [
    { id: 'life', color: 'var(--acc)', values: g.history.life, bold: true },
    ...DOMAINS.map((d) => ({ id: d.id, color: `var(--${d.id})`, values: g.history.domains[d.id] })),
  ].filter((s) => shown.includes(s.id));
  const rise = g.history.life.filter((v) => v !== null);
  const trend = rise.length > 1 ? Math.round((rise[rise.length - 1] - rise[0]) * 10) / 10 : 0;
  const radarVals = Object.fromEntries(DOMAINS.map((d) => [d.id, g.domains[d.id].score]));

  return (
    <div className="growth-grid">
      <div className="col">
        <div className="top-cards">
          <div className="panel pad row" style={{ gap: 14 }}>
            <Ring value={g.life.score} size={122} stroke={11} />
            <div className="kv" style={{ gap: 7 }}>
              <span>OVERALL SUCCESS</span>
              <Delta v={g.life.delta} unit=" pt" />
              <Badge grade={g.life.grade} />
            </div>
          </div>
          {DOMAINS.map((d) => {
            const x = g.domains[d.id];
            const list = g.areas.filter((a) => a.domain === d.id);
            const ahead = list.filter((a) => (a.pct ?? 0) >= 0.75).length;
            return (
              <button key={d.id} className="panel dcard clickable" style={dom(d.id)} onClick={() => onDomain(d.id)}>
                <div className="dname"><span className="dd" />{d.label.toUpperCase()}</div>
                <div className="row between">
                  <div className="dscore">{x.score === null ? '–' : Math.round(x.score)}</div>
                  <div className="stack-end"><Delta v={x.delta} /><Badge grade={x.grade} /></div>
                </div>
                <Spark values={x.spark} w={170} h={38} color="var(--c)" />
                <div className="small muted">{x.score === null ? 'No data yet' : x.effortOnly ? `Effort ${Math.round(x.effort)} · add a result` : `Effort ${x.effort === null ? '–' : Math.round(x.effort)} · Result ${Math.round(x.result)}`} · {ahead} of {list.length} on target</div>
              </button>
            );
          })}
        </div>

        <div className="panel pad">
          <div className="row between wrap">
            <div>
              <div className="card-title">Growth over 12 weeks</div>
              <div className="small muted" style={{ marginTop: 3 }}>{trend >= 0 ? `Life score is up ${trend} pts` : `Life score is down ${Math.abs(trend)} pts`} over this period.</div>
            </div>
            <div className="row gap8 wrap">
              {[{ id: 'life', label: 'Life', c: 'var(--acc)' }, ...DOMAINS.map((d) => ({ id: d.id, label: d.label, c: `var(--${d.id})` }))].map((s) => (
                <button key={s.id} className={`chip${shown.includes(s.id) ? ' on' : ''}`} onClick={() => toggle(s.id)}><span className="dd" style={{ background: s.c }} /> {s.label}</button>
              ))}
            </div>
          </div>
          <LineChart weeks={g.history.weeks} series={series} />
        </div>

        <div className="panel pad">
          <div className="row between wrap" style={{ marginBottom: 4 }}>
            <div className="card-title">Where your week went</div>
            <div className="small muted">bar = done · tick = weekly target · % = area score</div>
          </div>
          <div className="two-col">
            {[['pro'], ['per', 'spi', 'soc']].map((ds, i) => (
              <div key={i}>
                {ds.map((d) => (
                  <div key={d}>
                    <div className="grouphead" style={dom(d)}><span className="dd" />{domainLabel(d)}<span className="gscore">{g.domains[d].score === null ? '–' : Math.round(g.domains[d].score)}</span></div>
                    {g.areas.filter((a) => a.domain === d).map((a) => <AreaRow key={a.id} a={a} />)}
                    {d === 'pro' && g.pipeline && (
                      <>
                        <div className="arow sub" style={dom('pro')}><div className="nm muted">↳ Applications sent</div><div className="bar"><i style={{ width: `${Math.min(100, (g.applicationsWeek / 5) * 100)}%` }} /><b /></div><div className="nums">{g.applicationsWeek} / 5 sent</div><div className="pc muted">{Math.min(100, Math.round((g.applicationsWeek / 5) * 100))}%</div></div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        {g.heat.length > 0 && (
          <div className="panel pad">
            <div className="row between" style={{ marginBottom: 10 }}>
              <div className="card-title">Daily routines <span className="small muted sans">the small things that add up</span></div>
              <div className="row gap8 small muted"><span className="dd" style={{ background: 'var(--acc)' }} />done <span className="dd" style={{ background: 'var(--acc)', opacity: 0.4, marginLeft: 6 }} />partly</div>
            </div>
            <div className="heat-grid">
              <span />{DAYS.map((d) => <span key={d} className="hd">{d.toUpperCase()}</span>)}
              {g.heat.map((h) => (
                <HeatRow key={h.areaId} h={h} />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="col">
        <Diagnosis g={g} onLog={onLog} go={go} />
        <div className="panel pad alber-card">
          <div className="row gap12">
            <div className="orb"><i /></div>
            <div style={{ flex: 1 }}>
              <div className="card-title" style={{ fontSize: 26 }}>Alber</div>
              <div className="small muted">your focus for next week</div>
            </div>
          </div>
          <p className="review">{g.review}</p>
          {g.focus.slice(0, 3).map((f, i) => (
            <div className="focus-item" key={f.areaId} style={dom(f.domain)}>
              <div className="no">{i + 1}</div>
              <div>
                <div className="row between" style={{ gap: 8 }}>
                  <h4>{f.name}</h4>
                  <button className="chip" style={{ borderColor: 'var(--c)', color: 'var(--c)' }} onClick={() => go('priorities')}>Make it a priority</button>
                </div>
                <p>{f.reason}</p>
              </div>
            </div>
          ))}
          {g.defer.length > 0 && (
            <div className="defer">
              <div className="small muted upper">What I would defer</div>
              <p>You are on target for <b>{g.defer.map((d) => d.name).join(' and ')}</b>, so these can wait if the week gets tight.</p>
            </div>
          )}
          <button className="btn-small btn-primary" style={{ alignSelf: 'flex-start', marginTop: 10 }} onClick={() => go('planner:alber')}>Ask Alber about this</button>
        </div>
        <div className="panel pad">
          <div className="row between"><div className="card-title">Life balance</div><span className="small muted">dashed = goal 75</span></div>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}><Radar values={radarVals} /></div>
        </div>
      </div>
    </div>
  );
}

const KIND = {
  approach: ['Change your approach', 'warn'], time: ['Needs more time', 'warn'], falling: ['Slipping', 'bad'],
  working: ['Working', 'good'], efficient: ['Efficient', 'ok'], close: ['Close', 'ok'], nodata: ['Need more info', 'mute'],
};

/** Effort versus result: what is working, what is not, and what to try. */
function Diagnosis({ g, onLog, d }) {
  const all = (g.diagnosis || []).filter((x) => !d || x.domain === d);
  const missing = all.filter((x) => x.kind === 'log');
  const items = all.filter((x) => x.kind !== 'log').slice(0, d ? 6 : 4);
  return (
    <div className="panel pad">
      <div className="row between wrap" style={{ gap: 8 }}>
        <div><div className="card-title">Is your effort paying off?</div><div className="small muted" style={{ marginTop: 3 }}>Time put in, compared with the result you got</div></div>
        <button className="btn-small btn-primary" onClick={onLog}>{missing.length && !items.length ? 'Log results' : 'Update results'}</button>
      </div>
      {!items.length && (
        <p className="muted small" style={{ marginTop: 12, lineHeight: 1.55 }}>
          {missing.length ? `Nothing to compare yet. Log how ${d ? 'this part of life' : 'the week'} went (marks, how you felt, replies to applications) and Kairos will tell you whether more time or a different approach is the answer.` : 'Everything is on track, or there is not enough to compare yet.'}
        </p>
      )}
      {items.map((x, i) => {
        const [label, tone] = KIND[x.kind] || ['Note', 'mute'];
        return (
          <div className="diag" key={`${x.outcomeId}-${i}`}>
            <div className="row gap8" style={{ flexWrap: 'wrap' }}><span className={`badge ${tone}`}>{label}</span>{x.effort !== null && x.effort !== undefined && <span className="small muted">effort {x.effort}% · result {x.result}%</span>}</div>
            <h4>{x.title}</h4>
            <p>{x.body}</p>
            {x.tips?.length > 0 && <ul>{x.tips.map((t) => <li key={t}>{t}</li>)}</ul>}
          </div>
        );
      })}
      {missing.length > 0 && items.length > 0 && <div className="small muted" style={{ marginTop: 10 }}>{missing.length} more result{missing.length === 1 ? '' : 's'} not logged yet. <button className="link-btn" onClick={onLog}>Log {missing.length === 1 ? 'it' : 'them'}</button></div>}
    </div>
  );
}

/** The results a domain is judged on: the latest value, the goal, and the last 8 weeks. */
function ResultsPanel({ g, d, onLog }) {
  const list = g.outcomes.filter((o) => o.domain === d);
  if (!list.length) return null;
  return (
    <div className="panel pad">
      <div className="row between"><div className="card-title">Results</div><button className="btn-small" onClick={onLog}>Log this week</button></div>
      <div className="small muted" style={{ margin: '3px 0 8px' }}>What you got out of the effort, against your goal</div>
      {list.map((o) => {
        const max = o.kind === 'rating' ? 5 : Math.max(o.target, ...o.history.map((h) => h.value ?? 0), 1);
        const fmt = (v) => (v === null || v === undefined ? '–' : o.kind === 'rating' ? `${fmtNum(v)} / 5` : o.unit === '%' ? `${fmtNum(v)}%` : `${fmtNum(v)}${o.unit ? ` ${o.unit}` : ''}`);
        return (
          <div className="result-line" key={o.id}>
            <div className="row between"><b>{o.name}</b><span className="small"><b>{fmt(o.value)}</b>{o.stale && <span className="muted"> (earlier)</span>}<span className="muted"> · goal {fmt(o.target)}</span></span></div>
            <div className="rbars" aria-hidden="true">
              {o.history.map((h, i) => <i key={i} title={`${h.week}: ${fmt(h.value)}`} style={{ height: `${h.value === null ? 4 : Math.max(8, (h.value / max) * 100)}%`, opacity: h.value === null ? 0.25 : 1, background: h.value !== null && o.score !== null && i === o.history.length - 1 ? 'var(--c)' : 'var(--line2)' }} />)}
              <span className="goal" style={{ bottom: `${Math.min(100, (o.target / max) * 100)}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Rate how each part of the week went. Saves as you go. */
function HeatRow({ h }) {
  return (
    <>
      <div className="hl" style={dom(h.domain)}><span className="dd" />{h.name}</div>
      {h.cells.map((c, i) => <div key={i} className={`heat-c ${c === 'd' ? 'd' : c === 'p' ? 'p' : ''}`} style={dom(h.domain)} />)}
    </>
  );
}

function DomainPage({ g, d, go, onLog }) {
  const x = g.domains[d];
  const list = g.areas.filter((a) => a.domain === d);
  const hrs = list.filter((a) => a.kind === 'hours');
  const doneH = hrs.reduce((n, a) => n + a.done, 0);
  const tgtH = hrs.reduce((n, a) => n + a.target, 0);
  const onTarget = list.filter((a) => (a.pct ?? 0) >= 1).length;
  const pat = g.patterns[d] || g.patterns.all;
  const insights = g.insights.filter((i) => !i.domain || i.domain === d);
  const stackSeries = g.hoursByWeek.series.map((s, k) => ({ ...s, color: s.areaId === 'search' ? 'var(--acc)' : 'var(--pro)' }));

  return (
    <div className="growth-grid" style={dom(d)}>
      <div className="col">
        <div className="panel pad hero-card">
          <Ring value={x.score} size={132} stroke={12} color="var(--c)" />
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="row gap12 wrap"><div className="hero-name">{x.label}</div><Delta v={x.delta} unit=" pts" /><Badge grade={x.grade} /></div>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 4, lineHeight: 1.5 }}>{x.score === null ? 'Nothing logged for this part of life yet.' : x.effortOnly ? `Effort ${Math.round(x.effort)}. No result is logged yet, so this is effort alone. ` : `Success ${Math.round(x.score)} = 40% effort (${x.effort === null ? '–' : Math.round(x.effort)}) + 60% result (${Math.round(x.result)}). `}{x.neglected ? 'Kairos treats this as neglected, so it gets extra weight when ranking your focus.' : `${onTarget} of ${list.length} areas hit target this week.`}</p>
          </div>
          <div className="row" style={{ gap: 26, whiteSpace: 'nowrap' }}>
            {hrs.length > 0 && <div className="kv"><b>{fmtNum(doneH)}<small> / {fmtNum(tgtH)} h</small></b><span>HOURS DONE</span></div>}
            {d === 'pro' && g.pipeline && <div className="kv"><b>{g.applicationsWeek}<small> sent</small></b><span>APPLICATIONS</span></div>}
            <div className="kv"><b>{onTarget}<small> / {list.length}</small></b><span>ON TARGET</span></div>
          </div>
          <div><Spark values={x.spark} w={190} h={64} color="var(--c)" /><div className="small muted" style={{ textAlign: 'center' }}>12-week trend</div></div>
        </div>

        <div className="panel pad">
          <div className="card-title">Area by area · last 8 weeks</div>
          <div className="small muted" style={{ margin: '3px 0 12px' }}>solid bar = target met · faded = missed · dashed line = weekly target</div>
          <div className="mini-grid">
            {list.map((a) => (
              <div className="panel pad mini-card" key={a.id}>
                <div className="row between"><b style={{ fontSize: 13.5 }}>{a.name}</b><Delta v={a.delta} unit={` ${a.unit}`} /></div>
                <div className="row between" style={{ margin: '4px 0 2px' }}>
                  <div><span className="big-num">{fmtNum(a.done)}</span><span className="muted" style={{ fontSize: 12 }}> / {fmtNum(a.target)} {a.unit} · hit {a.hit} of {a.weeksWithData}</span></div>
                  <b style={{ color: 'var(--c)', fontSize: 13 }}>{Math.round((a.pct ?? 0) * 100)}%</b>
                </div>
                <MiniBars hist={a.hist} target={a.target} color="var(--c)" />
              </div>
            ))}
          </div>
        </div>

        {d === 'pro' && stackSeries.length > 0 && (
          <div className="panel pad">
            <div className="row between wrap">
              <div><div className="card-title">Professional hours per week</div><div className="small muted" style={{ marginTop: 3 }}>stacked by area · dashed line = your {Math.round(g.hoursByWeek.target)} h target</div></div>
              <div className="row gap8 wrap small">{stackSeries.map((s, k) => <span key={s.areaId} className="row gap8"><span className="dd" style={{ background: s.color, opacity: 1 - k * 0.17 }} />{s.name}</span>)}</div>
            </div>
            <StackedBars weeks={g.hoursByWeek.weeks} series={stackSeries} target={g.hoursByWeek.target} />
          </div>
        )}
      </div>

      <div className="col">
        <Diagnosis g={g} d={d} onLog={onLog} />
        <ResultsPanel g={g} d={d} onLog={onLog} />
        {d === 'pro' && g.pipeline && (
          <div className="panel pad">
            <div className="row between"><div className="card-title">Job search pipeline</div><span className="small muted">from your tracker</span></div>
            <div style={{ margin: '8px 0 4px' }}>
              {g.pipeline.stages.map((s) => {
                const top = Math.max(1, g.pipeline.stages[0].n);
                return (
                  <div className="funnel-row" key={s.label}>
                    <div>{s.label}</div>
                    <div className="bar" style={{ height: 14 }}><i style={{ width: `${Math.max(2, (s.n / top) * 100)}%` }} /></div>
                    <b className="num">{s.n}</b>
                  </div>
                );
              })}
            </div>
            <div className="small muted" style={{ lineHeight: 1.5 }}>Response rate <b style={{ color: 'var(--head)' }}>{Math.round((g.pipeline.responseRate || 0) * 100)}%</b> across {g.pipeline.rows} applications.</div>
            <button className="btn-small" style={{ marginTop: 8 }} onClick={() => go('trackers')}>Open tracker</button>
          </div>
        )}

        {pat && (
          <div className="panel pad">
            <div className="card-title">When you actually get things done</div>
            <div className="small muted" style={{ margin: '2px 0 10px' }}>share of planned tasks completed, by weekday</div>
            <div className="row" style={{ gap: 7, alignItems: 'flex-end' }}>
              {pat.byDay.map((b) => (
                <div key={b.day} className="dbar">
                  <div className="v" style={{ color: b.pct !== null && b.pct < 50 ? 'var(--bad)' : 'var(--ink)' }}>{b.pct ?? '–'}</div>
                  <div className="track"><div style={{ height: `${b.pct ?? 0}%`, background: b.pct !== null && b.pct < 50 ? 'var(--bad)' : 'var(--c)' }} /></div>
                  <div className="ax-l">{DAYS[b.day]}</div>
                </div>
              ))}
            </div>
            <div className="row between wrap small" style={{ marginTop: 10 }}>
              {['morning', 'afternoon', 'evening'].map((k) => <span key={k}>{k[0].toUpperCase() + k.slice(1)} <b>{pat.tod[k].pct ?? '–'}{pat.tod[k].pct !== null ? '%' : ''}</b></span>)}
            </div>
          </div>
        )}

        <div className="panel pad">
          <div className="row gap12"><div className="orb" style={{ width: 38, height: 38 }}><i /></div><div className="card-title" style={{ fontSize: 22 }}>What Alber noticed</div></div>
          {insights.length === 0 && <p className="muted" style={{ marginTop: 10, fontSize: 12.5 }}>Not enough history yet. A few weeks of check-ins will show patterns here.</p>}
          {insights.map((i, k) => (
            <div className="insight" key={k}><span className={`bar-s ${i.tone}`} /><div><h4>{i.title}</h4><p>{i.body}</p></div></div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Growth({ go, prefs, setPrefs }) {
  const [week, setWeek] = useState(prefs.growthWeek || null);
  const [view, setView] = useState('overview');
  const [busy, setBusy] = useState(false);
  const [logging, setLogging] = useState(false);
  const { data: g, error, loading, reload } = useLoad(() => fetchGrowth(week), [week]);

  const shift = (n) => {
    const base = g ? parse(g.week.id) : new Date();
    const next = iso(addDays(base, n * 7));
    setWeek(next);
  };

  async function demo(on) {
    setBusy(true);
    try { await (on ? addDemo() : clearDemo()); reload(); } catch (e) { alert(e.message); } finally { setBusy(false); }
  }

  if (!g) return error ? <ErrorNote error={error} onRetry={reload} /> : <Spinner />;

  if (!g.hasAnyData) {
    return (
      <div className="panel pad empty-state">
        <div className="card-title" style={{ fontSize: 30 }}>Your Growth page fills in as you plan</div>
        <p className="muted" style={{ maxWidth: 540, lineHeight: 1.6 }}>Kairos scores each week from the tasks you tag with an area and tick off (Done, Partly or Skipped), plus your daily habits. Set your priorities for this week, plan your days, and check in as you go. Or look around with some sample data first.</p>
        <div className="row gap8 wrap" style={{ justifyContent: 'center' }}>
          <button className="btn-small btn-primary" onClick={() => go('priorities')}>Set this week's priorities</button>
          <button className="btn-small" onClick={() => demo(true)} disabled={busy}>{busy ? 'Adding…' : 'Load 12 weeks of sample data'}</button>
        </div>
      </div>
    );
  }

  const label = g.week.title.replace(' of ', ' of ');
  const hasDemo = true;
  return (
    <div className="page growth">
      <div className="row between wrap" style={{ gap: 12 }}>
        <div className="row gap8">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous week">←</button>
          <div className="panel week-pill"><span className="card-title" style={{ fontSize: 20 }}>{g.week.title.split(' of ')[0]}</span> <span className="small muted">&nbsp;{g.week.range}</span></div>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Next week" disabled={g.week.inProgress || g.week.isFuture}>→</button>
          {week && <button className="btn-small" onClick={() => setWeek(null)}>Last full week</button>}
          {g.week.inProgress && <span className="chip">in progress</span>}
        </div>
        <div className="row gap8 wrap"><button className="btn-small btn-primary" onClick={() => setLogging(true)}>Log this week's results</button>
        <Seg value={view} onChange={setView} options={[{ id: 'overview', label: 'Overview' }, ...DOMAINS.map((d) => ({ id: d.id, label: d.label }))]} /></div>
      </div>
      {!g.hasData && <div className="note-box">Nothing was logged for {label}. Use the arrows to go to a week with data, or tick off this week's tasks on the Planner.</div>}
      {loading && <div className="small muted">Updating…</div>}
      {view === 'overview' ? <Overview g={g} onDomain={setView} go={go} onLog={() => setLogging(true)} /> : <DomainPage g={g} d={view} go={go} onLog={() => setLogging(true)} />}
      {logging && <WeeklyCheckin week={g.week} onClose={() => setLogging(false)} onSaved={reload} />}
      {hasDemo && (
        <div className="small muted" style={{ textAlign: 'center' }}>
          Seeing sample data? <button className="link-btn" onClick={() => demo(false)} disabled={busy}>Remove the sample data</button>
        </div>
      )}
    </div>
  );
}
