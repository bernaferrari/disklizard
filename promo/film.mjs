import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";
import { once } from "node:events";
GlobalFonts.registerFromPath(
  "../packages/app/node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "Inter",
);
const [map, tiles, clean, icon] = await Promise.all(
  [
    ...["storage-map", "storage-tiles", "cleanup-review"].map(
      (n) => "../docs/screenshots/" + n + "-dark.png",
    ),
    "../packages/desktop/icons/source/disklizard-master.png",
  ].map((p) => loadImage(p)),
);
// Reconstruct the unselected row by removing its hover tint.
const plain = createCanvas(clean.width, clean.height),
  ctx = plain.getContext("2d");
ctx.drawImage(clean, 0, 0);
const row = ctx.getImageData(0, 964, 2160, 109);
for (let i = 0; i < row.data.length; i += 4) {
  const a = clampTint(row.data[i]);
  for (let j = 0; j < 3; j++)
    row.data[i + j] = [35, 36, 41][j] + a * (row.data[i + j] - [35, 36, 41][j]);
}
function clampTint(v) {
  return Math.min(1, Math.max(0, (v - 48) / 45));
}
ctx.putImageData(row, 0, 964);
const W = +process.env.WIDTH || 1920,
  H = (W * 9) / 16,
  canvas = createCanvas(W, H),
  c = canvas.getContext("2d");
c.scale(W / 1920, W / 1920);
const tau = Math.PI * 2,
  ink = "#101015",
  white = "#faf9ff",
  pink = "#f094c1",
  blue = "#89bcff",
  mint = "#78e6e2",
  bg = "#232429";
let t;
const clamp = (x) => Math.max(0, Math.min(1, x)),
  mix = (a, b, k) => a + (b - a) * k;
const ease = (x) => x * x * x * (10 + x * (-15 + 6 * x)),
  p = (a, b) => ease(clamp((t - a) / (b - a))),
  out = (a, d = 0.7) => 1 - (1 - clamp((t - a) / d)) ** 4;
function layer(alpha, fn) {
  if (alpha <= 0) return;
  c.save();
  c.globalAlpha *= alpha;
  fn();
  c.restore();
}
function box(x, y, w, h, r, color) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  if (color) {
    c.fillStyle = color;
    c.fill();
  }
}
function words(s, x, y, size, color = white, weight = 650, align = "left") {
  c.font = weight + " " + size + "px Inter";
  c.letterSpacing = -0.053 * size + "px";
  c.textAlign = align;
  c.fillStyle = color;
  c.fillText(s, x, y);
}
function line(a, ...args) {
  let k = out(a);
  layer(k, () => {
    c.translate(0, 68 * (1 - k));
    words(...args);
  });
}
function glow(x, y, r, color) {
  let g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + "00");
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
function crop(im, sx, sy, w, h, x, y, z, r = 0) {
  layer(1, () => {
    if (r) {
      box(x, y, w * z, h * z, r);
      c.clip();
    }
    c.drawImage(im, sx * 3.6, sy * 3.6, w * 3.6, h * 3.6, x, y, w * z, h * z);
  });
}
function card(x, y, w, h, r, fn) {
  layer(1, () => {
    c.shadowColor = "#0009";
    c.shadowBlur = (55 * W) / 1920;
    c.shadowOffsetY = (24 * W) / 1920;
    box(x, y, w, h, r, bg);
  });
  layer(1, () => {
    box(x, y, w, h, r);
    c.clip();
    fn();
  });
  box(x, y, w, h, r);
  c.strokeStyle = "#ffffff25";
  c.lineWidth = 2;
  c.stroke();
}
function pointer(x, y, a) {
  let k = p(a - 0.09, a) - p(a, a + 0.16);
  layer(1, () => {
    c.translate(x, y);
    c.scale(1 - k * 0.2, 1 - k * 0.2);
    if (t >= a && t < a + 0.48)
      layer(1 - p(a, a + 0.48), () => {
        c.strokeStyle = mint;
        c.lineWidth = 4;
        c.beginPath();
        c.arc(0, 0, 8 + 58 * out(a, 0.48), 0, tau);
        c.stroke();
      });
    c.shadowColor = "#000a";
    c.shadowBlur = 8;
    c.lineJoin = "round";
    c.lineWidth = 4;
    c.strokeStyle = "white";
    c.fillStyle = "#121218";
    c.beginPath();
    c.moveTo(0, 0);
    for (let [u, v] of [
      [3, 46],
      [15, 34],
      [24, 53],
      [33, 49],
      [24, 30],
      [41, 29],
    ])
      c.lineTo(u, v);
    c.closePath();
    c.stroke();
    c.fill();
  });
}
const colors = [pink, "#af94f4", blue, mint, "#ffda81", "#f59b83"];
function orbit(x, y, r, angle) {
  layer(1, () => {
    c.translate(x, y);
    for (let j = 0; j < 6; j++) {
      let radius = r + j * 69;
      c.lineWidth = 63;
      let start = angle * (j % 2 ? -0.7 : 1) + j * 1.33;
      for (let i = 0; i < 6; i++) {
        let end = start + tau * [0.31, 0.08, 0.21, 0.14, 0.06, 0.2][i];
        c.strokeStyle = colors[(i + j) % 6];
        c.beginPath();
        c.arc(0, 0, radius, start, end - 6 / radius);
        c.stroke();
        start = end;
      }
    }
  });
}
function intro() {
  let k = p(2.22, 3.25);
  orbit(
    960 + 368 * k,
    540,
    655 - 62 * out(0, 1.5) + k * 510,
    t * 0.16 + 0.65 * out(0, 1.8) + k * 1.3,
  );
  layer(1 - p(2.24, 2.87), () => {
    c.translate(960, 540);
    let z = 0.97 + t * 0.022 + k * 0.28;
    c.scale(z, z);
    layer(1, () => {
      c.drawImage(icon, -157, -285, 78, 78);
      words("DiskLizard", -65, -228, 48, white, 600);
    });
    line(-0.14, "Where did all", 0, -23, 138, white, 670, "center");
    line(0.24, "that space go?", 0, 121, 138, pink, 670, "center");
  });
}
function disk() {
  let k = p(5.48, 6.65),
    x = mix(1310, 748, k),
    y = mix(540, 685, k),
    z = mix(1.86 + 0.025 * (t - 3), 2.12, k);
  layer(1 - p(5.35, 6.05), () => {
    line(2.87, "Your disk,", 116, 318, 133);
    line(3.03, "by folder.", 116, 452, 133, pink);
    [
      ["Users", "964 GB", "#ca70a1"],
      ["System", "50.5 GB", "#69a6ef"],
      ["private", "43.0 GB", "#ffcc62"],
      ["Applications", "31.3 GB", "#ff9650"],
    ].forEach(([name, size, color], i) => {
      let q = out(3.51 + i * 0.16);
      layer(q, () => {
        let yy = 598 + 84 * i;
        c.translate(45 * (1 - q), 0);
        box(126, yy - 26, 20, 20, 10, color);
        words(name, 171, yy, 45, white, 510);
        words(size, 735, yy, 45, "#cbccd3", 460, "right");
      });
    });
  });
  layer(k, () =>
    crop(map, 0, 0, 800, 622.22, x - 300 * z, y - 305.5 * z, z, 14),
  );
  // Each level of the directory tree sweeps in from twelve o'clock.
  layer(1, () => {
    c.translate(x, y);
    c.scale(z, z);
    let radii = [0, 63.5, 103.5, 138.5, 168.5, 195.5, 217.5, 239];
    for (let i = 0; i < 7; i++) {
      let q = p(2.56 + i * 0.084, 3.46 + i * 0.103);
      if (q === 0) continue;
      layer(1, () => {
        c.beginPath();
        c.arc(0, 0, radii[i + 1] + 0.45, -tau / 4, tau * (q - 0.25));
        if (i) c.arc(0, 0, radii[i] - 0.45, tau * (q - 0.25), -tau / 4, true);
        else c.lineTo(0, 0);
        c.closePath();
        c.clip();
        crop(map, 60, 65.5, 480, 480, -240, -240, 1);
      });
    }
  });
}
function explore() {
  let k = p(7.95, 9.4),
    z = mix(2.12, 4.65, k),
    x = mix(112, 960 - 170 * 4.65, k),
    y = mix(37.34, 540 - 280 * 4.65, k);
  layer(p(7.51, 7.74), () => crop(tiles, 0, 0, 800, 622.22, x, y, z, 14));
  let q = p(6.29, 7.45);
  layer(p(6.25, 6.65) * (1 - p(7.75, 8.14)), () =>
    pointer(1130 + 391 * q, 453 - 380 * q - 61 * Math.sin(Math.PI * q), 7.5),
  );
}
function detail() {
  let k = p(9.52, 10.55),
    z = mix(4.65, 3.38, k),
    x = mix(960 - 170 * 4.65, 104 - 20 * 3.38, k),
    y = mix(540 - 280 * 4.65, 540 - 294 * 3.38, k);
  let l = mix(-8, 104, k),
    top = mix(-8, 318, k);
  card(l, top, mix(1936, 1014, k), mix(1096, 444, k), 36 * k, () =>
    crop(tiles, 0, 0, 800, 622.22, x, y, z),
  );
  layer(p(10.25, 10.55), () => {
    box(x + 28 * z, y + 267 * z, 69 * z, 82 * z, 9, "#89bcff22");
    c.lineWidth = 4;
    c.strokeStyle = blue;
    c.stroke();
  });
  line(10.34, "40.8 GB", 1195, 505, 148, blue);
  line(10.49, "in one build", 1203, 619, 88);
  line(10.6, "folder.", 1203, 712, 88);
}
function cleanup() {
  let q = p(13, 13.93),
    z = 4.25,
    x = 136,
    y = 345 - 162 * z + 190 * (1 - q);
  line(13.03, "Choose what goes.", 960, 215, 116, white, 650, "center");
  card(148, 326, 1624, 604, 38, () => {
    const panel = t < 16.5 ? plain : clean;
    crop(panel, 0, 162, 240, 149, x, y + 162 * z, z);
    crop(panel, 448, 162, 146, 149, x + 240 * z, y + 162 * z, z);
    for (let i = 0; i < 2; i++)
      if (t < 15.5 + i)
        crop(clean, 32, 219, 12, 12, x + 32 * z, y + (248.5 + i * 28.5) * z, z);
    if (t < 16.5) box(x + 78 * z, y + 200 * z, 62 * z, 9 * z, 0, bg);
    if (t < 15.5) {
      crop(clean, 32, 219, 12, 12, x + 16.5 * z, y + 192 * z, z);
      box(x + 78 * z, y + 200 * z, 62 * z, 9 * z, 0, bg);
    }
  });
  let a = p(14.05, 15.45),
    b = p(15.78, 16.42);
  layer(p(14, 14.33) * (1 - p(16.85, 17.33)), () =>
    pointer(
      x + 38 * z + 745 * (1 - a) + 36 * Math.sin(b * Math.PI),
      y + (254.5 + 28.5 * b) * z + 156 * (1 - a),
      t < 16 ? 15.5 : 16.5,
    ),
  );
}
function review() {
  line(17.72, "Review your selection", 960, 326, 122, white, 660, "center");
  line(17.85, "before moving to Trash.", 960, 456, 122, mint, 660, "center");
  let z = 6.55 + 0.055 * (t - 18),
    y = 630 + 110 * (1 - out(17.98));
  layer(out(17.98), () => {
    glow(960, 760, 670, "#3779a12a");
    crop(clean, 0, 577, 243, 45, 960 - 121 * z, y, z, 38);
  });
}
function end() {
  let q = out(20.83, 1.04),
    s = 345 + 750 * (1 - q);
  layer(q, () => {
    c.translate(960, 343 + 197 * (1 - q));
    c.rotate(-2.35 * (1 - q));
    c.drawImage(icon, -s / 2, -s / 2, s, s);
  });
  line(21.04, "DiskLizard", 960, 704, 186, white, 690, "center");
  line(
    21.38,
    "github.com/bernaferrari/disklizard",
    960,
    833,
    52,
    "#bbbcce",
    480,
    "center",
  );
}
function frame(time) {
  t = time;
  box(0, 0, 1920, 1080, 0, ink);
  glow(1540, 125, 1230, "#53319047");
  glow(245, 1050, 970, "#17498742");
  if (t < 3.25) intro();
  if (t > 2.45 && t < 8) {
    layer(p(2.45, 3.22), () => {
      box(0, 0, 1920, 1080, 0, bg);
    });
    disk();
  }
  if (t > 6 && t < 9.5) {
    if (t >= 8) box(0, 0, 1920, 1080, 0, bg);
    explore();
  }
  if (t >= 9.5 && t < 13.7)
    layer(1 - p(12.96, 13.65), () => {
      c.translate(0, -230 * p(12.96, 13.65));
      detail();
    });
  if (t >= 13 && t < 18.2)
    layer(p(13, 13.64) * (1 - p(17.45, 18.12)), () => {
      c.translate(0, -240 * p(17.45, 18.12));
      cleanup();
    });
  if (t > 17.48 && t < 21) layer(1 - p(20.26, 20.91), () => review());
  if (t > 20.25) {
    let q = p(20.25, 21.37);
    if (q < 1) orbit(960, 540, Math.abs(2 * q - 1) * 1150 + 55, q * 2.2);
    end();
  }
}
if (process.argv[2] === "cover") {
  box(0, 0, 1920, 1080, 0, bg);
  crop(map, 60, 65.5, 480, 480, 886, 60, 2);
  c.drawImage(icon, 104, 212, 190, 190);
  words("DiskLizard", 106, 570, 154);
  words("Where did all", 114, 713, 88, pink, 580);
  words("that space go?", 114, 812, 88, pink, 580);
  writeFileSync("Cover.png", canvas.toBuffer("image/png"));
} else if (process.argv.length > 2) {
  for (let arg of process.argv.slice(2)) {
    frame(+arg);
    writeFileSync("/tmp/promo" + arg + ".png", canvas.toBuffer("image/png"));
  }
} else
  for (let i = 0; i < 24 * 60; i++) {
    frame(i / 60);
    if (!process.stdout.write(canvas.data()))
      await once(process.stdout, "drain");
  }
