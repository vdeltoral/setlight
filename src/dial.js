import { clamp, rad } from "./setup.js";
import { label, node } from "./ui.js";
import { MAC } from "./keys.js";

const NS = "http://www.w3.org/2000/svg";
function draw(parent, tag, attrs) {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  parent.append(el);
  return el;
}

// One turn for a continuous angle, a bounded sweep for tilt and lens focus.
export function dial(api, { get, set, spec }) {
  const value = label("", "dial-value"),
    el = node("div", "dial", value);
  el.setAttribute("role", "slider");
  el.tabIndex = 0;
  const svg = draw(el, "svg", { viewBox: "-45 -45 90 90", "aria-hidden": true });
  draw(svg, "circle", { r: 35, class: "dial-track" });
  const ticks = draw(svg, "g", { class: "dial-ticks" });
  for (let i = 0; i < 48; i++) {
    const angle = i * 7.5 - 180;
    draw(ticks, "path", {
      d: "M0 -39V" + (i % 6 === 0 ? "-30" : "-35"),
      transform: "rotate(" + angle + ")",
      class: Math.abs(angle) > 135 ? "extra-tick" : "",
    });
  }
  const pointer = draw(svg, "g", { class: "dial-index" });
  draw(pointer, "path", { d: "M0 -25V-37" });
  draw(pointer, "circle", { cx: 0, cy: -36, r: 4.25 });

  const fraction = (x, s) =>
    s.log ? Math.log(x / s.min) / Math.log(s.max / s.min) : (x - s.min) / (s.max - s.min);
  const amount = (t, s) => (s.log ? s.min * (s.max / s.min) ** t : s.min + t * (s.max - s.min));
  const refresh = () => {
    const s = spec(),
      x = get(),
      display = s.format(x);
    el.classList.toggle("bounded", !s.loop);
    el.setAttribute("aria-label", s.title);
    el.setAttribute("aria-valuemin", s.min);
    el.setAttribute("aria-valuemax", s.max);
    el.setAttribute("aria-valuenow", +x.toFixed(3));
    el.setAttribute("aria-valuetext", display);
    el.dataset.tip = s.title;
    value.textContent = display;
    pointer.setAttribute("transform", "rotate(" + (fraction(x, s) - 0.5) * (s.loop ? 360 : 270) + ")");
  };
  let drag = null;
  const angle = (e) => {
    if (!svg.getClientRects().length) return null;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - r.x - r.width / 2,
      dy = e.clientY - r.y - r.height / 2;
    return Math.hypot(dx, dy) < r.width * 0.23 ? null : Math.atan2(dx, -dy) / rad(1);
  };
  function adjust(t, e) {
    const s = spec();
    t = s.loop && (t < 0 || t > 1) ? ((t % 1) + 1) % 1 : clamp(t, 0, 1);
    const step = !s.log && (api.snap() || (MAC ? e.metaKey : e.ctrlKey)) ? 5 : s.step;
    const x = clamp(+(Math.round(amount(t, s) / step) * step).toFixed(4), s.min, s.max);
    if (x !== get()) {
      set(x);
      api.change();
    }
  }
  const keyGuard = (e) => {
    e.stopPropagation();
    if (e.key === "Escape" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z")) {
      e.preventDefault();
      finish(true);
    }
  };
  function finish(cancel) {
    if (!drag) return;
    const id = drag.id;
    drag = null;
    document.removeEventListener("keydown", keyGuard, true);
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    el.classList.remove("turning");
    api.end(cancel);
  }
  el.onpointerdown = (e) => {
    if (e.button !== 0 || drag || (MAC && e.ctrlKey)) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    document.addEventListener("keydown", keyGuard, true);
    el.classList.add("turning");
    api.begin();
    const a = angle(e),
      s = spec(),
      sweep = s.loop ? 360 : 270;
    const t = a === null || e.shiftKey ? fraction(get(), s) : clamp(a / sweep + 0.5, 0, 1);
    drag = { id: e.pointerId, t, a, x: e.clientX, y: e.clientY, sweep };
    if (a !== null && !e.shiftKey) adjust(t, e);
  };
  el.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const a = angle(e);
    let delta;
    if (drag.a === null) delta = (e.clientX - drag.x + drag.y - e.clientY) * 1.5;
    else {
      if (a === null) return;
      delta = ((a - drag.a + 540) % 360) - 180;
      drag.a = a;
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.t += (delta / drag.sweep) * (e.shiftKey ? 0.15 : 1);
    if (!spec().loop) drag.t = clamp(drag.t, 0, 1);
    adjust(drag.t, e);
  };
  el.onpointerup = () => finish(false);
  el.onlostpointercapture = el.onpointercancel = () => finish(true);
  el.onkeydown = (e) => {
    const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (!dir && !["Home", "End"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const s = spec();
    const shift = dir * (s.log ? 0.1 : api.snap() ? 5 : s.step) * (e.shiftKey ? 5 : 1);
    const next = e.key === "Home" ? s.min : e.key === "End" ? s.max : get() + shift;
    api.begin();
    adjust(fraction(s.loop ? next : clamp(next, s.min, s.max), s), e);
    api.end();
  };
  refresh();
  return { el, refresh };
}
