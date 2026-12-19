import { createRng } from './model/rng';

// Sample answers for the map study. Run IDs stay fixed when difficulty order changes.
export function trailNames(seed: string) {
  const rng = createRng(seed + ':words');
  function pick(...words: string[]) {
    return words[Math.floor(rng() * words.length)];
  }
  const words = {
    animal: pick('Moose', 'Badger', 'Marmot', 'Llama'),
    adjective: pick('Wobbly', 'Dizzy', 'Soggy', 'Sleepy'),
    name: pick('Pip', 'Gus', 'Nell', 'Jo'),
    food: pick('Waffle', 'Taco', 'Pickle', 'Pretzel'),
    body: pick('Elbow', 'Knee', 'Ankle', 'Chin'),
    sound: pick('Bonk', 'Whoosh', 'Splat', 'Boing'),
    verb: pick('Wiggling', 'Flying', 'Sliding', 'Spinning'),
    number: pick('Seven', 'Nine', 'Ten', 'Six'),
  };
  return new Map([
    ['west-1', words.animal + ' Shuffle'],
    ['west-2', words.adjective + ' Knees'],
    ['west-3', words.name + '’s Folly'],
    ['west-4', words.food + ' Chute'],
    ['east-1', words.body + ' Drop'],
    ['east-2', words.sound + ' Alley'],
    ['east-3', words.verb + ' Fir'],
    ['east-4', words.number + ' Lives'],
  ]);
}

type Point = { x: number; y: number };
type Trail = { name: string; points: Point[]; marker: Point };
type Lift = { bottom: Point; top: Point };
type Disc = Point & { radius: number };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// A string is represented by overlapping discs along its baseline. This
// leaves room for parallel names even on nearly vertical phone routes.
export function placeNames(
  paths: Trail[],
  lines: Lift[],
  w: number,
  h: number,
  scale: number,
  measure: (name: string) => number,
) {
  const obstacles: Disc[] = paths.map((p) => ({ ...p.marker, radius: 10 * Math.min(w / 460, h / 570) }));
  const liftScale = Math.min(w / 475, h / 550);
  for (const { top, bottom } of lines) {
    for (let i = 0; i <= 80; i++) {
      obstacles.push({
        x: mix(top.x, bottom.x, i / 80),
        y: mix(top.y, bottom.y, i / 80) - 7 * liftScale,
        radius: (i < 3 || i > 77 ? 17 : 5.5) * liftScale,
      });
    }
  }
  const labels = [];
  for (const path of [...paths].sort((a, b) => measure(b.name) - measure(a.name))) {
    const { name, points } = path;
    const distance = [0];
    for (let i = 1; i < points.length; i++)
      distance.push(
        distance[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y),
      );
    function at(d: number) {
      const i = distance.findIndex((x) => x >= d);
      if (i < 1) return i === 0 ? points[0] : points[points.length - 1];
      const t = (d - distance[i - 1]) / (distance[i] - distance[i - 1]);
      return { x: mix(points[i - 1].x, points[i].x, t), y: mix(points[i - 1].y, points[i].y, t) };
    }
    // Keep long answers on short slopes. The guide always shows the full name.
    const maxWidth = distance[distance.length - 1] * 0.52;
    let best;
    // Try the trail centre first. On narrow screens, move a few pixels
    // across the ribbon before accepting a collision with the lift.
    for (const shift of [0, 3, -3, 6, -6]) {
      if (best && best.penalty === 0) break;
      for (const factor of [1, 0.9, 0.8]) {
        const width = Math.min(measure(name), maxWidth) * factor;
        const radius = 7.6 * scale * factor;
        for (let i = 19; i <= 50; i++) {
          const mid = distance[i];
          if (mid < width / 2 + radius || mid + width / 2 + radius > distance[distance.length - 1])
            continue;
          const a = at(mid - width / 2),
            b = at(mid + width / 2);
          const angle = Math.atan2(b.y - a.y, b.x - a.x);
          const dx = Math.cos(angle),
            dy = Math.sin(angle);
          const cx = points[i].x - dy * shift * scale,
            cy = points[i].y + dx * shift * scale;
          const count = Math.ceil(width / (radius * 0.9));
          const discs: Disc[] = [];
          let bend = 0,
            penalty = 0;
          for (let j = 0; j <= count; j++) {
            const u = width * (j / count - 0.5);
            const x = cx + dx * u,
              y = cy + dy * u;
            const p = at(mid + u);
            bend = Math.max(bend, Math.hypot(x - p.x, y - p.y));
            if (x < radius || x > w - radius || y < radius || y > h - radius) penalty += 1e5;
            for (const o of obstacles) {
              const r = o.radius + radius;
              const d2 = (x - o.x) ** 2 + (y - o.y) ** 2;
              if (d2 < r * r) penalty += 100 * (1 - d2 / (r * r));
            }
            discs.push({ x, y, radius });
          }
          // Near vertical, follow the overall downhill direction of this flank.
          const reverse = Math.abs(dx) < 0.35 ? points[0].x > points[points.length - 1].x : dx < 0;
          const score =
            (penalty ? 10000 + penalty : 0) + bend / scale + Math.abs(i - 34) * 0.13 + (1 - factor) * 30;
          if (!best || score < best.score)
            best = {
              name,
              maxWidth,
              x: cx,
              y: cy,
              angle: reverse ? angle - Math.PI : angle,
              factor,
              score,
              discs,
              penalty,
            };
        }
      }
    }
    if (best) {
      labels.push(best);
      obstacles.push(...best.discs);
    }
  }
  return labels;
}

export function paintNames(
  ctx: CanvasRenderingContext2D,
  paths: Trail[],
  lines: Lift[],
  w: number,
  h: number,
) {
  ctx.save();
  const dpr = w / innerWidth;
  const scale = Math.max(0.92 * dpr, Math.min(w / 850, h / 520));
  ctx.font = 'bold ' + 13 * scale + 'px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const widths = new Map(paths.map((p) => [p.name, ctx.measureText(p.name).width]));
  const labels = placeNames(paths, lines, w, h, scale, (name) => widths.get(name)!);
  for (const l of labels) {
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(l.angle);
    ctx.scale(l.factor, l.factor);
    ctx.lineWidth = 4.6 * scale;
    ctx.strokeStyle = '#fffef9';
    ctx.strokeText(l.name, 0, 0, l.maxWidth);
    ctx.fillStyle = '#102d46';
    ctx.fillText(l.name, 0, 0, l.maxWidth);
    ctx.restore();
  }
  ctx.restore();
}
