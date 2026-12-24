import { $, node, label, button, group, pressed, dropdown } from "./ui.js";
import { icon } from "./icons.js";
import { aimable, clamp, find, manual } from "./setup.js";
import { dial } from "./dial.js";

const labels = { yaw: "Pan", tilt: "Tilt", roll: "Roll" };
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
  for (const [i, j] of candidates) {
    const x = clamp(Math.round(p.x - w / 2 + i * (gap + w / 2)), 6, room.w - w - 6);
    const y = clamp(Math.round(p.y - h / 2 + j * (gap + h / 2)), 6, room.h - h - 6);
    const candidate = { x, y, w, h };
    const score = avoid.reduce((sum, a) => sum + overlap(candidate, a), 0);
    if (score < cost) {
      best = candidate;
      cost = score;
    }
    if (!score) break;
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
    this.axis = "yaw";
    const spec = () => {
      const title = this.axisName(),
        tilt = this.axis === "tilt";
      return {
        title: "Rotate · " + title,
        min: tilt ? -90 : -180,
        max: tilt ? 90 : 180,
        step: 1,
        loop: !tilt,
        format: degrees,
      };
    };
    this.ring = dial(api, {
      spec,
      get: () => this.selected()[this.axis] || 0,
      set: (n) => {
        const o = this.selected();
        manual(o, this.axis);
        o[this.axis] = n;
      },
    });
    this.selector = button(null, "Pan", null, "Rotation axis");
    this.selector.append(icon("down", 12));
    dropdown(
      this.selector,
      () => Object.entries(labels),
      () => this.axis,
      (v) => this.choose(v),
    );
    this.rotation = node("div", "rotation", this.ring.el, this.selector);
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
  axisName() {
    return this.selected()?.type === "model" ? "Turn" : labels[this.axis];
  }
  choose(key) {
    this.axis = key;
    this.refresh();
  }
  show() {
    const o = this.selected();
    if (!o || o.type === "paper") return;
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
    const flat = o?.type === "model";
    if (!o || o.type === "paper" || (o.type !== "light" && o.enabled === false)) {
      this.rotation.hidden = true;
      this.hide();
      return;
    }
    if (this.active !== o.id || flat) this.axis = "yaw";
    this.active = o.id;
    this.rotation.hidden = false;
    this.ring.refresh();
    this.selector.hidden = flat;
    this.selector.firstElementChild.textContent = this.axisName();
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
    for (const grip of room.svg.querySelectorAll(".knob,.zoom-handle,.measure")) {
      const { e: x, f: y } = grip.transform.baseVal.getItem(0).matrix;
      avoid.push(
        grip.classList.contains("measure") ? { x: x - 35, y: y - 13, w: 70, h: 26 } : box({ x, y }, 13),
      );
    }
    if (target) avoid.push(box(target, aiming ? Math.min(r, 58) + 13 : 25));
    const body = room.project(room.studio.head);
    avoid.push(box(body, 32));
    const w = this.rotation.offsetWidth,
      h = this.rotation.offsetHeight;
    const right = { x: room.w - w - 12, y: room.h - h - 12, w, h };
    const left = { ...right, x: 12 };
    const cost = (rect) => avoid.reduce((n, b) => n + overlap(rect, b), 0);
    const flip = cost(right) > cost(left);
    if (!this.ring.el.classList.contains("turning")) this.rotation.classList.toggle("left", flip);
    avoid.push(this.rotation.classList.contains("left") ? left : right);
    this.quick.hidden = this.openFor !== o.id || !!room.drag;
    if (!this.quick.hidden) {
      place(this.quick, room, p, r + 14, avoid);
    }
    this.coords.hidden =
      !target ||
      target.x < 0 ||
      target.y < 0 ||
      target.x > room.w ||
      target.y > room.h ||
      ((room.w < 470 || room.h < 295) && !aiming && !room.drag?.target && this.openFor !== o.id);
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
