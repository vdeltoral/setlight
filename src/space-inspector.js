import {
  $,
  button,
  heading,
  label,
  group,
  spacer,
  fields,
  picker,
  segment,
  node,
  pressed,
  dialog,
  error,
  toast,
} from "./ui.js";
import { spaces, space, paints, sides, openings, bounds, levels, directions, hasWindows } from "./spaces.js";
import { clock, parseClock } from "./weather.js";
import { setup } from "./setup.js";
import { loadSetup } from "./files.js";

const storageKey = "setlight.rooms.1";
function library() {
  const raw = localStorage.getItem(storageKey);
  return raw ? JSON.parse(raw) : [];
}
function write(list) {
  localStorage.setItem(storageKey, JSON.stringify(list));
}
const unavailable = () =>
  error("Couldn't save studio", "Browser storage is full or unavailable. Save the setup as a file.");
function saveStudio(s, render) {
  const input = node("input", "hex");
  input.maxLength = 36;
  input.required = true;
  input.setAttribute("aria-label", "Studio name");
  input.value = spaces[s.room.preset];
  const save = button(null, "Save", null, null, "primary");
  save.type = "submit";
  const form = node("form", "rename", input, save);
  const d = dialog("Save studio", form);
  input.select();
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return input.focus();
    try {
      const list = library();
      const n = list.findIndex((item) => item.name === name);
      if (n >= 0 && save.textContent !== "Replace") {
        save.textContent = "Replace";
        input.oninput = () => {
          save.textContent = "Save";
        };
        return;
      }
      const studio = { name, room: s.room, paper: s.paper };
      if (n < 0) list.push(studio);
      else list[n] = studio;
      write(list);
      d.close();
      render();
    } catch {
      d.close();
      unavailable();
    }
  };
}
export function studioControls(panel, reset) {
  const { api } = panel,
    s = api.state(),
    room = s.room;
  const box = $("#fields"),
    top = reset ? 0 : box.scrollTop;
  const render = () => panel.render(),
    ui = fields(api);
  panel.controls = ui;
  const block = (...items) => box.append(node("div", "block", ...items));
  $("#tabs").hidden = true;
  box.replaceChildren();
  $("#selection").replaceChildren(
    heading("room", "My Studio"),
    spacer(),
    room ? button("save", "Save", () => saveStudio(s, render), "Save studio") : label(""),
    button("close", "", () => api.select(api.id(), false), "Close My Studio"),
  );
  const pick = (r, paper) => {
    panel.slot = 0;
    panel.side = "back";
    api.edit(() => {
      s.room = r;
      if (paper) s.paper = paper;
      else if (r) {
        s.paper = {
          ...setup().paper,
          visible: !["loft", "home"].includes(r.preset),
          width: Math.min(11, r.width - 1),
        };
      } else s.paper.visible = true;
    });
    api.frameRoom();
    box.scrollTop = 0;
  };
  const presets = picker("Studio preset", spaces, room?.preset ?? "open", (key) => pick(space(key)));
  const show = ui.toggle(
    "Backdrop",
    () => s.paper.visible,
    (v) => (s.paper.visible = v),
  );
  block(ui.row("Studio preset", presets), show);
  if (room) {
    const factor = api.unit() === "m" ? 0.3048 : 1;
    const sizes = Object.entries({ width: "Width", length: "Length", height: "Height" }).map(
      ([key, name]) => {
        const [min, max] = bounds[key];
        const field = ui.numeric(
          "Room " + key,
          min * factor,
          max * factor,
          0.01,
          api.unit(),
          () => room[key] * factor,
          (v) => (room[key] = v / factor),
        );
        return node("div", "room-size", label(name), field);
      },
    );
    block(node("div", "room-sizes", ...sizes));
    const side = (panel.side ??= "back"),
      wall = room.walls[side],
      slots = wall.slots;
    const selectWall = (v) => {
      panel.side = v;
      panel.slot = 0;
      render();
    };
    const idx = (panel.slot = Math.min(panel.slot ?? 0, slots.length - 1));
    const materials = Object.fromEntries(
      Object.keys(paints).map((k) => [k, k === "grey" ? "Gray" : k[0].toUpperCase() + k.slice(1)]),
    );
    const paint = picker("Wall material", materials, wall.paint, (v) => api.edit(() => (wall.paint = v)));
    const swatch = label("", "sample");
    swatch.style.background = paints[wall.paint];
    paint.prepend(swatch);
    const bays = node("div", "wall-bays");
    bays.setAttribute("role", "group");
    bays.setAttribute("aria-label", sides[side] + " wall sections");
    const choose = (i) => {
      panel.slot = i;
      render();
      $("#fields .wall-bays button[aria-pressed=true]").focus({ preventScroll: true });
    };
    slots.forEach((kind, i) => {
      const b = pressed(
        button(null, "", () => choose(i), sides[side] + " section " + (i + 1) + " · " + openings[kind]),
        i === idx,
      );
      b.dataset.kind = kind;
      b.dataset.level = wall.levels[i];
      b.append(label("", "pane-symbol"));
      bays.append(b);
    });
    const counts = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [i + 2, String(i + 2)]));
    block(
      segment("Wall", sides, side, selectWall),
      ui.row("Material", paint),
      ui.row(
        "Sections",
        picker("Sections", counts, slots.length, (v) =>
          api.edit(() => {
            const n = +v;
            while (slots.length < n) {
              slots.push("wall");
              wall.levels.push("middle");
            }
            slots.length = n;
            wall.levels.length = n;
          }),
        ),
      ),
      bays,
      ui.row(
        "Section " + (idx + 1),
        picker("Opening", openings, slots[idx], (v) => api.edit(() => (slots[idx] = v))),
      ),
      ["small", "standard"].includes(slots[idx])
        ? ui.row(
            "Window height",
            picker("Window height", levels, wall.levels[idx], (v) => api.edit(() => (wall.levels[idx] = v))),
          )
        : null,
    );
    if (hasWindows(room))
      block(
        ui.slider(
          "Time of day",
          ...bounds.time,
          15,
          "",
          () => room.time,
          (v) => (room.time = v),
          "",
          720,
          { show: clock, parse: parseClock },
        ),
        ui.slider(
          "Cloud cover",
          ...bounds.clouds,
          1,
          "%",
          () => room.clouds,
          (v) => (room.clouds = v),
          "",
          100,
        ),
        ui.row(
          "Back wall faces",
          picker("Back wall faces", directions, room.facing, (v) => api.edit(() => (room.facing = +v))),
        ),
        ui.slider(
          "Daylight",
          ...bounds.daylight,
          1,
          "%",
          () => room.daylight,
          (v) => (room.daylight = v),
          "",
          65,
        ),
      );
    ui.refresh();
  } else {
    const options = node("div", "studio-options");
    for (const key of ["white", "home", "loft", "black"]) {
      const r = space(key);
      const b = button("room", spaces[key], () => pick(r));
      b.append(
        spacer(),
        label(
          [r.width, r.length, r.height]
            .map((v) => (api.unit() === "m" ? +(v * 0.3048).toFixed(1) : v))
            .join(" × ") +
            " " +
            api.unit(),
          "muted",
        ),
      );
      options.append(b);
    }
    block(options);
  }
  let saved;
  try {
    saved = library();
  } catch {
    saved = [];
  }
  if (Array.isArray(saved) && saved.length) {
    const list = node("div", "studio-options");
    saved.forEach(({ name, room, paper }, i) => {
      const load = () => {
        try {
          const copy = loadSetup(JSON.stringify({ ...setup(), room, paper }));
          pick(copy.room, copy.paper);
        } catch {
          error("Couldn't open studio", "The saved studio is invalid.");
        }
      };
      const remove = () => {
        try {
          const entries = library(),
            n = entries.findIndex((x) => x.name === name);
          if (n < 0) return render();
          const [removed] = entries.splice(n, 1);
          write(entries);
          render();
          toast("Studio deleted", "Undo", () => {
            try {
              const list = library();
              if (!list.some((x) => x.name === name)) {
                list.splice(i, 0, removed);
                write(list);
              }
              if (panel.editingRoom) render();
            } catch {
              unavailable();
            }
          });
        } catch {
          unavailable();
        }
      };
      list.append(group(button("folder", name, load), button("trash", "", remove, "Delete " + name)));
    });
    block(heading("folder", "Saved studios"), list);
  }
  box.scrollTop = top;
  const active = box.querySelector(".wall-bays button[aria-pressed=true]");
  if (active)
    active.parentElement.scrollLeft =
      active.offsetLeft - (active.parentElement.clientWidth - active.offsetWidth) / 2;
}
