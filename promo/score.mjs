import { writeFileSync } from "node:fs";
// 12 bars at 120 BPM. All voices are synthesized here.
const rate = 48000,
  track = new Float32Array(rate * 48),
  tau = Math.PI * 2;
const sin = (x) => Math.sin(tau * x),
  hz = (n) => 440 * 2 ** ((n - 69) / 12);
let seed = 700;
function noise() {
  seed = (seed * 16807) % 2147483647;
  return seed / 1073741824 - 1;
}
function play(start, duration, amp, pan, voice) {
  let offset = Math.round(start * rate) * 2;
  for (let i = 0; i < duration * rate; i++) {
    let t = i / rate,
      v = amp * voice(t) * Math.min(1, t * 1800, (duration - t) * 60);
    track[offset + i * 2] += v * Math.sqrt(1 - pan);
    track[offset + i * 2 + 1] += v * Math.sqrt(1 + pan);
  }
}
function bell(t, n, a = 0.14, pan = 0, len = 0.21) {
  let f = hz(n);
  for (let i = 0; i < 3; i++)
    play(
      t + i * 0.375,
      len * 5,
      a * 0.21 ** i,
      i === 1 ? -0.57 : pan,
      (u) =>
        Math.exp(-u / len) *
        Math.min(1, u * 210) *
        (sin(f * u + 0.13 * sin(f * 2 * u) * Math.exp(-25 * u)) +
          0.22 * sin(f * 2.006 * u) +
          0.09 * sin(3.01 * f * u)),
    );
}
function kick(t) {
  play(
    t,
    0.45,
    0.54,
    0,
    (u) => sin(49 * u + 2.45 * (1 - Math.exp(-u * 41))) * Math.exp(-11 * u),
  );
}
function hat(t, a, d = 0.036) {
  let prev = 0;
  play(t, d * 5, a, noise() * 0.45, (u) => {
    let x = noise(),
      v = x - prev;
    prev = x;
    return v * Math.exp(-u / d);
  });
}
function rim(t) {
  play(
    t,
    0.22,
    0.19,
    0,
    (u) =>
      sin(186 * u) * Math.exp(-32 * u) +
      0.72 * noise() * Math.exp(-22 * u) * (0.76 + 0.24 * sin(79 * u)),
  );
  hat(t + 0.009, 0.055, 0.054);
}
const chords = [
  [38, 57, 61, 64, 66],
  [42, 57, 61, 64, 68],
  [35, 54, 57, 61, 64],
  [40, 56, 59, 62, 66],
  [38, 54, 57, 61, 64],
  [37, 52, 56, 59, 64],
  [35, 54, 57, 61, 64],
  [40, 56, 59, 62, 66],
  [38, 54, 57, 61, 64],
  [40, 56, 59, 62, 66],
  [45, 57, 61, 64, 71],
];
chords.forEach(([root, ...notes], bar) => {
  let t = bar * 2;
  if (bar === 10) t = 21;
  notes.forEach((n, j) => {
    let f = hz(n);
    play(
      t,
      2.85,
      0.055,
      j % 2 ? 0.56 : -0.56,
      (u) =>
        Math.min(1, u * 7) *
        Math.exp(-u * 0.96) *
        (sin(u * f) + 0.54 * sin(u * f * 1.004) + 0.23 * sin(u * f * 2)),
    );
  });
  for (const b of bar === 10 ? [0] : [0, 0.75, 1.25, 1.75]) {
    let f = hz(root + (b === 1.75 ? 12 : 0));
    play(
      t + b,
      bar === 10 ? 2 : 0.49,
      0.225,
      0,
      (u) =>
        Math.min(1, u * 34) *
        Math.exp(-u * (bar === 10 ? 2 : 5)) *
        (sin(f * u) + 0.34 * sin(f * 2 * u) + 0.16 * sin(3 * f * u)),
    );
  }
  if (bar < 10) {
    for (const b of [0, 0.75, 1, 1.625]) if (bar > 0 || !b) kick(t + b);
    if (bar > 0) {
      rim(t + 0.5);
      rim(t + 1.5);
    }
    for (let i = 0; i < 8; i++) {
      hat(t + 0.125 + i * 0.25, 0.019);
      hat(t + i * 0.25, i % 2 ? 0.056 : 0.024, i % 2 ? 0.04 : 0.021);
    }
    [0, 2, 3, 1, 2, 0].forEach((j, i) =>
      bell(
        t + [0, 0.375, 0.625, 1, 1.25, 1.75][i],
        notes[j] + 12,
        i % 3 ? 0.08 : 0.13,
        (j - 1.5) * 0.3,
        0.135,
      ),
    );
  }
});
for (let [t, n] of [
  [0, 81],
  [0.25, 76],
  [1, 73],
  [2.75, 73],
  [3, 76],
  [3.5, 80],
  [7.5, 83],
  [10, 81],
  [10.25, 76],
  [13, 78],
  [15.5, 78],
  [16.5, 81],
  [18, 83],
  [18.25, 80],
  [21, 76],
  [21.25, 81],
  [21.5, 85],
])
  bell(t, n, 0.14, 0, t >= 21 ? 0.55 : 0.25);
for (let t of [7.5, 15.5, 16.5])
  play(
    t,
    0.09,
    0.3,
    0,
    (u) => (sin(1080 * u) + noise() * 0.4) * Math.exp(-115 * u),
  );
for (let t of [2.8, 6, 8.5, 10, 13.25, 17.8, 20.85]) {
  let low = 0;
  play(t - 0.54, 1, 0.19, 0.14, (u) => {
    low += 0.14 * (noise() - low);
    return low * Math.exp(-Math.abs(u - 0.54) * 7);
  });
}
kick(21);
for (let i = 0; i < track.length; i++)
  track[i] =
    0.91 * Math.tanh(track[i] * 1.36) * Math.min(1, (track.length - i) / 72000);
writeFileSync("score.f32", track);
