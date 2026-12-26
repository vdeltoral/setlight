import { icon } from "./icons.js";
import { clamp } from "./setup.js";
import { keys } from "./keys.js";
export const $ = (s) => document.querySelector(s);
export function node(tag, cls, ...children) {
  const n = document.createElement(tag);
  n.className = cls;
  n.append(...children.filter((child) => child != null));
  return n;
}
export const label = (str, cls = "") => node("span", cls, str);
export const group = (...kids) => node("div", "group", ...kids);
export const spacer = () => label("", "spacer");
export const heading = (name, title) => node("h2", "", icon(name, 16), title);
export function button(name, text, click, tip, cls = "") {
  const n = node("button", cls, name ? icon(name) : null, text ? label(text) : null);
  n.type = "button";
  if (tip) {
    n.dataset.tip = keys(tip);
    n.setAttribute("aria-label", tip.split("  ")[0]);
  }
  n.onclick = click;
  return n;
}
export function pressed(node, v) {
  node.setAttribute("aria-pressed", String(v));
  return node;
}
let popup, trigger;
export function dismiss(restore = false) {
  if (!popup) return;
  if (!popup.classList.contains("context-menu")) trigger.setAttribute("aria-expanded", "false");
  popup.remove();
  if (restore) trigger.focus({ preventScroll: true });
  popup = null;
  trigger = null;
}
export function pop(el, content, role = "dialog", point) {
  if (trigger === el) return dismiss(true);
  dismiss();
  $("#tip").hidden = true;
  popup = content;
  trigger = el;
  if (!point) el.setAttribute("aria-expanded", "true");
  content.setAttribute("role", role);
  content.setAttribute("aria-label", point?.title || el.getAttribute("aria-label") || el.textContent);
  content.classList.add("popup");
  document.body.append(content);
  const b = point
    ? { x: point.x, y: point.y, width: 0, top: point.y, bottom: point.y }
    : el.getBoundingClientRect();
  const above = b.top,
    below = innerHeight - b.bottom;
  const up = below < content.offsetHeight + 12 && above > below;
  const width = Math.min(innerWidth - 16, Math.max(b.width, content.offsetWidth));
  if (point) {
    const h = Math.min(content.offsetHeight, innerHeight - 16);
    Object.assign(content.style, {
      width: width + "px",
      maxHeight: innerHeight - 16 + "px",
      left: clamp(b.x + width + 8 > innerWidth ? b.x - width : b.x, 8, innerWidth - width - 8) + "px",
      top: clamp(b.y, 8, innerHeight - h - 8) + "px",
    });
  } else
    Object.assign(content.style, {
      width: width + "px",
      maxHeight: Math.max(above, below) - 16 + "px",
      left: clamp(b.x, 8, innerWidth - width - 8) + "px",
      [up ? "bottom" : "top"]: (up ? innerHeight - b.y + 6 : b.bottom + 6) + "px",
    });
  content.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      dismiss(true);
    }
    if (e.key === "Tab") {
      const focus = [...content.querySelectorAll("button:not(:disabled),input")],
        i = focus.indexOf(document.activeElement);
      if ((e.shiftKey && i === 0) || (!e.shiftKey && i === focus.length - 1)) {
        e.preventDefault();
        dismiss(true);
      }
    }
  });
}
document.addEventListener(
  "pointerdown",
  (e) => {
    if (
      popup &&
      !popup.contains(e.target) &&
      (popup.classList.contains("context-menu") || !trigger.contains(e.target))
    )
      dismiss();
  },
  true,
);
addEventListener("resize", () => dismiss());
function openMenu(b, items, current, choose, point) {
  if (trigger === b) return dismiss(true);
  const options = typeof items === "function" ? items() : items;
  const menu = node("div", point ? "menu context-menu" : "menu");
  const itemNodes = options.map((entry) => {
    if (!entry) {
      const hr = node("div", "separator");
      hr.setAttribute("role", "separator");
      menu.append(hr);
      return null;
    }
    const [value, title, glyph, disabled, extra] = entry;
    const active = choose && String(value) === String(current());
    const item = button(glyph, title, () => {
      dismiss(true);
      if (choose) choose(value);
      else value();
    });
    if (extra) {
      const hint = label(keys(extra), "extra");
      if (point) hint.setAttribute("aria-hidden", "true");
      item.append(spacer(), hint);
    }
    item.setAttribute("role", choose ? "option" : "menuitem");
    if (choose) {
      item.setAttribute("aria-selected", !!active);
      if (active) item.append(spacer(), icon("check", 15));
    }
    item.disabled = !!disabled;
    item.tabIndex = -1;
    menu.append(item);
    return item;
  });
  pop(b, menu, choose ? "listbox" : "menu", point);
  const available = itemNodes.filter((n) => n && !n.disabled);
  const focus = available.find((n) => n.getAttribute("aria-selected") === "true") || available[0];
  focus?.focus({ preventScroll: true });
  focus?.scrollIntoView({ block: "nearest" });
  menu.onkeydown = (e) => {
    const i = available.indexOf(document.activeElement),
      l = available.length;
    const j = { ArrowDown: (i + 1) % l, ArrowUp: (i + l - 1) % l, Home: 0, End: l - 1 }[e.key];
    if (j !== undefined) {
      e.preventDefault();
      available[j]?.focus();
    } else if (e.key.length === 1 && e.key !== " ") {
      const ordered = available.slice(i + 1).concat(available.slice(0, i + 1));
      ordered.find((n) => n.textContent.toLowerCase().startsWith(e.key.toLowerCase()))?.focus();
    }
  };
}
export function contextMenu(anchor, point, items) {
  dismiss();
  openMenu(anchor, items, null, null, point);
}
export function dropdown(b, items, current, choose) {
  b.setAttribute("aria-haspopup", choose ? "listbox" : "menu");
  b.setAttribute("aria-expanded", "false");
  b.onclick = () => openMenu(b, items, current, choose);
  b.onkeydown = (e) => {
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      b.click();
    }
  };
  return b;
}
export function menu(name, text, title, items, cls = "") {
  const b = button(name, text, null, title, cls);
  if (text) b.append(icon("down", 13));
  return dropdown(b, items);
}
export function picker(title, map, key, pick) {
  const b = button(null, String(map[key]), null, null, "picker");
  b.setAttribute("aria-label", title + ", " + map[key]);
  b.append(icon("down", 14));
  return dropdown(b, Object.entries(map), () => key, pick);
}
export function segment(title, entries, active, choose) {
  const n = node("div", "segment");
  n.setAttribute("role", "group");
  n.setAttribute("aria-label", title);
  for (const [key, name] of Object.entries(entries)) {
    const b = button(null, name, () => choose(key));
    n.append(pressed(b, key === active));
  }
  return n;
}
export function dialog(title, ...kids) {
  const d = $("#dialog");
  d.replaceChildren(
    node(
      "div",
      "bar",
      node("h2", "", title),
      spacer(),
      button("close", "", () => d.close(), "Close"),
    ),
  );
  d.querySelector("h2").id = "dialogtitle";
  d.append(...kids);
  d.showModal();
  d.onclick = (e) => {
    const b = d.getBoundingClientRect();
    if (
      e.target === d &&
      (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
    )
      d.close();
  };
  return d;
}
export function error(title, message, action) {
  dialog(title, node("p", "error", message), action ? node("div", "actions", action) : "");
}
let toastTimer;
export function toast(text, action, run) {
  const t = $("#toast");
  clearTimeout(toastTimer);
  t.replaceChildren(label(text));
  if (action)
    t.append(
      button(null, action, () => {
        t.hidden = true;
        run();
      }),
    );
  t.hidden = false;
  toastTimer = setTimeout(() => (t.hidden = true), action ? 6000 : 2200);
}
export function fields(api) {
  const syncs = [];
  function sync(fn) {
    syncs.push(fn);
    fn();
  }
  const row = (title, input) => node("div", "row", label(title), input);
  const read = (title, get) => {
    const value = label("", "read");
    sync(() => (value.textContent = get()));
    return row(title, value);
  };
  // "text" holds functions that show and read a value that is not a plain number.
  const numeric = (title, min, max, step, unit, get, set, cls = "", axis = "", text) => {
    const round = (n) => +n.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0),
      show = text?.show || String,
      parse = text?.parse || ((str) => Number(str.trim()));
    const input = node("input", "");
    input.type = "text";
    if (!text) input.inputMode = "decimal";
    input.setAttribute("aria-label", title);
    input.setAttribute("role", "spinbutton");
    input.setAttribute("aria-valuemin", min);
    input.setAttribute("aria-valuemax", max);
    const el = node(
      "div",
      "number " + cls,
      axis ? label(axis.toUpperCase(), axis) : null,
      input,
      unit ? label(unit) : null,
    );
    const commit = () => {
      const val = parse(input.value);
      if (input.value.trim() && isFinite(val) && val !== round(get())) {
        set(clamp(round(val), min, max));
        api.change();
      }
      input.value = show(round(get()));
    };
    input.onfocus = () => {
      api.begin();
      input.select();
    };
    input.onblur = () => {
      commit();
      api.end();
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
      if (e.key === "Escape") {
        e.stopPropagation();
        input.value = show(round(get()));
        input.blur();
      }
      if (["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        const v =
          e.key === "Home"
            ? min
            : e.key === "End"
              ? max
              : round(get() + step * (e.key === "ArrowDown" ? -1 : 1) * (e.shiftKey ? 10 : 1));
        set(clamp(v, min, max));
        input.value = show(round(get()));
        api.change();
      }
    };
    sync(() => {
      if (document.activeElement !== input) input.value = show(round(get()));
      input.setAttribute("aria-valuenow", round(get()));
      input.setAttribute("aria-valuetext", (show(round(get())) + " " + unit).trim());
    });
    return el;
  };
  // Drag a label sideways to change its value. Shift slows it down.
  const scrub = (el, min, max, step, get, set) => {
    let drag = null;
    el.classList.add("scrub");
    const stop = (cancel) => {
      if (!drag) return;
      drag = null;
      el.classList.remove("dragging");
      api.end(cancel);
    };
    el.onpointerdown = (e) => {
      if (e.button !== 0 || e.pointerType === "touch") return;
      el.setPointerCapture(e.pointerId);
      el.classList.add("dragging");
      drag = { x: e.clientX, value: clamp(get(), min, max) };
      api.begin();
    };
    el.onpointermove = (e) => {
      if (!drag) return;
      drag.value = clamp(
        drag.value + ((e.clientX - drag.x) * (max - min) * (e.shiftKey ? 0.1 : 1)) / 320,
        min,
        max,
      );
      drag.x = e.clientX;
      const next = +(Math.round(drag.value / step) * step).toFixed(4);
      if (next === get()) return;
      set(next);
      api.change();
    };
    el.onpointerup = () => stop(false);
    el.onpointercancel = el.onlostpointercapture = () => stop(true);
  };
  const slider = (title, min, max, step, unit, get, set, cls = "", initial, text) => {
    const r = node("input", cls);
    Object.assign(r, { type: "range", min, max, step });
    r.setAttribute("aria-label", title);
    r.onpointerdown = () => api.begin();
    r.oninput = () => {
      api.begin();
      set(+r.value);
      api.change();
    };
    r.onchange = () => api.end();
    r.onpointercancel = () => api.end();
    r.onblur = () => api.end();
    sync(() => {
      r.value = get();
      r.style.setProperty("--fill", clamp((get() - min) / (max - min), 0, 1) * 100 + "%");
      r.setAttribute("aria-valuetext", text ? text.show(get()) : r.value + " " + unit);
    });
    if (initial !== undefined)
      r.ondblclick = () => {
        if (get() !== initial) api.edit(() => set(initial));
      };
    const line = row(title, numeric(title, min, max, step, unit, get, set, text ? "worded" : "", "", text));
    scrub(line.firstChild, min, max, step, get, set);
    return node("div", "slide", line, r);
  };
  const toggle = (title, get, set) => {
    const b = button("check", title, () => api.edit(() => set(!get())), null, "toggle");
    sync(() => pressed(b, get()));
    return b;
  };
  return { row, read, numeric, slider, toggle, sync, refresh: () => syncs.forEach((fn) => fn()) };
}
let timer;
const hideTip = () => {
  clearTimeout(timer);
  $("#tip").hidden = true;
};
document.addEventListener("pointerover", (e) => {
  const b = e.target.closest("[data-tip]");
  if (!b || e.pointerType === "touch" || b.contains(e.relatedTarget) || popup) return;
  hideTip();
  timer = setTimeout(() => {
    const tip = $("#tip");
    tip.textContent = b.dataset.tip;
    tip.hidden = false;
    const r = b.getBoundingClientRect();
    tip.style.left =
      clamp(r.x + r.width / 2 - tip.offsetWidth / 2, 6, innerWidth - tip.offsetWidth - 6) + "px";
    tip.style.top = (r.top > tip.offsetHeight + 14 ? r.y - tip.offsetHeight - 7 : r.bottom + 7) + "px";
  }, 460);
});
for (const event of ["pointerdown", "pointerout", "keydown", "wheel"])
  document.addEventListener(event, hideTip, true);
