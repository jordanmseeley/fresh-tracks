import { landscape } from './landscape';
import { createRng } from './model/rng';
import { fbm } from './model/noise';
import { planLifts } from './lifts';
import { generateRuns, planRuns } from './runs';
import { planTown } from './town';

const clamp = (a: number) => Math.max(0, Math.min(1, a));

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// Paint a small sheet of pointed firs, broad spruces and snow-laden trees once.
function treeAtlas() {
  return Array.from({ length: 24 }, (_, i) => {
    const tone = Math.floor(i / 3) / 7,
      kind = i % 3;
    const tile = document.createElement('canvas');
    tile.width = 60;
    tile.height = 51;
    const c = tile.getContext('2d')!;
    const width = [6, 10, 8][kind];
    const triangle = (x: number, y: number, x2: number, y2: number, x3: number, y3: number) => {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x2, y2);
      c.lineTo(x3, y3);
      c.fill();
    };
    c.fillStyle = 'rgba(45,85,145,.34)';
    triangle(8, 40, 16, 37, 56, 50);
    c.fillStyle = '#243f51';
    c.fillRect(11, 21, 2, 20);
    for (let n = 3; n >= 0; n--) {
      const y = 2 + n * 7,
        w = width * (0.48 + n * 0.18);
      c.fillStyle = `rgb(${8 + tone * 32},${38 + tone * 48},${69 - tone * 10})`;
      triangle(12, y, 12 - w, y + 15, 12 + w, y + 17);
      c.fillStyle = `rgb(${35 + tone * 112},${85 + tone * 83},${117 - tone * 33})`;
      triangle(12, y, 12 - w, y + 15, 12.5, y + 11);
      c.fillStyle = kind === 2 ? '#e0f1fa' : 'rgba(225,243,252,.58)';
      triangle(12, y, 12 - w * 0.87, y + 12, 11, y + 6);
    }
    return tile;
  });
}

// Project successive cross-sections of three small, independent ranges.
// Each summit fans into ribs as it descends toward the viewer.
function ranges(ctx: CanvasRenderingContext2D, w: number, h: number, salt: number) {
  const height = Math.ceil(h * 0.58);
  const image = ctx.getImageData(0, 0, w, height);
  const pixels = image.data;
  const rng = createRng(salt + ':ranges');
  const aspect = Math.min(1, w / h);
  for (let band = 0; band < 3; band++) {
    const count = Math.round((15 - band * 3) * (0.6 + 0.4 * aspect));
    const peaks = Array.from({ length: count + 2 }, (_, i) => ({
      x: (i - 0.8 + 0.65 * rng()) / count,
      height: 0.058 + rng() * 0.05,
      slope: (0.32 + rng() * 0.68) * aspect,
      lean: rng() - 0.5,
      phase: rng() * 6,
      round: 0.003 + rng() * 0.03,
    }));
    const haze = [0.68, 0.43, 0.24][band];
    const steps = Math.min(w, 400);
    const prev = new Float32Array(steps + 1);
    const ridge = new Float32Array(steps + 1);
    const plane = 0.24 + band * 0.062;
    for (let row = 0; row <= 50; row++) {
      const t = row / 50;
      const ribHeight = 0.013 * Math.sin(Math.PI * t);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = u + 0.043 * (fbm(u * 11, t * 3, salt + band, 3) - 0.5);
        let high = 0;
        for (const p of peaks) {
          const dx = (x - p.x) * p.slope;
          const along = dx + t * p.lean * 0.12;
          const distance = Math.sqrt(along * along + t * t * 0.019 + p.round * p.round) - p.round * 0.62;
          // Skip peaks too low to reach the visible skyline even at maximum relief.
          if (p.height - distance + ribHeight <= high) continue;
          const ribs = Math.cos(9 * Math.atan2(along, 0.018 + t * 0.12) + p.phase);
          high = Math.max(high, p.height - distance + ribHeight * ribs);
        }
        ridge[i] = high + 0.026 * (fbm(34 * u, t * 7, salt + band * 3, 4) - 0.5);
      }
      for (let i = 0; i < steps; i++) {
        const y = plane + 0.22 * t - ridge[i];
        const edge = Math.min(steps, i + 2),
          left = Math.max(0, i - 2);
        const slope = ((ridge[edge] - ridge[left]) * steps) / (edge - left);
        const sun = clamp(0.52 + slope * 0.46);
        const snow = clamp((ridge[i] + 0.023 - 0.043 * band) * 17);
        const mist = lerp(haze, 1, clamp(t * 1.45));
        const r = lerp(59 + sun * 53 + snow * (92 + 55 * sun), 201, mist);
        const g = lerp(117 + sun * 40 + snow * (70 + 30 * sun), 223, mist);
        const b = lerp(161 + sun * 30 + snow * (61 + 9 * sun), 240, mist);
        for (let x = Math.floor((i * w) / steps); x < Math.floor(((i + 1) * w) / steps); x++) {
          const offset = (ridge[i] - ridge[i + 1]) * ((x * steps) / w - i);
          const start =
            row === 0 ? y + offset : prev[i] + (prev[i + 1] - prev[i]) * ((x * steps) / w - i);
          for (
            let py = Math.max(0, Math.floor(start * h));
            py < Math.min(height, Math.ceil((y + offset) * h));
            py++
          ) {
            const p = (py * w + x) * 4;
            pixels[p] = r;
            pixels[p + 1] = g;
            pixels[p + 2] = b;
          }
        }
        prev[i] = y;
      }
      prev[steps] = plane + 0.22 * t - ridge[steps];
    }
  }
  ctx.putImageData(image, 0, 0);
}

// Smooth the small heightfield steps while retaining the broad direction of
// each face. Forest edges shade the snow to their right, even on flat ground.
function snowLight({ field, cols, rows, stride, cover, salt }: ReturnType<typeof landscape>) {
  const out = new Float32Array(field.length);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const k = j * stride + i;
      const l = Math.min(3, i),
        r = Math.min(3, cols - i),
        f = Math.min(3, j),
        b = Math.min(3, rows - j);
      const dx = ((field[k + r] - field[k - l]) * cols) / (l + r);
      const dz = ((field[k + b * stride] - field[k - f * stride]) * rows) / (b + f);
      const shade =
        i >= 7 && j < rows - 1
          ? 0.17 * cover[k - 2] + 0.11 * cover[k - 4 + stride] + 0.06 * cover[k - 7 + 2 * stride]
          : 0;
      const grain = 0.09 * (fbm(i * 0.16, j * 0.045, salt + 82, 2) - 0.5);
      const sun = (0.67 + 0.215 * dx + 0.08 * dz) / Math.sqrt(1 + 0.063 * (dx * dx + dz * dz));
      out[k] = clamp(sun + grain - shade);
    }
  return out;
}

export function prepareMap(seed: string) {
  const terrain = landscape(seed);
  return { seed, terrain, routes: generateRuns(terrain, seed) };
}

export function drawMap(
  canvas: HTMLCanvasElement,
  { seed, terrain, routes }: ReturnType<typeof prepareMap>,
  names: Map<string, string>,
) {
  const ctx = canvas.getContext('2d')!;
  // Forest cuts depend on the viewport. Keep the original coverage for resizing.
  const model = { ...terrain, cover: terrain.cover.slice() };
  const { field, cover, stands, cols, rows, stride, salt } = model;

  const rng = createRng(seed + ':stands');
  // Bound raster work on high-density screens without changing map coordinates.
  const dpr = Math.min(2, devicePixelRatio, Math.sqrt(1250000 / (innerWidth * innerHeight)));
  const w = (canvas.width = Math.round(innerWidth * dpr));
  const h = (canvas.height = Math.round(innerHeight * dpr));
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.32);
  sky.addColorStop(0, '#2482ba');
  sky.addColorStop(0.65, '#bce1ef');
  sky.addColorStop(1, '#fff5e6');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ranges(ctx, w, h, salt);
  const portrait = clamp((1.15 - w / h) * 1.5);
  const frame = 1 - 0.12 * portrait;
  const rise = 0.4 - 0.19 * portrait;
  const depthScale = 0.29 + 0.18 * portrait;
  const groundY = Array.from(
    { length: rows + 1 },
    (_, j) => 1.15 - 0.32 * (1 - Math.exp((-j / rows) * 12)) - (depthScale * j) / rows,
  );
  const X = (i: number) => w * (0.5 + (i / cols - 0.5) / frame);
  const Y = (k: number, j: number) => h * (groundY[j] - rise * field[k]);
  const town = planTown(seed, w, h, X(model.base * cols));
  // Locate the visible shoulder near each opening, just below the skyline.
  function summit(x: number, z: number) {
    let best = Infinity;
    let point = { x: 0, y: 0 };
    for (let j = Math.floor((z - 0.055) * rows); j <= Math.ceil(z * rows); j++) {
      for (let i = Math.floor((x - 0.03) * cols); i <= Math.ceil((x + 0.03) * cols); i++) {
        const k = j * stride + i;
        const y = Y(k, j);
        const score = y / h + cover[k] * 0.035 + Math.abs(i / cols - x) * 0.52;
        if (score < best) {
          best = score;
          point = { x: X(i), y: y + 0.019 * h };
        }
      }
    }
    return point;
  }
  const lifts = planLifts(
    w,
    h,
    X(model.base * cols),
    summit(model.left, 0.84),
    summit(model.right, 0.755),
  );
  const runs = routes.map((run) => ({ ...run, name: names.get(run.id) ?? run.name }));
  canvas.setAttribute(
    'aria-label',
    'Twin Summits. ' + runs.map((r) => r.name + ' (' + r.difficulty + ')').join(', '),
  );
  const trails = planRuns(runs, lifts.lines, w, h);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const k = j * stride + i;
      if (town.cleared(X(i), Y(k, j)) || trails.cleared(X(i), Y(k, j)) || lifts.cleared(X(i), Y(k, j)))
        cover[k] = 0;
    }
  const lighting = snowLight(model);
  const img = ctx.getImageData(0, 0, w, h);
  const buf = img.data;
  const depth = new Uint16Array(w * h);
  const light = new Float32Array(field.length);
  for (let j = rows; j > 0; j--) {
    for (let i = 0; i < cols; i++) {
      const k = j * stride + i;
      const dx = (field[k + 1] - field[k]) * cols;
      const dz = (field[k] - field[k - stride]) * rows;
      const sun = (light[k] = clamp(0.66 + 0.14 * dx + 0.035 * dz));
      const fog = 0.33 * (j / rows) ** 3;
      const wood = cover[k];
      const warmth = (stands[k] - 0.45) * wood;
      const r = lerp(137 + 117 * sun, 20 + 72 * sun, wood) + warmth * 80;
      const g = lerp(184 + 67 * sun, 61 + 77 * sun, wood) + warmth * 49;
      const b = lerp(228 + 16 * sun, 90 + 15 * sun, wood) - warmth * 43;
      const x0 = X(i),
        x1 = X(i + 1);
      for (let x = Math.max(0, Math.ceil(x0)); x < Math.min(w, Math.ceil(x1)); x++) {
        const t = (x - x0) / (x1 - x0);
        const y0 = lerp(Y(k, j), Y(k + 1, j), t),
          y1 = lerp(Y(k - stride, j - 1), Y(k - stride + 1, j - 1), t);
        for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, Math.ceil(y1)); y++) {
          depth[y * w + x] = j;
          const p = (y * w + x) * 4;
          if (wood < 1) {
            const v = clamp((y + 0.5 - y0) / Math.max(0.01, y1 - y0));
            const level = lerp(
              lerp(lighting[k], lighting[k + 1], t),
              lerp(lighting[k - stride], lighting[k - stride + 1], t),
              v,
            );
            // Blue shade through reflected lavender into warm sunlit ivory.
            const glow = clamp((level - 0.49) * 2.35);
            const sr = 119 + 136 * level + 16 * glow;
            const sg = 170 + 85 * level + 9 * glow;
            const sb = 227 + 32 * level - 15 * glow;
            buf[p] = lerp(r + (sr - 137 - 117 * sun) * (1 - wood), 194, fog);
            buf[p + 1] = lerp(g + (sg - 184 - 67 * sun) * (1 - wood), 217, fog);
            buf[p + 2] = lerp(b + (sb - 228 - 16 * sun) * (1 - wood), 239, fog);
            continue;
          }
          buf[p] = lerp(r, 194, fog);
          buf[p + 1] = lerp(g, 217, fog);
          buf[p + 2] = lerp(b, 239, fog);
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const scale = Math.min(Math.max(w / 1100, h / 1250), h / 630);
  const crowns = treeAtlas();
  for (let j = rows - 1; j > 0; j--) {
    for (let i = 0; i < cols; i++) {
      const k = j * stride + i;
      const off = rng() * 2.4 - 0.7,
        xx = X(i + off);
      const yy = lerp(
        lerp(Y(k, j), Y(k + 1, j), off),
        lerp(Y(k - stride, j - 1), Y(k - stride + 1, j - 1), off),
        rng(),
      );

      const roll = rng(),
        height = rng(),
        kind = rng(),
        tint = rng();
      const yTree = yy + (rng() - 0.5) * scale * 3;
      if (
        roll > cover[k] * 0.49 ||
        xx < 0 ||
        xx >= w ||
        yy < 0 ||
        yy > h + 30 * scale ||
        (yy < h && depth[Math.floor(yy) * w + Math.floor(xx)] < j - 1)
      )
        continue;
      const size = (5 + height * 10) * scale * (1.63 - (1.05 * j) / rows) * (0.72 + 0.55 * stands[k]);
      const sun = clamp(light[k] * 0.72 + stands[k] * 0.52 + 0.22 * (tint - 0.5) - 0.16);
      const species = stands[k] < 0.4 && kind < 0.63 ? 2 : Math.floor(kind * 3);
      const sprite = crowns[Math.round(7 * sun) * 3 + species];
      ctx.globalAlpha = 0.96 - 0.28 * (j / rows) ** 3;
      ctx.drawImage(sprite, xx - size * 0.3, yTree - size, size * 1.5, size * 1.28);
    }
  }
  ctx.globalAlpha = 1;
  town.paint(ctx);
  trails.paint(ctx);
  lifts.paint(ctx);
  trails.labels(ctx);
  return runs;
}
