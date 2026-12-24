// Shortcuts are written the Mac way in the source and translated elsewhere.
export const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const names = { "⌃": "", "⌥": "Alt+", "⇧": "Shift+", "⌘": "Ctrl+", "⌫": "Del" };
export const keys = (text) => (MAC ? text : text.replace(/[⌃⌥⇧⌘⌫] ?/g, (c) => names[c[0]]));
