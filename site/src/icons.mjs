// Monochrome stroke SVG icon system (currentColor) for unified styling across
// the landing page and embedded /wiki/ documentation.

const ICON_PATHS = {
  'usb': '<rect x="6" y="3" width="12" height="5" rx="1"/><path d="M9 3V1m6 2V1M5 8h14v9a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8z"/><path d="M12 11v6m-2-4 2-2 2 2"/>',
  'shield-check': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  'shield': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  'globe': '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  'heart': '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  'navigation': '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  'palette': '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.5-.72 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c3.31 0 6-2.69 6-6 0-4.96-4.49-9-10-9z"/>',
  'gauge': '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  'monitor': '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  'sliders': '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  'gamepad': '<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4m-2-2v4"/><circle cx="15" cy="11" r="1" fill="currentColor"/><circle cx="17" cy="13" r="1" fill="currentColor"/>',
  'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  'book': '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  'home': '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  'check-circle': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  'x-circle': '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
  'alert-triangle': '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  'info': '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  'rocket': '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  'cpu': '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3m6-3v3M9 20v3m6-3v3M20 9h3m-3 6h3M1 9h3m-3 6h3"/>',
  'wrench': '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  'layers': '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  'film': '<rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/>',
  'fuel': '<path d="M3 22V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/><path d="M15 10h2a2 2 0 0 1 2 2v4a2 2 0 0 0 4 0V9l-3-3"/><path d="M3 22h12"/><path d="M7 8h4v4H7z"/>',
  'hand': '<path d="M18 11V6a2 2 0 0 0-4 0v4"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.5L3.3 16a2 2 0 0 1 3-2.6L8 15"/>',
  'image': '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  'smartphone': '<rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
  'wifi': '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
  'plug': '<path d="M12 22v-5"/><path d="M9 8V2m6 6V2"/><path d="M7 8h10v4a5 5 0 0 1-10 0V8z"/>',
  'hard-drive': '<line x1="22" y1="12" x2="2" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" y1="16" x2="6.01" y2="16"/><line x1="10" y1="16" x2="10.01" y2="16"/>',
  'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  'rotate-ccw': '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
  'terminal': '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
  'lock': '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  'camera': '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  'message-square': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  'bug': '<path d="m8 2 1.88 1.88M14.12 3.88 16 2M9 7.13v-1a3 3 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6z"/><path d="M12 20v-9M6.53 9C4.6 8.8 3 7.1 3 5M6 13H2m4 4-3 2M17.47 9c1.93-.2 3.53-1.9 3.53-4M18 13h4m-4 4 3 2"/>',
  'play': '<polygon points="5 3 19 12 5 21 5 3"/>',
  'search': '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  'menu': '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  'x': '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  'arrow-right': '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  'external-link': '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  'github': '<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/>',
  'chevron-down': '<polyline points="6 9 12 15 18 9"/>',
  'chevron-left': '<polyline points="15 18 9 12 15 6"/>',
  'chevron-right': '<polyline points="9 18 15 12 9 6"/>'
};

export function icon(name, className = 'ic') {
  const body = ICON_PATHS[name] || ICON_PATHS['layers'];
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// Map common wiki/readme leading emojis to clean monochrome icon names
const EMOJI_ICON_MAP = [
  ['🏠', 'home'],
  ['✅', 'check-circle'],
  ['❌', 'x-circle'],
  ['⚠️', 'alert-triangle'],
  ['🚀', 'rocket'],
  ['💿', 'usb'],
  ['🧩', 'layers'],
  ['📋', 'file-text'],
  ['🎨', 'palette'],
  ['🎬', 'film'],
  ['🏎️', 'gauge'],
  ['⛽', 'fuel'],
  ['🛣️', 'navigation'],
  ['🛡️', 'shield'],
  ['👆', 'hand'],
  ['🖼️', 'image'],
  ['🖥️', 'monitor'],
  ['⚙️', 'cpu'],
  ['🤖', 'smartphone'],
  ['📶', 'wifi'],
  ['🌐', 'globe'],
  ['🔌', 'plug'],
  ['🛠️', 'wrench'],
  ['💾', 'hard-drive'],
  ['♻️', 'rotate-ccw'],
  ['📜', 'file-text'],
  ['🔐', 'lock'],
  ['💻', 'terminal'],
  ['🎮', 'gamepad'],
  ['💣', 'gamepad'],
  ['🐍', 'gamepad'],
  ['🃏', 'gamepad'],
  ['🧱', 'gamepad'],
  ['🎛️', 'sliders'],
  ['📸', 'camera'],
  ['🔧', 'wrench'],
  ['💬', 'message-square'],
  ['🐛', 'bug'],
  ['🚦', 'navigation'],
  ['📚', 'book'],
  ['📖', 'book'],
  ['🧭', 'navigation'],
  ['📌', 'info'],
  ['🔍', 'search'],
  ['🚗', 'gauge'],
  ['🚘', 'gauge'],
  ['🪟', 'monitor'],
  ['🏷️', 'info'],
  ['🧹', 'rotate-ccw'],
  ['⬇️', 'download'],
  ['📁', 'hard-drive'],
  ['✨', 'layers'],
  ['📱', 'smartphone'],
  ['👥', 'globe'],
  ['🧑‍💻', 'terminal'],
  ['➖', 'info']
];

// Regex that strips colorful pictographic/emoji glyphs while preserving ASCII & Latin/punctuation
const EMOJI_STRIP_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]+/gu;

export function stripEmojis(text) {
  return String(text || '')
    .replace(EMOJI_STRIP_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function detectIconFromText(text) {
  const raw = String(text || '');
  for (const [emoji, iconName] of EMOJI_ICON_MAP) {
    if (raw.includes(emoji)) return iconName;
  }
  return null;
}

export function iconForSlug(slug) {
  const s = String(slug || '').toLowerCase();
  if (s === 'home') return 'home';
  if (s.includes('compat')) return 'check-circle';
  if (s.includes('getting-started')) return 'rocket';
  if (s.includes('using-the-installer')) return 'usb';
  if (s === 'tweaks') return 'layers';
  if (s.includes('boot-animation')) return 'film';
  if (s.includes('drivedash')) return 'gauge';
  if (s.includes('audio-source')) return 'sliders';
  if (s.includes('fuel-consumption')) return 'fuel';
  if (s.includes('hud') || s.includes('carplay-hud')) return 'navigation';
  if (s.includes('mzd-tweaks')) return 'palette';
  if (s.includes('disclaimer')) return 'shield';
  if (s.includes('reverse-camera')) return 'camera';
  if (s.includes('touchscreen')) return 'hand';
  if (s.includes('wallpaper')) return 'image';
  if (s.includes('widescreen') || s.includes('carplay-display')) return 'monitor';
  if (s.includes('android-auto')) return 'smartphone';
  if (s.includes('wireless') || s.includes('rtl8811au')) return 'wifi';
  if (s.includes('cluster-language')) return 'globe';
  if (s.includes('lvds')) return 'plug';
  if (s.includes('backup')) return 'hard-drive';
  if (s.includes('logs')) return 'file-text';
  if (s.includes('restore')) return 'rotate-ccw';
  if (s.includes('scripts')) return 'file-text';
  if (s.includes('ssh')) return 'lock';
  if (s.includes('terminal')) return 'terminal';
  if (s.includes('minesweeper') || s.includes('snake') || s.includes('solitaire') || s.includes('tetris')) return 'gamepad';
  if (s.includes('user-settings')) return 'sliders';
  if (s.includes('screenshot')) return 'camera';
  if (s.includes('troubleshoot')) return 'wrench';
  if (s.includes('issues')) return 'message-square';
  if (s.includes('mods')) return 'play';
  return 'file-text';
}
