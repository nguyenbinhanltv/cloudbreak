/** Line icons on a 24 unit grid, drawn with the current text colour. */
const wrap = (body: string, cls = ''): string =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square">${body}</svg>`;

export const ICONS = {
  back: wrap('<path d="M20 12H5M11 5.5 4.5 12l6.5 6.5"/>'),
  pause: wrap('<path d="M8.5 5v14M15.5 5v14" stroke-width="3" stroke-linecap="butt"/>'),
  left: wrap('<path d="M15.5 4.5 8 12l7.5 7.5" stroke-width="2.4"/>'),
  right: wrap('<path d="M8.5 4.5 16 12l-7.5 7.5" stroke-width="2.4"/>'),
  uturn: wrap('<path d="M7 21V9.5a5 5 0 0 1 10 0V15M12.8 11.4 17 15.6l4.2-4.2" stroke-width="2.4"/>'),
  reset: wrap('<path d="M5 12a7 7 0 1 1 2.6 5.4M5 5.5V12h6.5" stroke-width="2.4"/>'),
  rotate: `<svg class="icon rotate" viewBox="0 0 96 96" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3">
    <g class="rotate-phone"><rect x="32" y="14" width="32" height="60" rx="5"/><path d="M44 67h8"/></g>
    <path d="M78 58a32 32 0 0 1-22 26M56 76v8.5h8.5"/></svg>`,
  widen: `<svg class="icon" viewBox="0 0 96 96" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3">
    <rect x="32" y="20" width="32" height="56" rx="3"/><path d="M32 30h32M22 48H5M12 40.5 4.5 48l7.5 7.5M74 48h17M84 40.5l7.5 7.5-7.5 7.5"/></svg>`,
} as const;
