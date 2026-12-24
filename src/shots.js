import { loadSetup } from "./files.js";
const KEY = "setlight.shots.1";
export const LIMIT = 40;

// A shot keeps the whole setup with the photograph it made.
export class Shots {
  constructor() {
    this.items = this.read();
    addEventListener("storage", (e) => {
      if (e.key !== KEY) return;
      this.items = this.read();
      this.onchange?.();
    });
  }
  read() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "[]").flatMap((shot) => {
        try {
          if (!/^data:image\/(jpeg|png);base64,[\w+/=]+$/.test(shot.image)) return [];
          return [
            {
              id: String(shot.id),
              name: String(shot.name).slice(0, 48),
              image: shot.image,
              setup: loadSetup(JSON.stringify(shot.setup)),
            },
          ];
        } catch {
          return [];
        }
      });
    } catch {
      return [];
    }
  }
  write(items) {
    localStorage.setItem(KEY, JSON.stringify(items));
    this.items = items;
    this.onchange?.();
  }
  add(setup, image) {
    const used = this.items.map((s) => +/^Shot (\d+)$/.exec(s.name)?.[1] || 0);
    const shot = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: "Shot " + (Math.max(0, ...used) + 1),
      image,
      setup: structuredClone(setup),
    };
    this.write([...this.items, shot]);
    return shot;
  }
  rename(id, name) {
    this.write(this.items.map((s) => (s.id === id ? { ...s, name } : s)));
  }
  remove(id) {
    const at = this.items.findIndex((s) => s.id === id),
      shot = this.items[at];
    this.write(this.items.filter((s) => s.id !== id));
    return () => this.write([...this.items.slice(0, at), shot, ...this.items.slice(at)]);
  }
}
