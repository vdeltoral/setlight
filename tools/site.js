import { Room } from "../src/room.js";
import { roomExample, modelExample } from "../src/examples.js";
import { Studio } from "../src/studio.js";
import { setup, presets, light, face, rad, constrain, V, aimAt, at } from "../src/setup.js";
import { Photo } from "../src/photo.js";
import { loadFigure } from "../src/figure.js";

loadFigure().then(() => {
  const studio = new Studio();
  const canvas = document.querySelector("#photo");
  const photo = new Photo(canvas, studio);
  async function render(s, w, h, quality, overlay = 0, bare = false) {
    studio.set(s);
    photo.resize(w, h);
    photo.view.overlay = overlay;
    photo.set(s);
    // The key light passes in front of the camera, where its stand would show.
    if (bare)
      for (const { id } of s.gear) {
        const { stand } = studio.parts.get(id).userData;
        if (stand) stand.visible = false;
      }
    while (photo.engine.busy) {
      photo.render(3);
      await new Promise(requestAnimationFrame);
    }
    return canvas.toDataURL("image/webp", quality).split(",")[1];
  }
  // One key light travels around the model, from behind one shoulder to the other.
  window.hero = (angle, tall) => {
    const s = setup("soft"),
      f = face(s);
    s.model.yaw = tall ? 0 : -14;
    s.paper.width = 32;
    s.paper.color = "#5d5c5e";
    const key = light("key", "Key light", "softbox", 0, 0, 0, 100, 5200);
    Object.assign(key, {
      x: f.x + 5.4 * Math.sin(rad(angle)),
      y: 7.2,
      z: f.z + 5.4 * Math.cos(rad(angle)),
      size: 90,
      watts: 520,
    });
    const rims = [-1, 1].map((side) =>
      light("rim" + side, "Rim light", "strip", 5 * side, 6.2, 2.4, 0, 6500),
    );
    for (const rim of rims) Object.assign(rim, { power: 34, watts: 300 });
    s.gear = [key, ...rims];
    Object.assign(s.camera, {
      landscape: !tall,
      lens: 85,
      f: 5.6,
      ev: 0.85,
      x: 0,
      y: 5,
      z: tall ? 14.4 : 13,
    });
    aimAt(s.camera, tall ? V(0, 4.62, f.z) : V(-1.02, 4.86, f.z));
    constrain(s);
    return render(s, tall ? 900 : 1920, tall ? 1400 : 1200, 0.88, 0, true);
  };
  window.preset = (key) => render(setup(key), 640, 960, 0.84);
  window.aperture = (f) => {
    const s = setup("soft");
    // Dim strips behind the model show how far the background blurs.
    s.paper.width = 32;
    Object.assign(s.camera, {
      landscape: true,
      lens: 85,
      f,
      ev: 2 * Math.log2(f / 4),
      x: 0.4,
      y: 5.2,
      z: 10.6,
    });
    aimAt(s.camera, V(-0.42, 5.12, 5.2));
    const strips = [-2.6, -1.75, -0.95].map((x, i) => {
      const l = light("strip" + i, "Strip", "strip", x, 5.4 - i * 0.25, 0.9 + i * 0.25, 6, 3400 + i * 500);
      return Object.assign(l, { size: 45, watts: 100 });
    });
    s.gear = [s.gear[0], ...strips];
    for (const l of strips) aimAt(l, at(s.camera));
    constrain(s);
    return render(s, 1200, 800, 0.88);
  };
  window.exposure = (overlay) => render(setup("butterfly"), 800, 1000, 0.88, overlay);
  window.model = (key) => render(modelExample(key), 720, 1080, 0.92);
  let room, s;
  window.space = (key) => {
    s = roomExample(key);
    studio.set(s);
    if (!room) {
      const root = document.createElement("div");
      root.innerHTML = "<canvas></canvas><svg></svg>";
      root.style.cssText = "width:1440px;height:1100px;position:relative";
      document.body.append(root);
      room = new Room(root, studio, {
        state: () => s,
        id: () => null,
        mode: () => "move",
        guides: () => true,
      });
      room.api.tools = { layout() {} };
    }
    room.angle("room", false);
    room.draw();
    return room.r.domElement.toDataURL("image/webp", 0.94).split(",")[1];
  };
  window.keys = Object.keys(presets);
});
