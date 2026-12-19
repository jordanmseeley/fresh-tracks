import { paintNames, trailNames } from './trail-labels';
import { createRng } from './model/rng';

type Terrain = {
  field: Float32Array;
  cols: number;
  rows: number;
  stride: number;
  base: number;
  left: number;
  right: number;
};
type Station = { x: number; y: number };
type Difficulty = 'green' | 'blue' | 'black' | 'double';
const colours = { green: '#12824a', blue: '#166ac0', black: '#172233', double: '#172233' };
const steps = 64;
const lanes = [-1.5, -0.5, 0.5, 1.5];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function sample(m: Terrain, x: number, z: number) {
  const u = x * m.cols,
    v = z * m.rows,
    i = Math.floor(u),
    j = Math.floor(v),
    k = j * m.stride + i;
  return mix(
    mix(m.field[k], m.field[k + 1], u - i),
    mix(m.field[k + m.stride], m.field[k + m.stride + 1], u - i),
    v - j,
  );
}

// Search ordered corridors from each summit to the base. A lane limits
// lateral movement so neighbouring paths cannot swap sides on the descent.
function routeGroup(m: Terrain, seed: string, side: number, width: number) {
  const runs = [];

  const peak = side < 0 ? m.left : m.right,
    top = side < 0 ? 0.835 : 0.745;
  const end = m.base + side * 0.045;
  for (const lane of lanes) {
    const id = (side < 0 ? 'west' : 'east') + '-' + (lanes.indexOf(lane) + 1);
    const rng = createRng(seed + ':' + id);
    const phase = rng() * Math.PI * 2;
    const grid = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps,
        z = mix(top, 0.145, t),
        centre = mix(peak, end, t);
      const spread = width * Math.sin(Math.PI * t) ** 0.82;
      const bend = 0.15 * Math.sin(t * 13 + phase) + 0.085 * Math.sin(t * 21 + phase);
      return Array.from({ length: 9 }, (_, j) => {
        const span =
          lane * side < 0 ? Math.min(spread, (Math.abs(centre - m.base) - 0.018) / 1.86) : spread;
        const x = centre + span * (lane + (j - 4) * 0.09);
        return {
          x,
          z,
          h: sample(m, x, z),
          centre,
          preference: ((j - 4) * 0.09 - bend) ** 2,
          cost: i ? Infinity : 0,
          parent: 4,
        };
      });
    });
    for (let i = 1; i <= steps; i++) {
      grid[i].forEach((p, j) => {
        grid[i - 1].forEach((q, k) => {
          if (Math.abs(j - k) > 1) return;
          const rise = Math.max(0, p.h - q.h);
          const cost =
            q.cost + rise * 90 + Math.abs(p.h - q.h) * 0.12 + p.preference * 0.06 + 0.002 * (j - k) ** 2;
          if (cost < p.cost) {
            p.cost = cost;
            p.parent = k;
          }
        });
      });
    }
    let node = 4;
    const route = grid
      .slice()
      .reverse()
      .map((row) => {
        const p = row[node];
        node = p.parent;
        return { x: p.x, z: p.z, h: p.h, offset: p.x - p.centre };
      })
      .reverse();
    // Compare sustained pitch over eight segments, ignoring isolated bumps.
    let pitch = 0;
    for (let i = 8; i < route.length; i++) {
      let distance = 0;
      for (let j = i - 7; j <= i; j++)
        distance += Math.hypot(route[j].x - route[j - 1].x, route[j].z - route[j - 1].z);
      pitch = Math.max(pitch, (route[i - 8].h - route[i].h) / distance);
    }
    runs.push({ id, side, lane, route, pitch, difficulty: 'blue' as Difficulty });
  }
  return runs;
}

function climb(group: ReturnType<typeof routeGroup>) {
  return Math.max(
    ...group.map(({ route }) =>
      route.slice(1).reduce((sum, p, i) => sum + Math.max(0, p.h - route[i].h), 0),
    ),
  );
}

export function generateRuns(m: Terrain, seed: string) {
  const runs = [-1, 1].flatMap((side) => {
    let group = routeGroup(m, seed, side, 0.084);
    for (const width of [0.076, 0.068, 0.06, 0.052]) {
      if (climb(group) < 0.04) break;
      const candidate = routeGroup(m, seed, side, width);
      if (climb(candidate) < climb(group)) group = candidate;
    }
    return group;
  });
  // Ratings are relative to this fictional resort. Reserve double black
  // for an outlier clearly steeper than the other advanced route.
  runs.sort((a, b) => a.pitch - b.pitch);
  const advanced = runs[6].pitch;
  runs.forEach(
    (r, i) =>
      (r.difficulty =
        i < 2 ? 'green' : i < 6 ? 'blue' : i === 7 && r.pitch > advanced * 1.25 ? 'double' : 'black'),
  );
  const names = trailNames(seed);
  return runs.map((r) => ({ ...r, name: names.get(r.id)! }));
}

export function planRuns(
  runs: ReturnType<typeof generateRuns>,
  lines: { top: Station; bottom: Station }[],
  w: number,
  h: number,
) {
  const scale = Math.min(w / 460, h / 570);
  const base =
    (runs.find((r) => r.side < 0)!.route[steps].x + runs.find((r) => r.side > 0)!.route[steps].x) / 2;
  const paths = runs.map((run) => {
    const { top, bottom } = lines[run.side < 0 ? 0 : 1];
    // Unroll the slopes into the map's lift frame. All paths share a
    // vertical scale so folds in the relief cannot hide or cross a route.
    const points = run.route.map((p, i) => {
      const t = i / steps;
      let offset = 0;
      for (let j = -3; j <= 3; j++)
        offset += ((4 - Math.abs(j)) * run.route[Math.max(0, Math.min(steps, i + j))].offset) / 16;
      if (!i || i === steps) offset = p.offset;
      const centre = mix(top.x, bottom.x, t);
      const middle = (lines[0].bottom.x + lines[1].bottom.x) / 2;
      if (run.side * run.lane < 0)
        offset *= Math.min(
          1,
          (Math.abs(centre - middle) / w - 0.014) /
            (Math.abs(mix(run.route[0].x, run.route[steps].x, t) - base) - 0.018),
        );
      return { x: mix(top.x, bottom.x, t) + offset * w, y: mix(top.y, bottom.y, t) };
    });
    const ribbon = new Path2D();
    points.forEach(({ x, y }, i) => {
      if (i === 0) ribbon.moveTo(x, y);
      else ribbon.lineTo(x, y);
    });
    return { ...run, points, ribbon, marker: points[Math.abs(run.lane) > 1 ? 10 : 16] };
  });
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const c = mask.getContext('2d')!;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const { ribbon, difficulty } of paths) {
    c.lineWidth = Math.max(w * 0.018, scale * (difficulty === 'green' ? 19 : 15));
    c.stroke(ribbon);
  }
  const pixels = c.getImageData(0, 0, w, h).data;
  return {
    labels(ctx: CanvasRenderingContext2D) {
      paintNames(ctx, paths, lines, w, h);
    },
    cleared(x: number, y: number) {
      return (
        x >= 0 && y >= 0 && x < w && y < h && pixels[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 50
      );
    },
    paint(ctx: CanvasRenderingContext2D) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (const { ribbon, difficulty } of paths) {
        ctx.strokeStyle = '#ffffffda';
        ctx.lineWidth = 3.3 * scale;
        ctx.stroke(ribbon);
        ctx.strokeStyle = colours[difficulty];
        ctx.lineWidth = 1.65 * scale;
        ctx.stroke(ribbon);
      }
      for (const { marker: p, difficulty } of paths) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(scale, scale);
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colours[difficulty];
        if (difficulty === 'green') {
          ctx.beginPath();
          ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (difficulty === 'blue') ctx.fillRect(-5.5, -5.5, 11, 11);
        else
          for (const x of difficulty === 'double' ? [-3.7, 3.7] : [0]) {
            const r = difficulty === 'double' ? 3.6 : 6;
            ctx.beginPath();
            ctx.moveTo(x, -7);
            ctx.lineTo(x + r, 0);
            ctx.lineTo(x, 7);
            ctx.lineTo(x - r, 0);
            ctx.fill();
          }
        ctx.restore();
      }
      ctx.restore();
    },
  };
}
