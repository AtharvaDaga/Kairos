import { DOMAINS } from '../lib/domains.js';

const col = (d) => `var(--${d})`;

export function Ring({ value, size = 120, stroke = 11, color = 'var(--acc)', sub = 'of 100' }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = value === null || value === undefined ? 0 : Math.max(0, Math.min(100, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Score ${value ?? 'none'}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${(c * v) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x={size / 2} y={size / 2 + size * 0.08} textAnchor="middle" className="ringnum" fontSize={size * 0.32}>{value === null || value === undefined ? '–' : Math.round(value)}</text>
      <text x={size / 2} y={size / 2 + size * 0.24} textAnchor="middle" className="ringsub" fontSize={size * 0.085}>{sub}</text>
    </svg>
  );
}

export function Spark({ values, w = 170, h = 38, color = 'var(--acc)' }) {
  const pts = (values || []).map((v, i) => [i, v]).filter(([, v]) => v !== null && v !== undefined);
  if (pts.length < 2) return <svg width={w} height={h} />;
  const n = values.length - 1;
  const lo = Math.min(...pts.map((p) => p[1]), 0);
  const hi = Math.max(...pts.map((p) => p[1]), 100);
  const X = (i) => 3 + (i / n) * (w - 6);
  const Y = (v) => h - 4 - ((v - lo) / (hi - lo || 1)) * (h - 8);
  const d = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={`${d} L${X(last[0])} ${h} L${X(pts[0][0])} ${h} Z`} fill={color} opacity=".1" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={X(last[0])} cy={Y(last[1])} r="3.2" fill={color} />
    </svg>
  );
}

export function LineChart({ weeks, series, w = 960, h = 250, goal = 75 }) {
  const L = 34, R = 56, T = 12, B = 24;
  const iw = w - L - R, ih = h - T - B, n = weeks.length;
  const X = (i) => L + (n <= 1 ? 0 : (i / (n - 1)) * iw);
  const Y = (v) => T + (1 - v / 100) * ih;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxHeight: h }} role="img" aria-label="Score history">
      {[0, 25, 50, 75, 100].map((v) => (
        <g key={v}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} stroke="var(--line)" /><text x={L - 8} y={Y(v) + 4} textAnchor="end" className="ax">{v}</text></g>
      ))}
      <line x1={L} x2={w - R} y1={Y(goal)} y2={Y(goal)} stroke="var(--ink)" strokeDasharray="5 4" opacity=".3" />
      {weeks.map((wk, i) => <text key={wk + i} x={X(i)} y={h - 6} textAnchor="middle" className="ax">{wk}</text>)}
      {series.map((s) => {
        const segs = [];
        let cur = [];
        s.values.forEach((v, i) => { if (v === null || v === undefined) { if (cur.length) segs.push(cur); cur = []; } else cur.push([i, v]); });
        if (cur.length) segs.push(cur);
        const last = [...s.values].reverse().findIndex((v) => v !== null && v !== undefined);
        const li = last < 0 ? -1 : s.values.length - 1 - last;
        return (
          <g key={s.id}>
            {segs.map((seg, k) => <path key={k} d={seg.map(([i, v], j) => `${j ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ')} fill="none" stroke={s.color} strokeWidth={s.bold ? 3 : 2} strokeLinejoin="round" strokeLinecap="round" opacity={s.bold ? 1 : 0.85} />)}
            {li >= 0 && <><circle cx={X(li)} cy={Y(s.values[li])} r={s.bold ? 4.5 : 3.5} fill={s.color} /><text x={X(li) + 9} y={Y(s.values[li]) + 4} className="endlbl" fill={s.color}>{Math.round(s.values[li])}</text></>}
          </g>
        );
      })}
    </svg>
  );
}

export function Radar({ values, goal = 75, size = 210 }) {
  const c = size / 2, R = size / 2 - 38;
  const pt = (i, v) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 4; return [c + Math.cos(a) * R * (v / 100), c + Math.sin(a) * R * (v / 100)]; };
  const poly = (fn) => DOMAINS.map((d, i) => pt(i, fn(d)).join(',')).join(' ');
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Life balance">
      {[25, 50, 75, 100].map((g) => <polygon key={g} points={poly(() => g)} fill="none" stroke="var(--line)" />)}
      <polygon points={poly(() => goal)} fill="none" stroke="var(--ink)" strokeDasharray="4 3" opacity=".35" />
      <polygon points={poly((d) => values[d.id] ?? 0)} fill="var(--acc)" fillOpacity=".18" stroke="var(--acc)" strokeWidth="2" />
      {DOMAINS.map((d, i) => {
        const [x, y] = pt(i, 118);
        return <text key={d.id} x={x} y={y + 4} textAnchor="middle" className="rlbl">{d.label} {values[d.id] === null || values[d.id] === undefined ? '' : Math.round(values[d.id])}</text>;
      })}
    </svg>
  );
}

export function MiniBars({ hist, target, color, w = 262, h = 86 }) {
  const n = hist.length;
  const hi = Math.max(...hist.map((x) => x.done), target, 1) * 1.15;
  const bw = (w - 20) / n;
  const ty = h - 14 - (target / hi) * (h - 24);
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} style={{ maxWidth: w }} aria-hidden="true">
      <line x1="0" x2={w} y1={ty} y2={ty} stroke="var(--ink)" strokeDasharray="3 3" opacity=".35" />
      {hist.map((x, i) => {
        const bh = (x.done / hi) * (h - 24);
        const met = x.done >= target * 0.999;
        return (
          <g key={i}>
            <rect x={10 + i * bw + 3} y={h - 14 - bh} width={bw - 6} height={Math.max(bh, 0)} rx="4" fill={color} opacity={met ? 1 : 0.4} stroke={i === n - 1 ? 'var(--head)' : 'none'} strokeWidth="1.5" />
            <text x={10 + i * bw + bw / 2} y={h - 2} textAnchor="middle" className="ax" style={{ fontSize: 9.5 }}>{x.week.replace('W', '')}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function StackedBars({ weeks, series, target, w = 960, h = 190 }) {
  const L = 34, R = 16, T = 10, B = 22;
  const iw = w - L - R, ih = h - T - B, n = weeks.length, bw = iw / n;
  const totals = weeks.map((_, i) => series.reduce((s, x) => s + (x.values[i] || 0), 0));
  const hi = Math.max(...totals, target || 0, 10) * 1.1;
  const Y = (v) => T + (1 - v / hi) * ih;
  const step = hi > 80 ? 40 : 20;
  const ticks = []; for (let v = 0; v <= hi; v += step) ticks.push(v);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxHeight: h }} role="img" aria-label="Hours per week">
      {ticks.map((v) => <g key={v}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} stroke="var(--line)" /><text x={L - 8} y={Y(v) + 4} textAnchor="end" className="ax">{v}</text></g>)}
      {weeks.map((wk, i) => {
        let base = 0;
        return (
          <g key={wk + i}>
            {series.map((s, k) => {
              const v = s.values[i] || 0; const y0 = Y(base); base += v;
              return v > 0 ? <rect key={s.areaId} x={L + i * bw + bw * 0.2} y={Y(base)} width={bw * 0.6} height={Math.max(y0 - Y(base), 0)} rx="3" fill={s.color || 'var(--pro)'} opacity={1 - k * 0.17} /> : null;
            })}
            <text x={L + i * bw + bw / 2} y={h - 6} textAnchor="middle" className="ax">{wk}</text>
          </g>
        );
      })}
      {target ? <><line x1={L} x2={w - R} y1={Y(target)} y2={Y(target)} stroke="var(--ink)" strokeDasharray="5 4" opacity=".45" /><text x={w - R} y={Y(target) - 5} textAnchor="end" className="ax" style={{ fontWeight: 600 }}>target {Math.round(target)} h</text></> : null}
    </svg>
  );
}

export function Donut({ weights, size = 128, stroke = 20 }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg width={size} height={size} aria-hidden="true">
      {DOMAINS.map((d) => {
        const ln = c * (weights[d.id] || 0); const el = (
          <circle key={d.id} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col(d.id)} strokeWidth={stroke} strokeDasharray={`${Math.max(ln - 3, 0)} ${c - Math.max(ln - 3, 0)}`} strokeDashoffset={-off} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        ); off += ln; return el;
      })}
      <text x={size / 2} y={size / 2 + 8} textAnchor="middle" className="ringnum" fontSize="28">100</text>
    </svg>
  );
}
