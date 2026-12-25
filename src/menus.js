import { $, contextMenu, dismiss } from "./ui.js";
import {
  add,
  aimable,
  aimAt,
  find,
  frame,
  frames,
  isSnoot,
  manual,
  pose,
  poses,
  presets,
  roleNames,
  setup,
  toggleFocus,
} from "./setup.js";
import { save } from "./files.js";
import { MAC } from "./keys.js";

const runButton = (b, title, glyph, key) => [() => b.click(), title, glyph, b.disabled, key];
const position = (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};

export function installMenus(api, room, inspector, actions) {
  const {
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
  } = actions;
  const current = () => find(api.state(), api.id());
  const inspect = (id, tab = "settings") => {
    if (inspector.editingRoom || api.id() !== id) api.select(id, false);
    inspector.tab = tab;
    inspector.render(true);
  };
  const show = (anchor, p, title, items) => {
    contextMenu(anchor, { ...p, title }, items);
  };
  const history = () => [
    runButton(undo, "Undo", "undo", "⌘Z"),
    runButton(redo, "Redo", "redo", "⇧⌘Z"),
    runButton(reset, "Reset preset", "reset"),
  ];
  const exports = () => [
    [() => exportFile("image"), "Export image", "photo"],
    [() => exportFile("sheet"), "Export setup sheet", "sheet"],
  ];
  const saveCurrent = () => [() => save(api.state()), "Save setup", "save", false, "⌘S"];
  const framing = () =>
    Object.entries(frames).map(([k, name]) => [() => api.edit(() => frame(api.state(), k)), name, "camera"]);
  const views = () => [
    [() => angle("fit"), "Fit all", "focus"],
    ...["room", "top", "side", "front"].map((key, i) => [
      () => angle(key),
      ["Perspective", "Top", "Side", "Front"][i],
      "room",
      false,
      i < 3 ? String(i + 1) : "",
    ]),
    null,
    runButton(ruler, api.guides() ? "Hide guides" : "Show guides", "ruler"),
    runButton(magnet, api.snap() ? "Disable snapping" : "Enable snapping", "snap"),
  ];
  function objectItems(o) {
    const items = [];
    if (o.visible !== false) {
      items.push(
        [() => api.setMode("move"), "Move", "move", false, "G"],
        [() => api.setMode("rotate"), "Rotate", "rotate", false, "R"],
      );
      if (aimable(o)) items.push([() => api.setMode("aim"), "Aim", "aim", false, "D"]);
      items.push([() => angle("focus"), "Frame selection", "focus", false, "F"]);
      if (o.type === "light") items.push([() => angle("light"), "From light", "light"]);
      items.push(null);
    }
    items.push([() => inspect(o.id), roleNames[o.type] + " settings", "adjust"]);
    if (o.visible !== false) items.push([() => inspect(o.id, "position"), "Transform", "move"]);
    if (aimable(o)) {
      if (o.track || o.aim) items.push([() => api.edit(() => manual(o, "yaw")), "Release target", "aim"]);
      if (!o.track)
        items.push([
          () =>
            api.edit(() => {
              o.track = true;
              o.aim = null;
              if (o.type === "camera") o.frame = "";
            }),
          o.type === "light" ? "Aim at face" : "Track model",
          "aim",
        ]);
    }
    if (isSnoot(o))
      items.push([
        () => api.edit(() => toggleFocus(api.state(), o)),
        o.focus ? "Autofocus" : "Lock focus",
        "lens",
      ]);
    if (o.type === "camera") items.push(null, ...framing());
    if (o.type === "model") {
      items.push(null);
      for (const [key, name] of Object.entries(poses))
        items.push([() => api.edit(() => pose(api.state(), key)), name, o.pose === key ? "check" : "model"]);
    }
    if (o.type === "paper") {
      items.push([
        () => {
          inspect(o.id);
          $("#fields .colorwell").click();
        },
        "Paper color",
        "paper",
      ]);
    }
    if (o.enabled !== undefined) {
      const gear = api.state().gear;
      const full =
        gear.length >= 24 || (o.type === "light" && gear.filter((x) => x.type === "light").length >= 12);
      items.push(
        null,
        [() => api.edit(() => (o.enabled = !o.enabled)), o.enabled ? "Turn off" : "Turn on", "power"],
        ...(o.type === "light"
          ? [[() => api.toggleSolo(o.id), api.solo() === o.id ? "End solo" : "Solo", "solo", false, "S"]]
          : []),
        [api.duplicate, "Duplicate", "copy", full, "⇧D"],
        [api.remove, "Remove", "trash", false, "⌫"],
      );
    }
    return items;
  }
  const menuFor = (anchor, p, o, extra = []) => {
    if (o.id !== api.id()) {
      api.select(o.id, false);
      if (!anchor.isConnected) anchor = $("#list .object[aria-pressed=true]");
    }
    show(anchor, p, o.name || roleNames[o.type], [...extra, ...objectItems(o)]);
  };
  api.objectMenu = (anchor) => menuFor(anchor, position(anchor), current());

  function studioMenu(e, p) {
    const o = current();
    if (e.target.closest("[data-handle],[data-axis],.target-coordinates,.quick,.rotation"))
      return menuFor(room.root, p, o);
    const hit = room.hit(e, true),
      owner = room.pick(e, hit);
    const extra = [];
    if (aimable(o) && hit && owner === hit.object.userData.owner && owner !== o.id) {
      extra.push(
        [
          () => {
            if (api.id() !== o.id) api.select(o.id, false);
            api.edit(() => aimAt(o, hit.point));
          },
          o.type === "camera" ? "Aim camera here" : "Aim light here",
          "aim",
        ],
        null,
      );
    }
    if (owner) return menuFor(room.root, p, find(api.state(), owner), extra);
    if (hit) {
      const gear = api.state().gear;
      const addHere = (type, mod) => () => {
        api.edit(() => {
          const s = api.state();
          const id = add(s, type, mod);
          const added = find(s, id);
          added.x = hit.point.x;
          added.z = hit.point.z;
          api.select(id);
        });
      };
      const full = gear.length >= 24,
        max = full || gear.filter((a) => a.type === "light").length >= 12;
      extra.push(
        [addHere("light", "octa"), "Add light here", "light", max],
        [addHere("light", "spot"), "Add snoot here", "lens", max],
        [addHere("flat"), "Add V-flat here", "flat", full],
        [addHere("bounce"), "Add reflector here", "bounce", full],
        null,
      );
    } else extra.push([() => inspector.add.click(), "Add equipment", "plus", false, "A"], null);
    show(room.root, p, "Studio", [...extra, ...views()]);
  }

  function openAt(e, key = false) {
    const target = e.target;
    const p = key ? position(target) : { x: e.clientX, y: e.clientY };
    const anchor = target.closest("button,[tabindex],input") || room.root;
    if (target.closest(".dial-cell")) {
      const o = current(),
        cell = target.closest(".dial-cell"),
        key = cell.dataset.control,
        title = cell.querySelector(".dial-name").textContent;
      const items = [];
      const lens = key === "lens",
        beam = key === "beam",
        value = lens ? setup(api.state().preset).camera.lens : 0;
      items.push(
        [
          () =>
            api.edit(() => {
              manual(o, key);
              o[key] = value;
            }),
          (lens || beam ? "Reset " : "Zero ") + title.toLowerCase(),
          "reset",
          o[key] === value,
        ],
        runButton(magnet, api.snap() ? "Disable snapping" : "Enable snapping", "snap"),
      );
      return show(anchor, p, title, items);
    }
    if (target.closest("#stage")) {
      if (key || !target.closest("#room")) return menuFor(anchor, p, current());
      return studioMenu(e, p);
    }
    const row = target.closest("#list .group")?.querySelector(".object");
    if (row) return menuFor(row, p, find(api.state(), row.dataset.id));
    if (target.closest("#equipment")) return show(inspector.add, p, "Add equipment", inspector.items());
    if (target.closest("#inspector")) return menuFor(anchor, p, current());
    if (target.closest("#monitor"))
      return show(anchor, p, "Camera preview", [
        [() => inspect("camera"), "Camera settings", "adjust"],
        ...framing(),
        null,
        [toggleGrid, showGrid() ? "Hide grid" : "Show grid", "grid", false, "T"],
        runButton(
          reference,
          $("#reference canvas").dataset.saved ? "Clear reference" : "Capture reference",
          "snapshot",
          "B",
        ),
        runButton(compare, $("#reference").hidden ? "Show comparison" : "Hide comparison", "compare", "C"),
        null,
        ...exports(),
      ]);
    if (target.closest("#shots")) {
      const shot = shots.items.find((s) => s.id === target.closest(".shot")?.dataset.shot);
      return show(
        anchor,
        p,
        shot?.name || "Shots",
        shot ? shotItems(shot) : [[saveShot, "Save shot", "plus", false, "N"]],
      );
    }
    if (target.closest("#strip")) {
      const preset = target.closest(".preset")?.dataset.key;
      const items = preset
        ? [
            [() => applyPreset(preset), "Load " + presets[preset], "movie"],
            [() => save(setup(preset)), "Save preset as file", "save"],
            null,
          ]
        : [];
      show(anchor, p, "Presets", [
        ...items,
        saveCurrent(),
        runButton(stripIcon, stripIcon.dataset.tip, "movie"),
      ]);
      return;
    }
    if (target.closest("#set")) return show(anchor, p, "Studio", views());
    if (target.closest("#bar,#mobile"))
      return show(anchor, p, "Setup", [
        ...history(),
        null,
        [open, "Open setup", "folder", false, "⌘O"],
        saveCurrent(),
        ...exports(),
        null,
        [shortcuts, "Shortcuts", "keyboard", false, "?"],
        [about, "About Setlight", "room"],
      ]);
  }

  // macOS can send contextmenu on press. Wait for release to distinguish it from panning.
  let secondary = null,
    handled = null;
  const eligible = (e) =>
    !actions.busy() &&
    !e.target.closest("input:not([type=range]),textarea,[contenteditable],dialog,.popup") &&
    e.target.closest("#workspace,#bar,aside");
  document.addEventListener(
    "pointerdown",
    (e) => {
      handled = null;
      if (
        !eligible(e) ||
        !e.target.closest("#room") ||
        (e.button !== 2 && !(MAC && e.ctrlKey && e.button === 0))
      )
        return;
      secondary = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target, moved: false };
    },
    true,
  );
  document.addEventListener(
    "pointermove",
    (e) => {
      if (secondary?.id === e.pointerId && Math.hypot(e.clientX - secondary.x, e.clientY - secondary.y) > 4)
        secondary.moved = true;
    },
    true,
  );
  document.addEventListener("pointercancel", () => (secondary = null), true);
  document.addEventListener(
    "pointerup",
    (e) => {
      if (secondary?.id !== e.pointerId) return;
      const { x, y, target, moved } = secondary;
      secondary = null;
      handled = { x: e.clientX, y: e.clientY, t: performance.now() };
      if (!moved && Math.hypot(e.clientX - x, e.clientY - y) <= 4) {
        setTimeout(
          () => openAt({ target: target.isConnected ? target : room.root, clientX: x, clientY: y }),
          0,
        );
      }
    },
    true,
  );
  document.addEventListener(
    "contextmenu",
    (e) => {
      if (e.target.closest(".popup")) {
        e.preventDefault();
        return;
      }
      if (!eligible(e)) return;
      e.preventDefault();
      if (
        secondary ||
        (handled &&
          performance.now() - handled.t < 550 &&
          Math.hypot(handled.x - e.clientX, handled.y - e.clientY) < 5)
      )
        return;
      openAt(e);
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && eligible(e)) {
        e.preventDefault();
        dismiss();
        openAt(e, true);
      }
    },
    true,
  );
}
