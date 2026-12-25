import { node, label, heading, button, pop, dismiss } from "./ui.js";
export function meter(trigger, photo) {
  const panel = node("div", "meter");
  const graph = node("canvas", "histogram");
  graph.width = 512;
  graph.height = 190;
  graph.setAttribute("aria-label", "RGB histogram");
  const ctx = graph.getContext("2d"),
    input = node("canvas", "");
  input.width = photo.canvas.width;
  input.height = photo.canvas.height;
  const read = input.getContext("2d", { willReadFrequently: true });
  const levels = node("div", "row");
  const title = heading("histogram", "Histogram");
  const close = button("close", "", () => dismiss(true), "Close");
  const draw = () => {
    photo.clean(() => read.drawImage(photo.canvas, 0, 0, input.width, input.height));
    const a = read.getImageData(0, 0, input.width, input.height).data;
    const sums = Array.from({ length: 3 }, () => new Uint32Array(256));
    let lo = 0,
      hi = 0;
    for (let i = 0; i < a.length; i += 4) {
      for (let j = 0; j < 3; j++) sums[j][a[i + j]]++;
      if (Math.max(a[i], a[i + 1], a[i + 2]) === 255) hi++;
      if (Math.max(a[i], a[i + 1], a[i + 2]) === 0) lo++;
    }
    ctx.clearRect(0, 0, 512, 190);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffffff30";
    for (let i = 1; i < 4; i++) ctx.fillRect(128 * i, 0, 1, 190);
    ctx.globalCompositeOperation = "lighter";
    const peak = Math.max(...sums.flatMap((v) => Array.from(v)), 1);
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = ["#f93939aa", "#39e572aa", "#4a81efaa"][c];
      for (let i = 0; i < 256; i++) {
        const h = 182 * Math.sqrt(sums[c][i] / peak);
        ctx.fillRect(i * 2, 190 - h, 2, h);
      }
    }
    const pct = (x) => ((400 * x) / a.length).toFixed(1) + "%";
    levels.replaceChildren(label("Black " + pct(lo)), label("Clipped " + pct(hi)));
  };
  panel.append(node("div", "row", title, close), graph, levels);
  const rows = photo.lighting.readings();
  const high = Math.max(0, ...rows.map((v) => v.signal));
  if (rows.length) {
    panel.append(
      node("h2", "", "Estimated light at face"),
      label(high ? "Strongest direct light = 0 EV" : "No direct light", "muted"),
    );
    for (const row of rows) {
      const stops = row.signal ? Math.round(10 * Math.log2(row.signal / high)) / 10 : null;
      panel.append(
        node(
          "div",
          "row",
          label(row.name),
          label(
            stops === null
              ? "No direct light"
              : stops.toFixed(1) +
                  " EV · " +
                  (row.aperture < 0.1 ? "< f/0.1" : "f/" + row.aperture.toFixed(1)),
          ),
        ),
      );
    }
  }
  pop(trigger, panel);
  if (!panel.isConnected) return;
  close.focus({ preventScroll: true });
  draw();
  if (photo.engine.busy) {
    const final = () => {
      if (panel.isConnected) {
        if (photo.engine.busy) requestAnimationFrame(final);
        else draw();
      }
    };
    requestAnimationFrame(final);
  }
}
