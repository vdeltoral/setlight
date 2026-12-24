import { meter } from "./meter.js";
import previews from "../assets/previews.json";
import {
  History,
  setup,
  presets,
  find,
  add,
  at,
  face,
  aimable,
  aimAt,
  aimPoint,
  manual,
  optics,
  frame,
  frames,
  constrain,
  isos,
  shutters,
  apertures,
} from "./setup.js";
import { Studio } from "./studio.js";
import { Photo } from "./photo.js";
import { Room } from "./room.js";
import { StudioTools } from "./studio-tools.js";
import { installMenus } from "./menus.js";
import { Inspector } from "./inspector.js";
import { icon } from "./icons.js";
import {
  node,
  label,
  group,
  button,
  heading,
  pressed,
  menu,
  dropdown,
  dialog,
  error,
  dismiss,
  spacer,
  $,
} from "./ui.js";
import { fileName, save, loadSetup, download, canvasBlob, sheet } from "./files.js";

const AUTO = "setlight.document.1";
function restore() {
  try {
    const raw = localStorage.getItem(AUTO);
    if (raw) return loadSetup(raw);
  } catch {}
  return setup();
}
function persist() {
  try {
    localStorage.setItem(AUTO, JSON.stringify(doc.state));
  } catch {
    $("#title").dataset.tip = "Local storage unavailable. Save a setup file.";
  }
}
const doc = new History(restore()),
  state = () => doc.state;
let id = state().gear[0]?.id || "model",
  mode = "move",
  guides = true,
  snap = false,
  unit = "ft",
  view = "both",
  smallView = "set",
  busy = false;
const selected = () => find(state(), id);
const length = (ft) =>
  unit === "m"
    ? (ft * 0.3048).toFixed(2) + " m"
    : Math.floor(Math.round(ft * 12) / 12) + "′ " + (Math.round(ft * 12) % 12) + "″";
let room,
  photo,
  inspector,
  studio,
  request = 0;
const api = {
  state,
  id: () => id,
  guides: () => guides,
  snap: () => snap,
  mode: () => mode,
  length,
  unit: () => unit,
  camera: () => photo.camera,
  select,
  setMode,
  remove,
  duplicate,
  edit,
  begin: () => doc.begin(),
  change,
  end,
  orbit: () => {
    room.fixed = null;
    api.tools?.hide();
    angleText.textContent = "Perspective";
  },
};
function refreshHistory() {
  undo.disabled = !doc.past.length;
  redo.disabled = !doc.future.length;
  reset.disabled = JSON.stringify(state()) === JSON.stringify(setup(state().preset));
}
function recalc() {
  request = 0;
  const s = state();
  studio.set(s);
  room.dirty();
  photo.set(s, true);
  layoutPhoto();
  if ($("#mat").clientWidth) photo.start();
}
function change() {
  constrain(state());
  inspector.refresh();
  api.tools.refresh();
  updateReadouts();
  if (!request) request = requestAnimationFrame(recalc);
}
function end(cancel = false) {
  if (cancel) {
    doc.cancel();
    redraw();
    return;
  }
  if (doc.end()) {
    persist();
    refreshHistory();
  }
  inspector.refresh();
}
function edit(fn) {
  if (busy) return;
  doc.end();
  doc.begin();
  fn();
  constrain(state());
  if (doc.end()) persist();
  redraw();
}
function redraw(resetScroll = false) {
  if (!selected()) id = state().gear[0]?.id || "model";
  $("#title").value = state().title;
  document.title = state().title + " · Setlight";
  inspector.render(resetScroll);
  refreshHistory();
  for (const el of $("#presets").children) pressed(el, el.dataset.key === state().preset);
  updateBars();
  change();
}
function historyMove(undo) {
  if (busy) return;
  room.finish();
  if (undo) doc.undo();
  else doc.redo();
  persist();
  redraw();
}
function load(s) {
  api.tools.hide();
  mode = "move";
  edit(() => {
    doc.state = s;
    id = s.gear[0]?.id || "model";
  });
  if (view === "set") setView("both");
  angle("room");
}
function select(next, quick = true) {
  if (room.fixed === "light" || room.fixed === "focus") angle("room");
  if (!find(state(), next)) return;
  if (quick || next !== id) mode = "move";
  id = next;
  if (quick) api.tools.show();
  updateBars();
  inspector.render();
  room.dirty();
}
function duplicate() {
  const o = selected(),
    gear = state().gear;
  if (
    !gear.includes(o) ||
    gear.length >= 24 ||
    (o.type === "light" && gear.filter((l) => l.type === "light").length >= 12)
  )
    return;
  edit(() => {
    id = add(state(), o.type, o.mod, o);
    mode = "move";
  });
}
function remove() {
  const gear = state().gear,
    i = gear.indexOf(selected());
  if (i < 0) return;
  edit(() => {
    gear.splice(i, 1);
    id = gear[Math.min(i, gear.length - 1)]?.id || "model";
    mode = "move";
  });
}
function setMode(next) {
  if (next === "aim" && !aimable(selected())) return;
  mode = next;
  if (next === "aim") {
    if (room.fixed === "light" || room.fixed === "focus") angle("room");
    inspector.tab = "position";
    inspector.render(true);
  }
  updateBars();
  api.tools.refresh();
  room.dirty();
}
const angles = {
  room: "Perspective",
  top: "Top",
  front: "Front",
  side: "Side",
  light: "From light",
  fit: "Fit all",
  focus: "Selection",
};
function angle(key) {
  room.angle(key);
  angleText.textContent = angles[room.fixed];
}
function setView(key) {
  view = key;
  if (key !== "both") smallView = key;
  document.body.dataset.view = key;
  document.body.dataset.small = smallView;
  updateBars();
  requestAnimationFrame(resize);
}
function layoutPhoto() {
  const mat = $("#mat"),
    box = $("#frame");
  if (!mat.clientWidth || busy) return;
  const { aspect } = optics(state().camera);
  const w = Math.max(2, Math.min(mat.clientWidth, mat.clientHeight * aspect)),
    h = w / aspect;
  box.style.width = w + "px";
  box.style.height = h + "px";
  const ratio = Math.min(Math.max(devicePixelRatio, 1.35), 2, 1440 / Math.max(w, h));
  photo.resize(w * ratio, h * ratio);
}
function resize() {
  if (!room || busy) return;
  room.resize();
  if ($("#mat").clientWidth) {
    layoutPhoto();
    photo.start();
  } else photo.stop();
}
function progress(x, moving = false) {
  const p = $("#progress");
  const pct = Math.round(x * 100);
  const visible = x < 1 && !busy && !moving;
  rendering.textContent = visible ? "Rendering " + pct + "%" : "";
  p.style.transform = "scaleX(" + x + ")";
  p.style.opacity = visible ? 1 : 0;
  p.setAttribute("aria-valuenow", pct);
  if (busy) $("#dialog progress").value = x;
}
function updateReadouts() {
  const c = state().camera;
  const current = selected();
  if (current)
    meterText.textContent =
      aimable(current) && (current.aim || mode === "aim")
        ? length(at(current).distanceTo(aimPoint(state(), current))) + " to target"
        : aimable(current)
          ? length(at(current).distanceTo(face(state()))) + " to face"
          : current.type === "model"
            ? length(current.z) + " to paper"
            : "";
  frameButton.querySelector("span").textContent = frames[c.frame] || "Custom";
  for (const [key, a] of Object.entries(metadata)) a.firstElementChild.textContent = formats[key](c[key]);
  info.textContent = length(at(c).distanceTo(face(state()))) + " to face";
  const ref = $("#reference canvas");
  if (ref.width && ref.dataset.saved && Math.abs(ref.width / ref.height - optics(c).aspect) > 0.01)
    clearRef();
}
function updateBars() {
  const c = state().camera;
  aim.hidden = !aimable(selected());
  if (aim.hidden && mode === "aim") mode = "move";
  pressed(aim, mode === "aim");
  pressed(move, mode === "move");
  pressed(rotate, mode === "rotate");
  pressed(ruler, guides);
  pressed(magnet, snap);
  unitButton.querySelector("span").textContent = unit;
  for (const [k, n] of [
    ["set", maxSet],
    ["monitor", maxCam],
  ]) {
    const wide = view === k;
    n.replaceChildren(icon(wide ? "collapse" : "expand"));
    n.dataset.tip = wide ? "Split view" : k === "set" ? "Expand studio" : "Expand camera";
    n.setAttribute("aria-label", n.dataset.tip);
  }
  pressed(setMobile, smallView === "set");
  pressed(camMobile, smallView === "monitor");
  pressed(grid, !$("#thirds").hasAttribute("hidden"));
  pressed(compare, !$("#reference").hidden);
  compare.disabled = !$("#reference canvas").dataset.saved;
  pressed(reference, !!$("#reference canvas").dataset.saved);
  frameButton.querySelector("span").textContent = frames[c.frame] || "Custom";
  updateReadouts();
}
function clearRef() {
  $("#reference").hidden = $("#wipe").hidden = true;
  delete $("#reference canvas").dataset.saved;
  compare.disabled = true;
  pressed(reference, false);
  pressed(compare, false);
}
function showWipe() {
  const wipe = $("#wipe");
  $("#reference").hidden = wipe.hidden = !wipe.hidden;
  pressed(compare, !wipe.hidden);
}
function snapshot() {
  const canvas = $("#reference canvas"),
    orig = $("#photo");
  if (canvas.dataset.saved) {
    clearRef();
    return;
  }
  canvas.width = orig.width;
  canvas.height = orig.height;
  canvas.getContext("2d").drawImage(orig, 0, 0);
  canvas.dataset.saved = "yes";
  $("#wipe").value = 50;
  $("#reference").style.clipPath = "inset(0 50% 0 0)";
  pressed(reference, true);
  compare.disabled = false;
  showWipe();
}
function shortcuts() {
  const list = node("dl", "shortcuts");
  for (const [title, key] of [
    ["Undo", "⌘ Z   /   ⌃ ⌘ Z"],
    ["Redo", "⇧ ⌘ Z"],
    ["Save setup", "⌘ S"],
    ["Open setup", "⌘ O"],
    ["Add equipment", "A"],
    ["Duplicate", "⇧ D"],
    ["Remove", "Delete"],
    ["Move / Rotate", "G  /  R"],
    ["Aim", "D"],
    ["Context menu", "Right click / ⇧ F10"],
    ["Camera focal length", "−  /  +"],
    ["Raise or lower", "Shift + drag"],
    ["Rotate", "Option + drag"],
    ["Snap to 3 in or 5°", "⌘ + drag"],
    ["Nudge", "Arrow keys"],
    ["Orbit", "Drag empty space"],
    ["Pan", "Right drag"],
    ["Studio zoom", "Scroll"],
    ["Perspective / Top / Side", "1   /   2   /   3"],
    ["Frame selection", "F"],
    ["Camera / Split view", "Space"],
    ["Camera grid", "T"],
    ["Capture / Clear reference", "B"],
    ["Compare", "C"],
    ["Cancel drag", "Esc"],
  ])
    list.append(node("dt", "", title), node("dd", "", key));
  dialog("Shortcuts", list);
}
async function exportFile(kind) {
  if (busy) return;
  busy = true;
  photo.stop();
  const s = state(),
    exp = kind === "sheet",
    p = node("progress", "");
  p.max = 1;
  p.value = 0;
  const d = dialog(exp ? "Setup sheet" : "Camera image", p);
  let canceled = false;
  d.onclose = () => {
    canceled = true;
  };
  let failed = false;
  try {
    const a = optics(s.camera).aspect,
      edge = exp ? 1200 : 2048;
    photo.resize(edge * Math.min(1, a), edge * Math.min(1, 1 / a));
    photo.set(s);
    while (photo.engine.busy && !canceled) {
      await new Promise(requestAnimationFrame);
      if (!canceled) photo.render(3);
    }
    if (!canceled) {
      const blob = await canvasBlob(exp ? sheet(s, $("#photo")) : $("#photo"));
      if (!canceled) download(blob, fileName(s) + (exp ? " - setup" : "") + ".png");
    }
  } catch {
    failed = true;
  } finally {
    busy = false;
    d.onclose = null;
    d.close();
    layoutPhoto();
    recalc();
    if (failed) error("Couldn't export image", "Reduce the number of lights or reload the browser.");
  }
}
function toggleStrip() {
  document.body.classList.toggle("compact");
  const hidden = document.body.classList.contains("compact");
  stripIcon.replaceChildren(icon(hidden ? "up" : "down"));
  stripIcon.setAttribute("aria-label", hidden ? "Show presets" : "Hide presets");
  stripIcon.dataset.tip = stripIcon.getAttribute("aria-label");
}
const undo = button("undo", "", () => historyMove(true), "Undo  ⌘Z");
const redo = button("redo", "", () => historyMove(false), "Redo  ⇧⌘Z");
const reset = button("reset", "Reset", () => load(setup(state().preset)), "Reset preset");
const open = () => $("#import").click();
const exportMenu = menu(
  "export",
  "Export",
  "Export",
  [
    [() => exportFile("image"), "Camera image", "photo", false, "PNG · 2048 px"],
    [() => exportFile("sheet"), "Setup sheet", "sheet", false, "PNG"],
    [() => save(state()), "Setup file", "save", false, ".setlight"],
  ],
  "primary",
);
$("#history").append(group(undo, redo), reset);
$("#actions").append(
  button("keyboard", "", shortcuts, "Shortcuts  ?"),
  button("folder", "Open", open, "Open setup  ⌘O"),
  button("save", "Save", () => save(state()), "Save setup  ⌘S"),
  exportMenu,
);
$("#title").onchange = (e) => edit(() => (state().title = e.target.value.trim() || state().title));
$("#title").onkeydown = (e) => {
  if (e.key === "Escape") e.target.value = state().title;
  if (["Escape", "Enter"].includes(e.key)) e.target.blur();
};
$("#import").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  try {
    if (file.size >= 100000) throw new Error();
    load(loadSetup(await file.text()));
  } catch {
    error("Couldn't open setup", "Choose a valid Setlight setup file.");
  }
};
for (let i = 0; i < 6; i++) {
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("transform", "rotate(" + i * 60 + " 16 16)");
  p.setAttribute("d", "M3 9A15 15 0 0 1 16 1h3l-5 8Z");
  $("#mark").append(p);
}
const setMobile = button("room", "Studio", () => {
  smallView = "set";
  setView("both");
});
const camMobile = button("camera", "Camera", () => {
  smallView = "monitor";
  setView("both");
});
const mobilePresets = menu(
  "movie",
  "Presets",
  "Lighting presets",
  Object.entries(presets).map(([k, name]) => [() => load(setup(k)), name]),
);
$("#mobile").append(setMobile, camMobile, mobilePresets);
const maxSet = button("expand", "", () => setView(view === "set" ? "both" : "set"), "Expand studio", "max");
const maxCam = button(
  "expand",
  "",
  () => setView(view === "monitor" ? "both" : "monitor"),
  "Expand camera",
  "max",
);
const angleButton = menu(null, "Perspective", "Studio view", () =>
  Object.entries(angles)
    .filter(([k]) => !["focus", "fit"].includes(k) && (k !== "light" || selected().type === "light"))
    .map(([k, n]) => [() => angle(k), n]),
);
const angleText = angleButton.querySelector("span");
const ruler = button(
  "ruler",
  "",
  () => {
    guides = !guides;
    updateBars();
    room.dirty();
  },
  "Guides",
);
const magnet = button(
  "snap",
  "",
  () => {
    snap = !snap;
    pressed(magnet, snap);
  },
  "Snap to 3 in or 5°",
);
const move = button("move", "Move", () => setMode("move"), "Move  G");
const rotate = button("rotate", "Rotate", () => setMode("rotate"), "Rotate  R");
const aim = button("aim", "Aim", () => setMode("aim"), "Aim  D");
const unitButton = button(
  null,
  "ft",
  () => {
    unit = unit === "ft" ? "m" : "ft";
    updateBars();
    inspector.render();
    room.dirty();
  },
  "Switch units",
);
$("#setbar").append(
  heading("room", "Studio"),
  spacer(),
  angleButton,
  button("focus", "", () => angle("fit"), "Fit all"),
  maxSet,
);
const meterText = label("", "readout");
$("#setfoot").append(group(move, rotate, aim), magnet, spacer(), meterText, ruler, unitButton);
const grid = button(
  "grid",
  "",
  () => {
    $("#thirds").toggleAttribute("hidden");
    updateBars();
  },
  "Composition grid  T",
);
const reference = button("snapshot", "", snapshot, "Capture or clear reference  B");
const compare = button("compare", "", showWipe, "Compare  C");
const frameButton = menu(
  null,
  "Bust",
  "Framing",
  Object.entries(frames).map(([k, name]) => [() => edit(() => frame(state(), k)), name]),
);
const info = label("", "distance");
info.dataset.tip = "Camera distance to face";
const rendering = label("", "rendering");
rendering.setAttribute("aria-hidden", "true");
$("#photobar").append(
  heading("camera", "Camera"),
  rendering,
  spacer(),
  frameButton,
  grid,
  group(reference, compare),
  maxCam,
);
$("#wipe").oninput = (e) => ($("#reference").style.clipPath = "inset(0 " + (100 - e.target.value) + "% 0 0)");
$("#photo").onclick = () => select("camera");
const formats = {
  lens: (v) => v + " mm",
  f: (v) => "ƒ/" + v,
  shutter: (v) => "1/" + v,
  iso: (v) => "ISO " + v,
};
const metadata = {};
for (const [key, title, values] of [
  ["lens", "Focal length", [12, 16, 20, 24, 28, 35, 50, 70, 85, 105, 135, 150, 200]],
  ["f", "Aperture", apertures],
  ["shutter", "Shutter", shutters],
  ["iso", "ISO", isos],
]) {
  const b = button(null, formats[key](state().camera[key]), null, title);
  metadata[key] = b;
  $("#photofoot").append(
    dropdown(
      b,
      values.map((v) => [v, formats[key](v)]),
      () => state().camera[key],
      (v) =>
        edit(() => {
          if (key === "lens") state().camera.frame = "";
          state().camera[key] = v;
        }),
    ),
  );
}
$("#photofoot").append(
  spacer(),
  info,
  button("histogram", "", (e) => meter(e.currentTarget, photo), "Histogram and light meter"),
  button("adjust", "", () => select("camera"), "Camera settings"),
);
const stripIcon = button("down", "", toggleStrip, "Hide presets");
$("#striphead").append(heading("movie", "Presets"), spacer(), stripIcon);
for (const [key, name] of Object.entries(presets)) {
  const b = button(null, name, () => load(setup(key)), null, "preset");
  const img = node("img", "");
  img.alt = "";
  img.draggable = false;
  img.src = "data:image/webp;base64," + previews[key];
  b.dataset.key = key;
  b.prepend(img);
  $("#presets").append(b);
}
$("#presets").onwheel = (e) => {
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) $("#presets").scrollLeft += e.deltaY;
};
document.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || busy || $("#dialog").open || e.target.closest(".popup") || !room) return;
  const text = e.target.matches("input:not([type=range])");
  if (text) return;
  const n = e.key.toLowerCase(),
    mod = e.metaKey || e.ctrlKey;
  const run = (fn) => {
    e.preventDefault();
    dismiss();
    fn();
  };
  if (room.drag && mod) {
    if (n === "z") {
      e.preventDefault();
      room.finish(true);
    }
    return;
  }
  if (mod) {
    if (n === "z") run(() => historyMove(!e.shiftKey));
    if (n === "y") run(() => historyMove(false));
    if (n === "s") run(() => save(state()));
    if (n === "o") run(open);
    return;
  }
  if (e.target.matches("input[type=range]") && n.startsWith("arrow")) return;
  if (e.target.closest("button") && n === " ") return;
  if (room.drag && n !== "escape") return;
  const cmds = {
    g: () => setMode("move"),
    r: () => setMode("rotate"),
    d: () => setMode("aim"),
    a: () => inspector.add.click(),
    backspace: remove,
    delete: remove,
    "?": shortcuts,
    1: () => angle("room"),
    2: () => angle("top"),
    3: () => angle("side"),
    f: () => angle("focus"),
    t: () => grid.click(),
    b: snapshot,
    c: () => compare.click(),
    " ": () => maxCam.click(),
    escape: () => {
      if (room.drag) room.finish(true);
      else if (mode !== "move") {
        api.tools.hide();
        setMode("move");
      } else if (api.tools.hide()) room.dirty();
      else if (view !== "both") setView("both");
    },
  };
  if (e.shiftKey && n === "d") run(duplicate);
  else if (cmds[n]) run(cmds[n]);
  else if (id === "camera" && ["+", "=", "-"].includes(n))
    run(() =>
      edit(() => {
        const c = state().camera;
        const mm = Math.max(12, Math.min(200, c.lens + (n === "-" ? -1 : 1)));
        if (c.lens !== mm) {
          c.frame = "";
          c.lens = mm;
        }
      }),
    );
  else if (n.startsWith("arrow") && id !== "paper")
    run(() =>
      edit(() => {
        const o = selected();
        const dir = n === "arrowup" || n === "arrowleft" ? -1 : 1;
        const key =
          n === "arrowleft" || n === "arrowright" ? "x" : e.shiftKey && o.type !== "model" ? "y" : "z";
        const step = (key === "y" ? -1 : 1) * dir * (snap ? 0.25 : 1 / 12);
        if (mode === "aim" && aimable(o)) {
          const p = aimPoint(state(), o);
          p[key] += step;
          aimAt(o, p);
        } else {
          manual(o, key);
          o[key] += step;
        }
      }),
    );
});
try {
  studio = new Studio();
  studio.set(state());
  photo = new Photo($("#photo"), studio, progress);
  room = new Room($("#room"), studio, api);
  api.tools = new StudioTools(api, room);
  inspector = new Inspector(api);
  installMenus(api, room, inspector, {
    angle,
    grid,
    reference,
    compare,
    exportFile,
    load,
    ruler,
    magnet,
    undo,
    redo,
    reset,
    open,
    shortcuts,
    stripIcon,
    busy: () => busy,
  });
  setView("both");
  redraw();
  angle("room");
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe($("#room"));
  resizeObserver.observe($("#mat"));
  for (const canvas of [$("#photo"), $("#room canvas")])
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      photo.stop();
      error("Graphics connection lost", "Reload the page to restore the studio.");
    });
} catch (e) {
  console.error(e);
  error("Couldn't start studio", "Enable hardware acceleration and WebGL 2, then reload the browser.");
}
