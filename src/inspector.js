import {
  $,
  dismiss,
  button,
  node,
  group,
  fields,
  spacer,
  heading,
  label,
  menu,
  segment,
  pressed,
  picker,
  pop,
} from "./ui.js";
import { studioControls } from "./space-inspector.js";
import { icon } from "./icons.js";
import { dial } from "./dial.js";
import { meteredEV } from "./light.js";
import { fullReading, setFullReading } from "./emitters.js";
import {
  at,
  add,
  clearance,
  face,
  aimAt,
  aimable,
  aimPoint,
  manual,
  objects,
  find,
  cameraFocus,
  depthOfField,
  minCameraFocus,
  light,
  setup,
  roleNames,
  faces,
  builds,
  styles,
  outfits,
  paperGap,
  axes,
  clampYaw,
  mods,
  grids,
  takesGrid,
  dimensions,
  beamAngle,
  isSnoot,
  focusDistance,
  toggleFocus,
  minFocus,
  maxFocus,
  sensors,
  optics,
  pose,
  poses,
  frame,
  frames,
  fullOutput,
  isos,
  apertures,
  shutters,
  finishes,
  rad,
  deg,
} from "./setup.js";
let initial;
const mapOf = (arr, fn) => Object.fromEntries(arr.map((x) => [x, fn(x)]));
const dims = (l) => {
  const m = dimensions(l),
    a = Math.round(m.width * 12),
    b = Math.round(m.height * 12);
  return (a === b ? a : a + " × " + b) + "″";
};
const glyph = (o) =>
  o.type === "light"
    ? { square: "softbox", strip: "strip", softbox: "softbox", octa: "octa", umbrella: "umbrella" }[o.mod] ||
      "light"
    : o.type;
const name = (o) => o.name || roleNames[o.type];
export function sub(o, length) {
  switch (o.type) {
    case "light":
      return o.mode === "led" ? o.power + "%" : o.stops ? "1/" + 2 ** o.stops : "1/1";
    case "model":
      return poses[o.pose] + (o.pose === "stand" ? " · " + length(o.height) : "");
    case "camera":
      return o.lens + " mm";
    case "paper":
      return "";
    case "bounce":
      return finishes[o.finish];
    case "flat":
      return finishes[o.finish];
    default:
      return "";
  }
}
const palettes = {
  paper: [
    "#ffffff",
    "#dad9d4",
    "#949494",
    "#525256",
    "#202024",
    "#101013",
    "#e2c9ad",
    "#b19482",
    "#99554c",
    "#6d2a42",
    "#b78792",
    "#e5b65a",
    "#5e6751",
    "#366661",
    "#3c7088",
    "#334360",
    "#4e485e",
    "#a294bf",
  ],
  gel: [
    "#ffffff",
    "#fff0c7",
    "#ffae67",
    "#ff6c47",
    "#ff3838",
    "#f456a7",
    "#ac6cff",
    "#675eff",
    "#4698ff",
    "#80daff",
    "#54fdd3",
    "#92ec7b",
  ],
  skin: ["#f3ceb3", "#e8b699", "#d69b7e", "#b87857", "#935940", "#623928"],
  suit: ["#f6f4ef", "#9a9ea2", "#425565", "#18171d", "#8a3c43", "#395649"],
  hair: ["#c69a6a", "#854834", "#604031", "#38211b", "#201918", "#141414"],
};
function colors(api, o, key, title, inline = false) {
  const palette = palettes[key] || palettes.paper;
  const swatch = (color, onClick, desc) => {
    const b = button("check", "", onClick, desc, "swatch");
    b.style.setProperty("--color", color);
    return b;
  };
  const choices = () =>
    node(
      "div",
      "colors",
      ...palette.map((hex) =>
        pressed(
          swatch(
            hex,
            () => {
              dismiss();
              api.edit(() => (o[key] = hex));
            },
            title + " " + (key === "suit" ? ({ "#f6f4ef": "white", "#18171d": "black" }[hex] ?? hex) : hex),
          ),
          o[key] === hex,
        ),
      ),
    );
  const b = button(null, o[key].toUpperCase(), null, title + " color", "colorwell");
  const dot = label("", "sample");
  dot.style.background = o[key];
  b.prepend(dot);
  b.onclick = () => {
    const hex = node("input", "hex");
    hex.maxLength = 7;
    hex.value = o[key];
    hex.setAttribute("aria-label", "Hex color");
    const square = label("", "chip");
    const groupEl = node("div", "colorpop", group(square, hex));
    const sliders = [];
    const sync = () => {
      square.style.background = dot.style.background = o[key];
      b.querySelector("span:last-child").textContent = o[key].toUpperCase();
      if (document.activeElement !== hex) hex.value = o[key].toUpperCase();
      sliders.forEach((r, i) => {
        r.value = parseInt(o[key].slice(1 + i * 2, 3 + i * 2), 16);
        r.style.setProperty("--fill", (100 * r.value) / 255 + "%");
      });
    };
    hex.onfocus = () => {
      hex.select();
      api.begin();
    };
    hex.oninput = () => {
      if (/^#?[a-f0-9]{6}$/i.test(hex.value)) {
        o[key] = "#" + hex.value.slice(-6).toLowerCase();
        api.change();
        sync();
      }
    };
    hex.onblur = () => {
      sync();
      api.end();
    };
    hex.onkeydown = (e) => {
      if (e.key === "Enter") hex.blur();
    };
    for (const channel of ["Red", "Green", "Blue"]) {
      const r = node("input", "rgb");
      Object.assign(r, { type: "range", min: 0, max: 255 });
      r.setAttribute("aria-label", channel);
      r.oninput = () => {
        api.begin();
        o[key] = "#" + sliders.map((r) => (+r.value).toString(16).padStart(2, "0")).join("");
        api.change();
        sync();
      };
      r.onchange = () => api.end();
      sliders.push(r);
      groupEl.append(group(label(channel), r));
    }
    groupEl.append(choices());
    sync();
    pop(b, groupEl);
    hex.focus({ preventScroll: true });
  };
  return node("div", "palette", node("div", "row", label(title), b), inline ? choices() : null);
}
export class Inspector {
  constructor(api) {
    initial = { light: light(), camera: setup().camera };
    this.api = api;
    this.tab = "settings";
    const addItem = (type, mod) => () => api.edit(() => api.select(add(api.state(), type, mod)));
    this.items = () => {
      const gear = api.state().gear;
      const full = gear.length >= 24,
        max = full || gear.filter((o) => o.type === "light").length >= 12;
      return [
        [addItem("light", "octa"), "Octabox", "octa", max],
        [addItem("light", "softbox"), "Softbox", "softbox", max],
        [addItem("light", "strip"), "Stripbox", "strip", max],
        [addItem("light", "umbrella"), "Umbrella", "umbrella", max],
        [addItem("light", "hard"), "Hard light", "light", max],
        [addItem("light", "spot"), "Optical snoot", "lens", max],
        [addItem("flat"), "V-flat", "flat", full],
        [addItem("bounce"), "Reflector", "bounce", full],
        [addItem("flag"), "Flag", "flag", full],
      ];
    };
    this.add = menu("plus", "Add", "Add equipment  A", this.items, "primary");
    this.myStudio = button("room", "My Studio", () => {
      this.editingRoom = !this.editingRoom;
      api.tools.hide();
      api.refreshRoom();
      this.render(true);
    });
    $("#scenebar").append(heading("scene", "Scene"), spacer(), this.myStudio, this.add);
  }
  list() {
    const api = this.api,
      s = api.state(),
      id = api.id(),
      list = $("#list");
    const top = list.scrollTop;
    list.replaceChildren();
    for (const o of objects(s)) {
      const b = pressed(
        button(glyph(o), name(o), () => api.select(o.id), null, "object"),
        !this.editingRoom && o.id === id,
      );
      b.dataset.id = o.id;
      const value = label(sub(o, api.length), "meta");
      b.append(spacer(), value);
      const g = group(b);
      if (o.enabled !== undefined) {
        const sw = pressed(
          button(
            "power",
            "",
            () => api.edit(() => (o.enabled = !o.enabled)),
            (o.enabled ? "Turn off " : "Turn on ") + name(o),
            "power",
          ),
          o.enabled,
        );
        if (!o.enabled) g.classList.add("off");
        if (api.solo() && o.type === "light" && o.id !== api.solo()) g.classList.add("dimmed");
        g.append(sw);
      } else if (o.type === "paper") {
        g.append(
          pressed(
            button(
              "power",
              "",
              () => api.edit(() => (o.visible = !o.visible)),
              o.visible ? "Hide backdrop" : "Show backdrop",
              "power",
            ),
            o.visible,
          ),
        );
        const dot = label("", "sample");
        dot.style.background = o.color;
        b.append(dot);
      }
      list.append(g);
    }
    list.scrollTop = top;
    if (this.prevId !== id) {
      list.querySelector("[aria-pressed=true].object")?.scrollIntoView({ block: "nearest" });
      this.tab = api.mode() === "aim" && aimable(find(s, id)) ? "position" : "settings";
    }
  }
  refresh() {
    this.controls?.refresh();
    const s = this.api.state();
    for (const el of $("#list").querySelectorAll(".object")) {
      const o = find(s, el.dataset.id);
      if (o) el.querySelector(".meta").textContent = sub(o, this.api.length);
    }
  }
  render(reset = false) {
    const api = this.api,
      s = api.state(),
      id = api.id(),
      o = find(s, id),
      c = s.camera,
      box = $("#fields");
    if (!o) return;
    this.list();
    pressed(this.myStudio, !!this.editingRoom);
    if (this.editingRoom) return studioControls(this, reset);
    const top = reset || this.prevId !== id ? 0 : box.scrollTop;
    this.prevId = id;
    const gear = o.enabled !== undefined;
    const selection = $("#selection");
    selection.replaceChildren();
    if (gear) {
      const input = node("input", "objectname");
      input.value = name(o);
      input.maxLength = 30;
      input.setAttribute("aria-label", "Object name");
      input.onchange = () => {
        if (input.value.trim()) api.edit(() => (o.name = input.value.trim()));
        else input.value = o.name;
      };
      input.onkeydown = (e) => {
        if (e.key === "Escape") input.value = o.name;
        if (["Escape", "Enter"].includes(e.key)) input.blur();
      };
      const duplicate = button("copy", "", api.duplicate, "Duplicate  ⇧D");
      duplicate.disabled =
        s.gear.length >= 24 || (o.type === "light" && s.gear.filter((l) => l.type === "light").length >= 12);
      selection.append(
        icon(glyph(o), 18),
        input,
        spacer(),
        o.type === "light"
          ? pressed(
              button("solo", "", () => api.toggleSolo(o.id), "Solo  S"),
              api.solo() === o.id,
            )
          : "",
        duplicate,
        button("trash", "", api.remove, "Remove  ⌫"),
      );
    } else selection.append(heading(glyph(o), name(o)));
    const tabs = $("#tabs");
    tabs.replaceChildren();
    tabs.hidden = false;
    if (!tabs.hidden)
      tabs.append(
        segment(
          "Inspector",
          {
            settings:
              o.type === "camera"
                ? "Camera"
                : o.type === "model"
                  ? "Model"
                  : o.type === "light"
                    ? "Light"
                    : o.type === "paper"
                      ? "Backdrop"
                      : "Surface",
            position: "Transform",
          },
          this.tab,
          (v) => {
            this.tab = v;
            this.render(true);
          },
        ),
      );
    box.replaceChildren();
    const ui = fields(api);
    this.controls = ui;
    const { row, read, slider, numeric, toggle } = ui;
    const select = (title, map, key, fn) =>
      row(
        title,
        picker(title, map, key, (v) => api.edit(() => fn(v))),
      );
    const choose = (title, key, map) =>
      select(title, map, o[key], (v) => (o[key] = typeof o[key] === "number" ? +v : v));
    const range = (title, key, min, max, unit, step = 1, style = "") =>
      slider(
        title,
        min,
        max,
        step,
        unit,
        () => o[key],
        (v) => (o[key] = v),
        style,
        initial[o.type]?.[key],
      );
    const factor = api.unit() === "m" ? 0.3048 : 1;
    const measure = (title, key, lo, hi) =>
      slider(
        title,
        lo * factor,
        hi * factor,
        0.01,
        api.unit(),
        () => o[key] * factor,
        (v) => (o[key] = v / factor),
      );
    const section = (...kids) => box.append(node("div", "block", ...kids));
    const focusControl = () => {
      const lens = o === c;
      if (!lens && !isSnoot(o)) return null;
      const get = () => (lens ? cameraFocus(s) : focusDistance(s, o));
      const set = (v) => {
        o.focus = v;
      };
      const min = lens ? minCameraFocus : minFocus;
      const ring = dial(api, {
        get,
        set,
        spec: () => ({
          title: lens ? "Camera focus" : "Snoot focus",
          min,
          max: maxFocus,
          log: true,
          step: 0.01,
          format: (v) => +(v * factor).toFixed(v * factor < 10 ? 2 : 1) + " " + api.unit(),
        }),
      });
      ui.sync(ring.refresh);
      const entry = numeric(
        "Focus distance",
        min * factor,
        maxFocus * factor,
        0.01,
        api.unit(),
        () => get() * factor,
        (v) => set(v / factor),
      );
      return node(
        "div",
        "snoot",
        ring.el,
        node(
          "div",
          "focus-fields",
          toggle(
            lens ? "Focus on eyes" : "Autofocus",
            () => !o.focus,
            () => (lens ? (c.focus = c.focus ? 0 : +get().toFixed(2)) : toggleFocus(s, o)),
          ),
          row("Focus", entry),
        ),
      );
    };
    const following = () =>
      toggle(
        "Stay on target when moved",
        () => o.follow,
        (v) => (o.follow = v),
      );
    const beam = () =>
      beamAngle(o)
        ? slider(
            "Beam angle",
            10,
            100,
            1,
            "°",
            () => beamAngle(o),
            (v) => (o.beam = v),
          )
        : null;
    const lens = () =>
      slider(
        "Focal length",
        12,
        200,
        1,
        "mm",
        () => c.lens,
        (v) => {
          c.lens = v;
          c.frame = "";
        },
      );
    const mode = (title, map, key, fn) => segment(title, map, key, (v) => api.edit(() => fn(v)));
    const tracking = () =>
      toggle(
        o.type === "bounce"
          ? "Aim between key and face"
          : o.type === "camera"
            ? "Track model"
            : "Aim at face",
        () => o.track,
        (v) => {
          o.track = v;
          if (aimable(o)) o.aim = null;
          if (o === c) c.frame = "";
        },
      );
    if (this.tab === "position" && !tabs.hidden) {
      const unit = api.unit(),
        k = unit === "m" ? 0.3048 : 1;
      const coord = (key, target = false) =>
        numeric(
          key.toUpperCase() + (target ? " target" : " position"),
          (key === "y" ? 0 : -140) * k,
          (key === "y" ? 30 : key === "x" ? 140 : 160) * k,
          0.01,
          "",
          () => (target ? aimPoint(s, o) : o)[key] * k,
          (v) => {
            if (target) {
              const p = aimPoint(s, o);
              p[key] = v / k;
              aimAt(o, p);
              return;
            }
            manual(o, key);
            o[key] = v / k;
          },
          "coord",
          key,
        );
      const keys = ["x", "y", "z"];
      section(
        row("Position", label(unit, "muted")),
        node("div", "coordinates", ...keys.map((t) => coord(t))),
      );
      if (aimable(o)) {
        const status = label("", "muted");
        ui.sync(
          () => (status.textContent = (o.track ? "Tracking" : o.aim ? "Fixed" : "Free") + " · " + unit),
        );
        section(
          row("Target", status),
          node("div", "coordinates", ...keys.map((t) => coord(t, true))),
          tracking(),
          o.type === "light" ? following() : null,
        );
      }
      const angles = ["model", "paper"].includes(o.type) ? ["yaw"] : ["yaw", "tilt", "roll"];
      section(
        ...angles.map((a) =>
          slider(
            { yaw: "Pan", tilt: "Tilt", roll: "Roll" }[a],
            a === "tilt" ? -90 : -180,
            a === "tilt" ? 90 : 180,
            1,
            "°",
            () => o[a],
            (v) => {
              manual(o, a);
              o[a] = v;
            },
          ),
        ),
      );
      if (o.type === "bounce") section(tracking());
      if (o === c) section(lens());
      if (o.type === "light")
        section(
          beam(),
          focusControl(),
          slider(
            "Stand offset",
            -6 * k,
            6 * k,
            0.01,
            unit,
            () => o.boom * k,
            (v) => (o.boom = v / k),
          ),
        );
      if (o.grounded !== undefined)
        section(
          toggle(
            "Rest on floor",
            () => o.grounded,
            (v) => (o.grounded = v),
          ),
        );
      if (!["model", "paper"].includes(o.type))
        section(
          read("Distance to face", () => api.length(at(o).distanceTo(face(s)))),
          read("Floor clearance", () => api.length(Math.max(0, o.y - clearance(o)))),
        );
      else if (s.paper.visible) section(read("Backdrop gap", () => api.length(Math.abs(paperGap(s)))));
    } else if (o.type === "light") {
      section(
        select(
          "Modifier",
          Object.fromEntries(Object.entries(mods).map(([k, m]) => [k, m.label])),
          o.mod,
          (mod) => {
            if (o.mod !== mod) {
              o.beam = 0;
              o.output = 0;
              if (!mods[mod].gobo) o.focus = 0;
              o.mod = mod;
              if (!takesGrid(o)) o.grid = 0;
            }
          },
        ),
        takesGrid(o) ? choose("Grid", "grid", grids) : null,
        focusControl(),
        beam(),
        slider(
          "Size",
          30,
          180,
          1,
          "%",
          () => o.size,
          (v) => (o.size = v),
          "",
          100,
        ),
        read("Face size", () => dims(o)),
      );
      const led = o.mode === "led";
      const reading = led ? "Full power" : "Full power f-stop · ISO 100";
      section(
        mode("Source", { led: "Continuous", flash: "Strobe" }, o.mode, (v) => {
          if (o.mode !== v) o.output = 0;
          o.mode = v;
        }),
        !isSnoot(o)
          ? mode(
              "Output basis",
              { rated: "Rated", meter: "Meter at 1 m" },
              o.output ? "meter" : "rated",
              (v) => (o.output = v === "meter" ? fullOutput(o) : 0),
            )
          : null,
        o.output
          ? row(
              reading,
              numeric(
                reading,
                led ? 1 : 0.1,
                led ? 99999999 : 4096,
                led ? 1 : 0.1,
                led ? "lux" : "",
                () => fullReading(o),
                (v) => setFullReading(o, v),
                "photometric",
              ),
            )
          : led
            ? range("Rated power", "watts", 1, 2400, "W")
            : range("Flash energy", "ws", 1, 2400, "Ws"),
        led
          ? range("Output", "power", 0, 100, "%")
          : choose(
              "Power",
              "stops",
              mapOf([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], (i) => "1/" + 2 ** i),
            ),
        range("Temperature", "kelvin", 2000, 10000, "K", 50, "temp"),
        colors(api, o, "gel", "Gel"),
      );
      const distance = () => face(s).distanceTo(at(o));
      const release = () => {
        if (o.aim && !o.follow) o.aim = null;
      };
      const polar = (d, az) => {
        const f = face(s),
          above = o.y - f.y,
          flat = Math.sqrt(Math.max(0.001, d * d - above * above));
        // Swing the light around the face as if on a boom, at the same angle to it.
        release();
        if (!o.track && !o.aim) o.yaw = clampYaw(o.yaw + az - angle());
        o.x = f.x + flat * Math.sin(rad(az));
        o.z = f.z + flat * Math.cos(rad(az));
      };
      const angle = () => {
        const d = at(o).sub(face(s));
        return deg(Math.atan2(d.x, d.z));
      };
      const k = api.unit() === "m" ? 0.3048 : 1;
      section(
        tracking(),
        following(),
        slider(
          "Height",
          0,
          12 * k,
          0.01,
          api.unit(),
          () => o.y * k,
          (v) => {
            manual(o, "y");
            o.y = v / k;
          },
        ),
        slider(
          "Distance to face",
          0.5 * k,
          25 * k,
          0.01,
          api.unit(),
          () => distance() * k,
          (v) => {
            release();
            const f = face(s),
              d = at(o)
                .sub(f)
                .normalize()
                .multiplyScalar(v / k)
                .add(f);
            o.x = d.x;
            o.y = d.y;
            o.z = d.z;
          },
        ),
        slider("Side angle", -180, 180, 1, "°", angle, (v) => polar(distance(), v)),
      );
    } else if (o.type === "camera") {
      const framing = mode("Framing", frames, c.frame, (v) => frame(s, v));
      ui.sync(() => Object.keys(frames).forEach((key, i) => pressed(framing.children[i], c.frame === key)));
      section(
        select(
          "Sensor",
          mapOf(Object.keys(sensors), (k) => sensors[k][0]),
          c.sensor,
          (v) => {
            c.sensor = v;
            c.frame = "";
          },
        ),
        lens(),
        read("Full frame equivalent", () => +(c.lens * optics(c).crop).toFixed(1) + " mm"),
        mode("Orientation", { tall: "Portrait", wide: "Landscape" }, c.landscape ? "wide" : "tall", (v) => {
          c.landscape = v === "wide";
          if (c.frame) frame(s, c.frame);
        }),
        framing,
        read("Camera height", () => api.length(c.y)),
        read("Distance to face", () => api.length(at(c).distanceTo(face(s)))),
      );
      section(
        choose(
          "Aperture",
          "f",
          mapOf(apertures, (x) => "f/" + x),
        ),
        choose(
          "Shutter",
          "shutter",
          mapOf(shutters, (x) => "1/" + x + " s"),
        ),
        choose("ISO", "iso", mapOf(isos, String)),
        range("Exposure", "ev", -5, 5, "EV", 0.1),
        button("bolt", "Auto exposure", () => api.edit(() => (c.ev = meteredEV(api.visible()) ?? c.ev))),
        range("White balance", "wb", 2000, 10000, "K", 50, "temp"),
        toggle(
          "Black and white",
          () => c.mono,
          (v) => (c.mono = v),
        ),
      );
      section(
        focusControl(),
        read("In focus", () => {
          const [near, far] = depthOfField(s);
          return api.length(near) + " to " + (isFinite(far) ? api.length(far) : "∞");
        }),
      );
      section(
        label("Same diagonal angle of view", "muted"),
        ...Object.entries(sensors)
          .filter(([k]) => k !== c.sensor)
          .map(([sensor, [name]]) =>
            read(name, () => +((c.lens * optics(c).crop) / optics({ ...c, sensor }).crop).toFixed(1) + " mm"),
          ),
      );
    } else if (o.type === "model") {
      const metric = api.unit() === "m",
        units = metric ? 30.48 : 12;
      const height = slider(
        "Standing height",
        Math.ceil(4.5 * units),
        Math.floor(7 * units),
        1,
        metric ? "cm" : "in",
        () => o.height * units,
        (v) => pose(s, o.pose, v / units),
      );
      if (!metric) {
        const value = label("", "height-value");
        height.querySelector(".number").before(value);
        ui.sync(() => (value.textContent = api.length(o.height)));
      }
      section(
        select("Pose", poses, o.pose, (v) => pose(s, v)),
        height,
        range("Turn", "yaw", -180, 180, "°"),
        s.paper.visible
          ? slider(
              "Backdrop gap",
              0,
              Math.max(24, s.room?.length ?? 0) * factor,
              0.01,
              api.unit(),
              () => Math.abs(paperGap(s)) * factor,
              (v) => {
                const gap = paperGap(s),
                  dir = axes(s.paper).forward;
                const step = ((gap < 0 ? -1 : 1) * v) / factor - gap;
                o.x += dir.x * step;
                o.z += dir.z * step;
              },
            )
          : null,
      );
      section(
        choose("Face", "face", faces),
        choose("Body type", "build", builds),
        choose("Hairstyle", "hairstyle", styles),
        choose("Outfit", "outfit", outfits),
      );
      section(
        colors(api, o, "skin", "Skin", true),
        colors(api, o, "hair", "Hair", true),
        colors(api, o, "suit", "Clothing", true),
      );
    } else if (o.type === "paper") {
      section(
        toggle(
          "Backdrop",
          () => o.visible,
          (v) => (o.visible = v),
        ),
        colors(api, o, "color", "Paper", true),
      );
      section(
        measure("Width", "width", 4, 32),
        measure("Roll height", "y", 2, 30),
        measure("Floor length", "length", 2, 32),
      );
    } else {
      if (o.type === "flat")
        section(
          mode("Facing side", { white: "White", black: "Black" }, o.finish, (v) => (o.finish = v)),
          range("Opening", "open", 15, 180, "°"),
          read("Panel size", () => (factor === 1 ? "3 × 6.8 ft" : "0.91 × 2.07 m")),
        );
      if (o.type === "bounce")
        section(choose("Surface", "finish", finishes), range("Diameter", "size", 12, 72, "in"), tracking());
      if (o.type === "flag") section(read("Size", () => (factor === 1 ? "3 × 4 ft" : "0.91 × 1.22 m")));
      section(
        toggle(
          "Rest on floor",
          () => o.grounded,
          (v) => (o.grounded = v),
        ),
      );
    }
    box.scrollTop = top;
  }
}
