// A round avatar: the person's uploaded picture if there is one, otherwise their initial.
export default function Avatar({ name = '', src, size = 'md', className = '' }) {
  const cls = `av ${size === 'lg' ? 'lg' : size === 'sm' ? 'sm' : ''} ${className}`.trim();
  if (src) return <span className={cls} style={{ backgroundImage: `url(${src})`, backgroundSize: 'cover', backgroundPosition: 'center', color: 'transparent' }} aria-hidden="true">{name[0]?.toUpperCase() || '?'}</span>;
  return <span className={cls} aria-hidden="true">{name[0]?.toUpperCase() || '?'}</span>;
}
