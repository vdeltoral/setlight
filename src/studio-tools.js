import { $, node, label, button, group, pressed } from "./ui.js";
import { aimable, at, beamAngle, clamp, find, manual } from "./setup.js";
import { dial } from "./dial.js";

const labels = { yaw: "Pan", tilt: "Tilt", roll: "Roll", lens: "Zoom", beam: "Beam" };
const degrees = (n) => +n.toFixed(1) + "°";
const box = (p, r) => ({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r });
function overlap(a, b) {
  return (
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  );
}
// Favor locations close to the handle, with room for the projected rig and other controls.
function place(el, room, p, gap, avoid) {
  const w = el.offsetWidth,
    h = el.offsetHeight;
  const candidates = [
    [0, -1],
    [1, 0],
    [-1, 0],
    [0, 1],
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 1],
    [0, -1.7],
    [0, 1.7],
  ];
  let best,
    cost = Infinity;
  function tryPosition(dx, dy) {
    const x = clamp(Math.round(p.x - w / 2 + dx), 6, room.w - w - 6);
    const y = clamp(Math.round(p.y - h / 2 + dy), 6, room.h - h - 6);
    const candidate = { x, y, w, h };
    const covered = avoid.reduce((sum, a) => sum + overlap(candidate, a), 0);
    const score = covered * 10 + Math.hypot(x + w / 2 - p.x, y + h / 2 - p.y);
    if (score < cost) {
      best = candidate;
      cost = score;
    }
    return covered === 0;
  }
  // In a crowded view, find a clear space close to the point before moving to a corner.
  if (!candidates.some(([i, j]) => tryPosition(i * (gap + w / 2), j * (gap + h / 2)))) {
    for (let radius = gap + h / 2; radius <= Math.max(w, h) + gap; radius += 22) {
      for (let i = 0; i < 16; i++) {
        const theta = (i * Math.PI) / 8;
        tryPosition(radius * Math.sin(theta), -radius * Math.cos(theta));
      }
      if (cost <= radius) break;
    }
  }
  el.style.left = best.x + "px";
  el.style.top = best.y + "px";
  avoid.push(best);
  return best;
}

export class StudioTools {
  constructor(api, room) {
    this.api = api;
    this.room = room;
    this.selected = () => find(api.state(), api.id());
    const ranges = { yaw: [-180, 180], tilt: [-90, 90], roll: [-180, 180], lens: [12, 200], beam: [10, 100] };
    this.rotation = node("div", "rotation");
    this.rotation.setAttribute("role", "group");
    this.rotation.setAttribute("aria-label", "Studio adjustments");
    this.dials = Object.keys(labels).map((key) => {
      const [min, max] = ranges[key];
      const title = label(labels[key], "dial-name");
      const ring = dial(api, {
        spec: () => ({
          title: "Studio " + title.textContent.toLowerCase(),
          min,
          max,
          step: 1,
          loop: key === "yaw" || key === "roll",
          format: key === "lens" ? (n) => n + " mm" : degrees,
        }),
        get: () => {
          const o = this.selected();
          if (key === "beam") return (o.type === "light" && beamAngle(o)) || min;
          return o[key] ?? Math.max(0, min);
        },
        set: (value) => {
          const o = this.selected();
          manual(o, key);
          o[key] = value;
        },
      });
      const cell = node("div", "dial-cell", ring.el, title);
      cell.dataset.control = key;
      this.rotation.append(cell);
      return { key, cell, title, ring };
    });
    this.buttons = ["move", "rotate", "aim"].map((mode, i) => {
      const name = ["Move", "Rotate", "Aim"][i];
      const b = button(mode, name, () => api.setMode(mode), name + " selection  " + ["G", "R", "D"][i]);
      b.dataset.mode = mode;
      return b;
    });
    this.more = button("more", "", () => api.objectMenu(this.more), "Object actions");
    this.quick = node("div", "quick", group(...this.buttons), this.more);
    this.quick.setAttribute("role", "group");
    this.quick.setAttribute("aria-label", "Selection tools");
    this.coords = button(null, "", () => api.setMode("aim"), "Target coordinates", "target-coordinates");
    this.values = ["x", "y", "z"].map((axis) => {
      const value = label("");
      this.coords.append(node("span", "", label(axis.toUpperCase(), axis), value));
      return value;
    });
    this.units = label("", "muted");
    this.coords.append(this.units);
    this.quick.hidden = this.rotation.hidden = this.coords.hidden = true;
    $("#stage").append(this.coords, this.rotation, this.quick);
    document.addEventListener(
      "pointerdown",
      (e) => {
        if (!this.quick.contains(e.target) && !e.target.closest(".popup")) this.hide();
      },
      true,
    );
  }
  show() {
    const o = this.selected();
    if (!o || o.visible === false) return;
    this.openFor = o.id;
    this.room.dirty();
  }
  hide() {
    const open = !!this.openFor;
    this.openFor = null;
    this.quick.hidden = true;
    return open;
  }
  refresh() {
    const o = this.selected();
    if (
      this.api.editingRoom?.() ||
      !o ||
      o.visible === false ||
      (o.type !== "light" && o.enabled === false)
    ) {
      this.rotation.hidden = true;
      this.hide();
      return;
    }
    this.rotation.hidden = false;
    for (const { key, cell, title, ring } of this.dials) {
      cell.hidden =
        (["paper", "model"].includes(o.type) && key !== "yaw") ||
        (key === "lens" && o.type !== "camera") ||
        (key === "beam" && (o.type !== "light" || !beamAngle(o)));
      if (cell.hidden) continue;
      title.textContent = o.type === "model" ? "Turn" : labels[key];
      ring.refresh();
    }
    this.buttons[2].hidden = !aimable(o);
    this.buttons.forEach((b) => pressed(b, b.dataset.mode === this.api.mode()));
    if (this.openFor !== o.id) this.hide();
  }
  layout(o, p, end, r) {
    const { room, api } = this;
    this.refresh();
    if (this.rotation.hidden || !p) {
      this.coords.hidden = this.quick.hidden = true;
      return;
    }
    const target = end && room.project(end),
      aiming = api.mode() === "aim";
    const avoid = [box(p, aiming ? 28 : r + 10)];
    for (const grip of room.svg.querySelectorAll(".knob,.zoom-handle,.measure,.move-grip")) {
      const { e: x, f: y } = grip.transform.baseVal.getItem(0).matrix;
      avoid.push(
        grip.classList.contains("measure") ? { x: x - 35, y: y - 13, w: 70, h: 26 } : box({ x, y }, 13),
      );
    }
    if (target) avoid.push(box(target, aiming ? Math.min(r, 58) + 13 : 25));
    const body = room.project(room.studio.head);
    avoid.push(box(body, 32));
    if (getComputedStyle(this.rotation).position === "absolute") {
      const w = this.rotation.offsetWidth,
        h = this.rotation.offsetHeight,
        margin = parseFloat(getComputedStyle(this.rotation).bottom);
      const right = { x: room.w - w - margin, y: room.h - h - margin, w, h };
      const left = { ...right, x: margin };
      const cost = (rect) => avoid.reduce((n, b) => n + overlap(rect, b), 0);
      if (!this.rotation.querySelector(".turning") && !this.rotation.matches(":hover"))
        this.rotation.classList.toggle("left", cost(right) > cost(left));
      avoid.push(this.rotation.classList.contains("left") ? left : right);
    }
    for (const device of [api.state().camera, ...api.state().gear]) {
      if (aimable(device) && device !== o) avoid.push(box(room.project(at(device)), 27));
    }
    this.quick.hidden = this.openFor !== o.id || !!room.drag || (room.h < 170 && aiming);
    if (!this.quick.hidden) {
      place(this.quick, room, p, r + 14, avoid);
    }
    this.coords.hidden =
      !target ||
      target.x < 0 ||
      target.y < 0 ||
      target.x > room.w ||
      target.y > room.h ||
      ((room.w < 470 || room.h < 295) &&
        !aiming &&
        !room.drag?.target &&
        (this.quick.hidden || room.h < 200));
    if (this.coords.hidden) return;
    const unit = api.unit(),
      k = unit === "ft" ? 1 : 0.3048;
    this.values.forEach(
      (value, i) => (value.textContent = (Math.round(end.getComponent(i) * k * 100) / 100).toFixed(2)),
    );
    this.units.textContent = unit;
    this.coords.setAttribute(
      "aria-description",
      this.values.map((value, i) => "XYZ"[i] + " " + value.textContent).join(", ") + " " + unit,
    );
    const rect = place(this.coords, room, target, aiming ? Math.min(r, 58) + 19 : 39, avoid);
    const a = {
      x: clamp(target.x, rect.x + 6, rect.x + rect.w - 6),
      y: clamp(target.y, rect.y, rect.y + rect.h),
    };
    const leader = room.line(a, target, "target-leader");
    room.svg.prepend(leader);
  }
}
