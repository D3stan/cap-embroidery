// 24 px, 1.75 stroke, currentColor. Inline SVG strings; fills use var(--surface) for knockouts.
const svg = (body: string, size: number) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;

const PATHS = {
  chev: `<path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  undo: `<path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 010 11H11" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
  redo: `<path d="M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 000 11H13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
  more: `<circle cx="5.5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor"/>`,
  close: `<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>`,
  ok: `<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M8 12.3l2.7 2.7L16.2 9.5" fill="none" stroke="var(--surface)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  bad: `<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M12 7.5v5.5" stroke="var(--surface)" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="16.4" r="1.3" fill="var(--surface)"/>`,
  x: `<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M9 9l6 6M15 9l-6 6" stroke="var(--surface)" stroke-width="2" stroke-linecap="round"/>`,
  check: `<path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  minus: `<path d="M6 12h12" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>`,
  plus: `<path d="M12 6v12M6 12h12" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>`,
  upload: `<path d="M12 15V4m0 0l-4 4m4-4l4 4M5 14v4a2 2 0 002 2h10a2 2 0 002-2v-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
  text: `<path d="M5 6.5V5h14v1.5M12 5v14m-3 0h6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
  logo: `<path d="M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8L8 13.5l-4.3-4 5.8-.7z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/>`,
  colours: `<circle cx="9" cy="9.5" r="5" fill="none" stroke="currentColor" stroke-width="1.75"/><circle cx="15" cy="9.5" r="5" fill="none" stroke="currentColor" stroke-width="1.75"/><circle cx="12" cy="14.8" r="5" fill="none" stroke="currentColor" stroke-width="1.75"/>`,
  layout: `<rect x="3.5" y="6" width="17" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.75"/><path d="M7 12h10M7 12l2-2M7 12l2 2M17 12l-2-2M17 12l-2 2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  checktab: `<path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/><path d="M8.8 12l2.2 2.2 4.2-4.4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
  eye: `<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.75"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.75"/>`,
  wipe: `<rect x="3.5" y="5" width="17" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 3v18" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 7.5a2.5 2.5 0 012.5-2.5h6v14H6a2.5 2.5 0 01-2.5-2.5z" fill="currentColor" opacity=".35"/>`,
  side: `<rect x="3" y="6" width="8" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="13" y="6" width="8" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
  ghost: `<rect x="3.5" y="4.5" width="12" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="8.5" y="9.5" width="12" height="10" rx="2" fill="currentColor" opacity=".35" stroke="currentColor" stroke-width="1.6"/>`,
  lr: `<path d="M9 7l-5 5 5 5M15 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  share: `<path d="M12 3.5v11m0-11L8 7.5m4-4l4 4M6 11H5v9h14v-9h-1" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
  copy: `<rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.75"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" fill="none" stroke="currentColor" stroke-width="1.75"/>`,
  down: `<path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`,
  cube: `<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5M12 12v9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
  dup: `<rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.75"/><path d="M14 11v6M11 14h6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" fill="none" stroke="currentColor" stroke-width="1.75"/>`,
} as const;

export type IconName = keyof typeof PATHS;
export const icon = (name: IconName, size = 24): string => svg(PATHS[name], size);
export const ICON_NAMES = Object.keys(PATHS) as IconName[];
