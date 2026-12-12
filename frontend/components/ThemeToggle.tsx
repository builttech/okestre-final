'use client';

// Sun and moon glyphs from Feather Icons
// (https://github.com/feathericons/feather)
// Copyright (c) 2013-2023 Cole Bemis — MIT License.
// The full MIT permission notice is reproduced in the Revyme NOTICE file.

/** @label "Theme Toggle" */
/** @comment "Sun/moon button wired to next-themes. Toggles light↔dark on click." */
/** @defaultWidth 600 */
/** @defaultHeight 400 */
import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { withResponsiveProps } from '@revyme/runtime';
function ThemeToggle({
  size = 20,
  color = 'currentColor',
  background = 'transparent',
  borderRadius = 8,
  ...props
}) {
  const [mounted, setMounted] = useState(false);
  const {
    resolvedTheme,
    setTheme
  } = useTheme();
  // Avoid SSR/CSR mismatch — only render the resolved theme after mount.
  useEffect(() => {
    setMounted(true);
  }, []);
  const isDark = mounted && resolvedTheme === 'dark';
  const handleClick = () => setTheme(isDark ? 'light' : 'dark');
  return <button type="button" data-id={props['data-id']} data-name={props['data-name']} onClick={handleClick} aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} style={{
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    background,
    borderRadius,
    border: 'none',
    color,
    cursor: 'pointer',
    ...props.style
  }}>
      {isDark ? <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="5" />
          <line x1="12" y1="1" x2="12" y2="3" />
          <line x1="12" y1="21" x2="12" y2="23" />
          <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
          <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
          <line x1="1" y1="12" x2="3" y2="12" />
          <line x1="21" y1="12" x2="23" y2="12" />
          <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
          <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
        </svg> : <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>}
    </button>;
}
export default withResponsiveProps(ThemeToggle);
