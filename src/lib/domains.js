export const DOMAINS = [
  { id: 'pro', label: 'Professional' },
  { id: 'per', label: 'Personal' },
  { id: 'spi', label: 'Spiritual' },
  { id: 'soc', label: 'Social' },
];
export const domainLabel = (id) => DOMAINS.find((d) => d.id === id)?.label || id;
export const STATUS = [
  { id: 'planned', label: 'Planned' },
  { id: 'done', label: 'Done' },
  { id: 'partly', label: 'Partly' },
  { id: 'skipped', label: 'Skipped' },
];
export const round = (n, d = 0) => (n === null || n === undefined ? '–' : Number(n).toFixed(d));
export const fmtNum = (n) => (n === null || n === undefined ? '–' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
