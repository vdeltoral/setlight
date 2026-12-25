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
  paperGap,
  isolate,
  isPristine,
  mirror,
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
  toast,
  $,
} from "./ui.js";
import { fileName, save, loadSetup, download, canvasBlob, sheet, encodeSetup, decodeSetup } from "./files.js";
import { Shots, LIMIT } from "./shots.js";
import { keys } from "./keys.js";

import { roomExample, modelExample } from "./examples.js";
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
  busy = false,
  solo = null,
  quality = 1;
const shots = new Shots();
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
  solo: () => solo,
  toggleSolo,
  visible: () => isolate(state(), solo),
  unit: () => unit,
  camera: () => photo.camera,
  frameRoom: () => angle("room"),
  editingRoom: () => inspector?.editingRoom,
  refreshRoom: () => room.dirty(),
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
  reset.disabled = isPristine(state());
}
function recalc() {
  request = 0;
  const s = isolate(state(), solo);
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
  if (solo && !find(state(), solo)) solo = null;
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
function applyPreset(key) {
  const current = state(),
    next = setup(key);
  if (current.room) {
    next.room = structuredClone(current.room);
    next.paper = structuredClone(current.paper);
  } else {
    for (const prop of ["visible", "x", "y", "z", "yaw"]) next.paper[prop] = current.paper[prop];
  }
  const original = setup(current.preset).model;
  for (const prop of ["face", "build", "hairstyle", "outfit", "skin", "hair", "suit", "height"])
    if (current.model[prop] !== original[prop]) next.model[prop] = current.model[prop];
  load(constrain(next));
}
function load(s, how = edit) {
  inspector.editingRoom = false;
  api.tools.hide();
  mode = "move";
  solo = null;
  how(() => {
    doc.state = s;
    id = s.gear[0]?.id || "model";
  });
  if (view === "set") setView("both");
  angle("room");
}
function toggleSolo(next) {
  solo = solo === next ? null : next;
  redraw();
}
function select(next, quick = true) {
  inspector.editingRoom = false;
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
  if (inspector.editingRoom) select(id, false);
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
  $("#scene").style.setProperty("--aspect", aspect);
  const ratio = quality * Math.min(Math.max(devicePixelRatio, 1.35), 2, 1440 / Math.max(w, h));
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
          : current.type === "model" && state().paper.visible
            ? length(Math.abs(paperGap(state()))) + " to paper"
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
  pressed(overlays, showGrid() || !!photo?.view.overlay);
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
  photo.clean(() => canvas.getContext("2d").drawImage(orig, 0, 0));
  compareReference();
}
function compareReference() {
  const canvas = $("#reference canvas");
  canvas.dataset.saved = "yes";
  $("#reference").hidden = $("#wipe").hidden = true;
  $("#wipe").value = 50;
  $("#reference").style.clipPath = "inset(0 50% 0 0)";
  pressed(reference, true);
  compare.disabled = false;
  showWipe();
}
function shortcuts() {
  const list = node("dl", "shortcuts");
  for (const [title, key] of [
    ["Undo", "⌘Z"],
    ["Redo", "⇧⌘Z"],
    ["Save setup", "⌘S"],
    ["Open setup", "⌘O"],
    ["Save shot", "N"],
    ["Add equipment", "A"],
    ["Duplicate", "⇧D"],
    ["Remove", "Delete"],
    ["Solo light", "S"],
    ["Mirror setup", "M"],
    ["Move / Rotate", "G  /  R"],
    ["Aim", "D"],
    ["Context menu", "Right click / ⇧F10"],
    ["Camera focal length", "−  /  +"],
    ["Raise or lower", "⇧ drag"],
    ["Rotate", "⌥ drag"],
    ["Snap to 3 in or 5°", "⌘ drag"],
    ["Reset a slider", "Double-click"],
    ["Nudge", "Arrow keys"],
    ["Orbit", "Drag empty space"],
    ["Pan", "Right drag"],
    ["Studio zoom", "Scroll"],
    ["Perspective / Top / Side", "1   /   2   /   3"],
    ["Frame selection", "F"],
    ["Camera / Split view", "Space"],
    ["Camera grid", "T"],
    ["False color / Clipping", "E"],
    ["Capture / Clear reference", "B"],
    ["Compare", "C"],
    ["Cancel drag", "Esc"],
  ])
    list.append(node("dt", "", title), node("dd", "", keys(key)));
  dialog("Shortcuts", list, node("div", "actions", button(null, "About Setlight", about)));
}
function about() {
  const source = node("a", "", "Source on GitHub");
  source.href = "https://github.com/vdeltoral/setlight";
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  const text = node("pre", "license-text", $("#licenses").content.textContent);
  text.tabIndex = 0;
  dialog("About Setlight", node("div", "license-links", source), text);
}
async function exportFile(kind) {
  if (busy) return;
  busy = true;
  photo.stop();
  const s = isolate(state(), solo),
    exp = kind === "sheet",
    p = node("progress", "");
  p.max = 1;
  p.value = 0;
  const { overlay } = photo.view;
  photo.view.overlay = 0;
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
    photo.view.overlay = overlay;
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
const settled = async () => {
  if (view === "set") setView("both");
  const limit = performance.now() + 4000;
  do await new Promise(requestAnimationFrame);
  while (photo.engine.busy && performance.now() < limit);
};
async function saveShot() {
  if (busy || saveShot.waiting) return;
  if (shots.items.length >= LIMIT) {
    error("Shot limit reached", "Delete a shot to make room for another.");
    return;
  }
  saveShot.waiting = true;
  try {
    await settled();
    const { width, height } = $("#photo"),
      k = Math.min(1, 720 / Math.max(width, height)),
      canvas = node("canvas", "");
    canvas.width = Math.round(width * k);
    canvas.height = Math.round(height * k);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    photo.clean(() => ctx.drawImage($("#photo"), 0, 0, canvas.width, canvas.height));
    shots.add(isolate(state(), solo), canvas.toDataURL("image/jpeg", 0.86));
    setStrip("shots");
    $("#shots").scrollLeft = 1e6;
  } catch {
    error(
      "Couldn't save shot",
      "Browser storage is full or unavailable. Delete a shot or save a setup file.",
    );
  } finally {
    saveShot.waiting = false;
  }
}
async function compareShot(shot) {
  const img = new Image();
  img.src = shot.image;
  await img.decode();
  if (Math.abs(img.width / img.height - optics(state().camera).aspect) > 0.02) {
    error("Couldn't compare shot", "Match the camera orientation and sensor to the shot.");
    return;
  }
  smallView = "monitor";
  setView(view === "set" ? "both" : view);
  const canvas = $("#reference canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext("2d").drawImage(img, 0, 0);
  compareReference();
}
function renameShot(shot) {
  const input = node("input", "hex");
  input.value = shot.name;
  input.maxLength = 48;
  input.setAttribute("aria-label", "Shot name");
  const form = node("form", "rename", input, button(null, "Rename", null, null, "primary"));
  form.lastChild.type = "submit";
  form.onsubmit = (e) => {
    e.preventDefault();
    if (input.value.trim()) shots.rename(shot.id, input.value.trim());
    $("#dialog").close();
  };
  dialog("Rename shot", form);
  input.select();
}
const openShot = (shot) => load(structuredClone(shot.setup));
const shotItems = (shot) => [
  [() => openShot(shot), "Open", "photo"],
  [() => compareShot(shot), "Compare", "compare"],
  [() => renameShot(shot), "Rename", "edit"],
  [() => save(shot.setup), "Save as file", "save"],
  null,
  [
    () => {
      const restore = shots.remove(shot.id);
      toast("Shot deleted", "Undo", restore);
    },
    "Delete",
    "trash",
  ],
];
function drawShots() {
  const nav = $("#shots"),
    left = nav.scrollLeft;
  const tile = button("plus", "Save shot", saveShot, "Save shot  N", "preset save");
  nav.replaceChildren(tile);
  for (const shot of shots.items) {
    const b = button(null, shot.name, () => openShot(shot), null, "preset"),
      img = node("img", ""),
      more = menu("more", "", "Actions for " + shot.name, () => shotItems(shot), "more");
    img.src = shot.image;
    img.alt = "";
    img.draggable = false;
    b.prepend(img);
    const cell = node("div", "shot", b, more);
    cell.dataset.shot = shot.id;
    nav.append(cell);
  }
  nav.scrollLeft = left;
  shotsTab.querySelector("span").textContent = "Shots" + (shots.items.length ? " " + shots.items.length : "");
}
function setStrip(tab) {
  document.body.dataset.strip = tab;
  pressed(presetsTab, tab === "presets");
  pressed(shotsTab, tab === "shots");
  if (document.body.classList.contains("compact")) toggleStrip();
}
const linkFor = async (s) => {
  // Keep local folder names out of shared links from the standalone app.
  const url =
    location.protocol === "file:"
      ? "https://setlight.deltoralmedia.com/studio/"
      : location.href.split("#")[0];
  return url + "#s=" + (await encodeSetup(s));
};
async function copyLink() {
  const link = linkFor(state());
  try {
    // Safari requires the write to start inside the click.
    if (window.ClipboardItem)
      await navigator.clipboard.write([
        new ClipboardItem({ "text/plain": link.then((text) => new Blob([text], { type: "text/plain" })) }),
      ]);
    else await navigator.clipboard.writeText(await link);
    toast("Link copied");
  } catch {
    const input = node("input", "hex");
    input.readOnly = true;
    input.value = await link;
    input.setAttribute("aria-label", "Setup link");
    dialog("Setup link", node("div", "rename", input));
    input.select();
  }
}
// Opening a link is one undoable step. It replaces the autosaved setup only
// after an edit, so a visitor's own work survives looking at someone else's.
async function openHash() {
  const [, kind, value] = /^#(s|preset|room|model)=([\w-]+)$/.exec(location.hash) || [];
  if (!kind) return;
  try {
    const s =
      kind === "s"
        ? await decodeSetup(value)
        : kind === "room"
          ? roomExample(value)
          : kind === "model"
            ? modelExample(value)
            : Object.hasOwn(presets, value) && setup(value);
    if (!s) return;
    load(s, (fn) => {
      doc.end();
      doc.begin();
      fn();
      doc.end();
      redraw();
    });
    if (kind === "room") inspector.myStudio.click();
    if (kind === "model") select("model", false);
  } catch {
    error("Couldn't open link", "The link is incomplete or invalid. Copy it again from the original setup.");
  } finally {
    window.history.replaceState(null, "", location.pathname + location.search);
  }
}
const showGrid = () => !$("#thirds").hasAttribute("hidden");
function toggleGrid() {
  $("#thirds").toggleAttribute("hidden");
  updateBars();
}
const legends = [
  null,
  [
    ["#5c299e", "Black"],
    ["#1f5cdb", "Shadow"],
    ["#40b852", "Mid gray"],
    ["#f28cad", "Light skin"],
    ["#fad633", "Highlight"],
    ["#ed2924", "Clipped"],
  ],
  [
    ["#1f5cdb", "Black"],
    ["#ed2924", "Clipped"],
  ],
];
function setOverlay(n) {
  photo.view.overlay = n;
  photo.repaint();
  const legend = $("#legend");
  legend.hidden = !n;
  legend.replaceChildren(
    ...(legends[n] || []).map(([color, name]) => {
      const dot = label("", "sample");
      dot.style.background = color;
      return node("span", "", dot, name);
    }),
  );
  updateBars();
}
const overlayItems = () => [
  [toggleGrid, "Composition grid", showGrid() ? "check" : "grid", false, "T"],
  null,
  ...["No overlay", "False color", "Clipping"].map((name, n) => [
    () => setOverlay(n),
    name,
    (photo.view.overlay || 0) === n ? "check" : ["photo", "histogram", "adjust"][n],
    false,
    n === 1 ? "E" : "",
  ]),
];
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
    ...(location.protocol === "file:" ? [] : [null, [copyLink, "Copy link", "link"]]),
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
  Object.entries(presets).map(([k, name]) => [() => applyPreset(k), name]),
);
const mobileShots = menu("photo", "Shots", "Saved shots", () => [
  [saveShot, "Save shot", "plus"],
  ...(shots.items.length ? [null] : []),
  ...shots.items.map((shot) => [() => openShot(shot), shot.name, "photo"]),
]);
$("#mobile").append(setMobile, camMobile, mobileShots, mobilePresets);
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
  button("mirror", "", () => edit(() => mirror(state())), "Mirror setup  M"),
  maxSet,
);
const meterText = label("", "readout");
$("#setfoot").append(group(move, rotate, aim), magnet, spacer(), meterText, ruler, unitButton);
const overlays = menu("grid", "", "Overlays", overlayItems);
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
  overlays,
  group(reference, compare),
  maxCam,
);
$("#wipe").oninput = (e) => ($("#reference").style.clipPath = "inset(0 " + (100 - e.target.value) + "% 0 0)");
$("#photo").onclick = () => {
  // Beside the studio on a small screen, the photograph opens the camera view.
  if ($("#photobar").offsetParent) select("camera");
  else camMobile.click();
};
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
const presetsTab = button("movie", "Presets", () => setStrip("presets"));
const shotsTab = button("photo", "Shots", () => setStrip("shots"));
$("#striphead").append(presetsTab, shotsTab, spacer(), stripIcon);
setStrip("presets");
shots.onchange = drawShots;
drawShots();
for (const [key, name] of Object.entries(presets)) {
  const b = button(null, name, () => applyPreset(key), null, "preset");
  const img = node("img", "");
  img.alt = "";
  img.draggable = false;
  img.src = "data:image/webp;base64," + previews[key];
  b.dataset.key = key;
  b.prepend(img);
  $("#presets").append(b);
}
for (const nav of [$("#presets"), $("#shots")])
  nav.onwheel = (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) nav.scrollLeft += e.deltaY;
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
    t: toggleGrid,
    e: () => setOverlay(((photo.view.overlay || 0) + 1) % 3),
    n: saveShot,
    m: () => edit(() => mirror(state())),
    s: () => selected().type === "light" && toggleSolo(id),
    b: snapshot,
    c: () => compare.click(),
    " ": () => maxCam.click(),
    escape: () => {
      if (inspector.editingRoom) select(id, false);
      else if (room.drag) room.finish(true);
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
  else if (n.startsWith("arrow"))
    run(() =>
      edit(() => {
        const o = selected();
        const dir = n === "arrowup" || n === "arrowleft" ? -1 : 1;
        const key = n === "arrowleft" || n === "arrowright" ? "x" : e.shiftKey ? "y" : "z";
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
    toggleGrid,
    showGrid,
    shotItems,
    saveShot,
    shots,
    reference,
    compare,
    exportFile,
    applyPreset,
    ruler,
    magnet,
    undo,
    redo,
    reset,
    open,
    shortcuts,
    about,
    stripIcon,
    busy: () => busy,
  });
  photo.onslow = () => {
    if (quality <= 0.5 || busy) return;
    quality *= 0.75;
    layoutPhoto();
  };
  setView("both");
  redraw();
  angle("room");
  openHash();
  addEventListener("hashchange", openHash);
  document.body.classList.add("ready");
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe($("#room"));
  resizeObserver.observe($("#mat"));
  for (const canvas of [$("#photo"), $("#room canvas")]) {
    let timer;
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      photo.stop();
      timer = setTimeout(
        () =>
          error(
            "Graphics connection lost",
            "Reload the page to restore the studio. The setup is saved.",
            button("reset", "Reload", () => location.reload(), null, "primary"),
          ),
        2500,
      );
    });
    canvas.addEventListener("webglcontextrestored", () => {
      clearTimeout(timer);
      $("#dialog").close();
      photo.view.clearPreview();
      photo.view.count = 0;
      photo.start();
      room.dirty();
    });
  }
} catch (e) {
  console.error(e);
  error("Couldn't start studio", "Enable hardware acceleration and WebGL 2, then reload the browser.");
}
