import "./closing.js";
import { loadFigure } from "./figure.js";
import { Studio } from "./studio.js";
import { Room } from "./room.js";
import { Photo } from "./photo.js";
import { setup, constrain, rad, face, V } from "./setup.js";
import { encodeSetup } from "./files.js";
import { icon } from "./icons.js";

const root = document.querySelector("#studio");
const $ = (q) => root.querySelector(q);
const all = (q) => [...root.querySelectorAll(q)];
const lights = all("[data-light]"),
  switches = all("[data-icon=power]"),
  sliders = all("input"),
  views = all("[data-view] button"),
  grid = $("[data-icon=grid]"),
  link = $("#open-setup"),
  toast = document.querySelector(".toast"),
  open = toast.querySelector("a");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const defaults = [-82, 120];

for (const item of all("[data-icon]")) item.prepend(icon(item.dataset.icon));

function initial() {
  const s = setup("soft");
  s.title = "Two-light portrait";
  s.paper.color = "#526786";
  Object.assign(s.model, { yaw: -36, suit: "#222635" });
  Object.assign(s.gear[0], { y: 7.6, size: 95, watts: 600, kelvin: 3600 });
  Object.assign(s.gear[1], { power: 65, watts: 1200, kelvin: 8500, gel: "#62c2ff" });
  return s;
}

async function start() {
  await loadFigure();
  let s = initial(),
    angles = [...defaults],
    selected = 0;
  const studio = new Studio(),
    photo = new Photo($("#portrait canvas"), studio, (progress) => {
      $("#portrait").setAttribute("aria-busy", progress < 1);
    });
  const room = new Room($("#room"), studio, {
    state: () => s,
    id: () => s.gear[selected].id,
    mode: () => "move",
    guides: () => true,
    length: (ft) => ft.toFixed(1) + " ft",
  });
  // Both panes scrub the same orbit. Leave wheel and vertical touch to the page.
  room.orbit.enabled = false;
  room.api.tools = { layout() {} };

  function position(top = false) {
    views.forEach((b, i) => b.setAttribute("aria-pressed", i === Number(top)));
    const center = top ? V(0, 0, 6) : V(-0.3, 4.15, 5.55);
    const dir = top ? V(0, 1, 0.0001) : V().setFromSphericalCoords(1, rad(72), rad(37));
    room.orbit.target.copy(center);
    room.camera.position.copy(center).addScaledVector(dir, top ? 25 : 21.2);
    room.orbit.update();
    room.dirty();
  }
  function controls() {
    const current = s.gear[selected];
    lights.forEach((button, i) => {
      const light = s.gear[i];
      button.setAttribute("aria-pressed", i === selected);
      switches[i].setAttribute("aria-pressed", light.enabled);
      button.querySelector("span").textContent = light.enabled ? light.power + "%" : "Off";
    });
    $(".sliders").setAttribute("aria-label", current.name);
    const angle = $("#angle");
    angle.min = selected ? 60 : -120;
    angle.max = selected ? 160 : 120;
    for (const input of sliders) {
      const id = input.id,
        value = id === "angle" ? angles[selected] : current[id];
      const text =
        id === "angle"
          ? value
            ? Math.abs(value) + "° " + (value < 0 ? "left" : "right")
            : "Front"
          : value + (id === "kelvin" ? " K" : "%");
      input.value = value;
      input.setAttribute("aria-valuetext", text);
      input.style.setProperty("--value", ((value - input.min) / (input.max - input.min)) * 100 + "%");
      input.previousElementSibling.textContent = text;
    }
  }

  let rendering = 0,
    revision = 0,
    motion = 0,
    visible = true;
  const target = face(s);
  function render() {
    rendering = 0;
    s.gear.forEach((light, i) => {
      const a = rad(angles[i]),
        distance = i ? 3.9 : 5;
      light.x = target.x + distance * Math.sin(a);
      light.z = target.z + distance * Math.cos(a);
    });
    constrain(s);
    studio.set(s);
    room.draw();
    photo.set(s, true);
    photo.start();
  }
  function change() {
    controls();
    if (!rendering) rendering = requestAnimationFrame(render);
  }
  async function updateLink() {
    if (rendering) {
      cancelAnimationFrame(rendering);
      render();
    }
    const id = ++revision;
    try {
      const encoded = await encodeSetup(s);
      if (id === revision) link.href = open.href = "/studio/#s=" + encoded;
    } catch {
      // Some WebGL browsers lack raw deflate streams for setup links.
      link.href = open.href = "/studio/";
      link.firstChild.textContent = "Open studio ";
    }
  }

  position();
  const width = Math.min(800, Math.max(480, $("#portrait").clientWidth * 2));
  photo.resize(width, width * 1.5);
  controls();
  render();
  await updateLink();
  const resize = new ResizeObserver(() => room.resize());
  resize.observe($("#room"));
  root.classList.add("live");
  root.inert = false;

  lights.forEach((button, i) =>
    button.addEventListener("click", () => {
      selected = i;
      controls();
      room.dirty();
    }),
  );
  switches.forEach((button, i) =>
    button.addEventListener("click", () => {
      s.gear[i].enabled = !s.gear[i].enabled;
      change();
      updateLink();
    }),
  );
  views.forEach((button, i) => button.addEventListener("click", () => position(i === 1)));
  grid.addEventListener("click", () => {
    const lines = $("#portrait svg");
    grid.setAttribute("aria-pressed", !lines.toggleAttribute("hidden"));
  });
  $("[data-icon=reset]").addEventListener("click", () => {
    s = initial();
    angles = [...defaults];
    selected = 0;
    change();
    updateLink();
  });
  function adjust(input) {
    const light = s.gear[selected];
    light.enabled = true;
    if (input.id === "angle") angles[selected] = +input.value;
    else light[input.id] = +input.value;
    change();
  }
  for (const input of sliders) {
    input.addEventListener("input", () => adjust(input));
    input.addEventListener("change", updateLink);
  }
  for (const view of all(".view")) {
    let x, from;
    view.addEventListener("pointerdown", (e) => {
      if (e.button || !e.isPrimary) return;
      view.setPointerCapture(e.pointerId);
      x = e.clientX;
      from = angles[selected];
    });
    view.addEventListener("pointermove", (e) => {
      if (!view.hasPointerCapture(e.pointerId)) return;
      const angle = $("#angle");
      angle.value = from + ((e.clientX - x) / view.clientWidth) * (angle.max - angle.min);
      adjust(angle);
    });
    view.addEventListener("lostpointercapture", updateLink);
  }

  // Offer the studio once, after a few seconds of use.
  let used = 0;
  const invite = () => (used ||= setTimeout(() => (toast.hidden = !visible), 4000));
  root.addEventListener("pointerdown", invite);
  root.addEventListener("input", invite);
  toast.querySelector("button").addEventListener("click", () => (toast.hidden = true));

  // One short move demonstrates the relationship between the two views.
  const stop = () => {
    if (!motion) return;
    cancelAnimationFrame(motion);
    motion = 0;
    updateLink();
  };
  if (!still.matches && scrollY < root.offsetTop) {
    const begin = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - begin) / 2100);
      angles[0] = defaults[0] + Math.round(47 * Math.sin(Math.PI * t) ** 2);
      change();
      motion = t < 1 ? requestAnimationFrame(step) : 0;
    };
    motion = requestAnimationFrame(step);
    root.addEventListener("pointerdown", stop, { capture: true, once: true });
    root.addEventListener("focusin", stop, { once: true });
    still.addEventListener("change", stop, { once: true });
  }
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) photo.start();
    else {
      toast.hidden = true;
      stop();
      photo.stop();
    }
  });
  visibility.observe(root);
  for (const canvas of all("canvas"))
    canvas.addEventListener("webglcontextlost", () => {
      cancelAnimationFrame(motion);
      cancelAnimationFrame(rendering);
      photo.stop();
      resize.disconnect();
      visibility.disconnect();
      fallback();
    });
}

function fallback() {
  toast.remove();
  root.inert = false;
  root.classList.remove("live");
  root.classList.add("unavailable");
  $(".inspector").inert = true;
  const message = document.createElement("p");
  message.textContent = "Live preview unavailable";
  link.replaceWith(message);
}
const ready = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return;
  ready.disconnect();
  start().catch(fallback);
});
ready.observe(root);
