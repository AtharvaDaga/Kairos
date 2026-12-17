import { useEffect, useRef, useState } from 'react';

export function Delta({ v, unit = '' }) {
  if (v === null || v === undefined) return null;
  const cls = v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
  return <span className={`delta ${cls}`}>{v > 0 ? '▲' : v < 0 ? '▼' : '–'} {Math.abs(v)}{unit}</span>;
}

export function Badge({ grade }) {
  if (!grade) return null;
  return <span className={`badge ${grade.id}`}>{grade.label}</span>;
}

export function Toggle({ on, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`tgl${on ? ' on' : ''}`} onClick={() => onChange(!on)} />
  );
}

export function Seg({ value, options, onChange, small }) {
  return (
    <div className={`seg${small ? ' small' : ''}`} role="tablist">
      {options.map((o) => (
        <button key={o.id ?? o} type="button" role="tab" aria-selected={value === (o.id ?? o)} className={value === (o.id ?? o) ? 'on' : ''} onClick={() => onChange(o.id ?? o)}>
          {o.label ?? o}
        </button>
      ))}
    </div>
  );
}

export function Chip({ on, onClick, children, color }) {
  return <button type="button" className={`chip${on ? ' on' : ''}`} onClick={onClick} style={color ? { '--c': color } : undefined}>{children}</button>;
}

export function Spinner({ label = 'Loading…' }) {
  return <div className="empty-note">{label}</div>;
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="error-note" role="alert">
      <span>{error.message || String(error)}</span>
      {onRetry && <button className="btn-small" onClick={onRetry}>Try again</button>}
    </div>
  );
}

/** Loads data when `deps` change. Returns { data, error, loading, reload, setData }. */
export function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const tick = useRef(0);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let off = false;
    const t = ++tick.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then((data) => { if (!off && t === tick.current) setState({ data, error: null, loading: false }); })
      .catch((error) => { if (!off && t === tick.current) setState((s) => ({ data: s.data, error, loading: false })); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);
  return { ...state, reload: () => setNonce((n) => n + 1), setData: (data) => setState((s) => ({ ...s, data })) };
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal panel${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between" style={{ marginBottom: 12 }}>
          <div className="card-title">{title}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">&times;</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ text, confirmLabel = 'Confirm', danger, onYes, onNo }) {
  return (
    <Modal title="Are you sure?" onClose={onNo}>
      <p style={{ lineHeight: 1.5, marginBottom: 16 }}>{text}</p>
      <div className="row gap8" style={{ justifyContent: 'flex-end' }}>
        <button className="btn-small" onClick={onNo}>Cancel</button>
        <button className={`btn-small ${danger ? 'danger' : 'btn-primary'}`} onClick={onYes}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}
