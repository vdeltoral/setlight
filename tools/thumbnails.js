import { Studio } from "../src/studio.js";
import { setup, presets } from "../src/setup.js";
import { Photo } from "../src/photo.js";
import { loadFigure } from "../src/figure.js";

loadFigure().then(() => {
  const studio = new Studio();
  const photo = new Photo(document.querySelector("#photo"), studio);
  photo.resize(192, 288);
  window.make = async (key) => {
    const s = setup(key);
    studio.set(s);
    photo.set(s);
    for (let i = 0; i < 16; i++) {
      photo.render(8);
      await new Promise(requestAnimationFrame);
    }
    return photo.canvas.toDataURL("image/webp", 0.91).split(",")[1];
  };
  window.keys = Object.keys(presets);
});
