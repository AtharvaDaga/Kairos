import { useLayoutEffect } from 'react';
import { MoonIcon, SunIcon } from './Icons.jsx';

// Light/dark switch. The current theme and how it is remembered (browser
// storage + the database) are handled by App; this applies it to the whole
// page via <html data-theme="..."> and renders the switch.
export default function ThemeToggle({ theme, onChange }) {
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggle() {
    onChange(theme === 'dark' ? 'light' : 'dark');
  }

  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Dark theme"
      className="theme-toggle"
      onClick={toggle}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
    >
      <span className="theme-track">
        <span className="theme-knob">
          {isDark ? <MoonIcon size={12} /> : <SunIcon size={12} />}
        </span>
      </span>
      <span className="theme-label">{isDark ? 'Dark' : 'Light'}</span>
    </button>
  );
}
