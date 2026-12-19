import { createRng } from './model/rng';

type Point = [number, number];
type Chalet = { x: number; y: number; size: number; angle: number; roof: number; lodge: boolean };

// A map illustration in projected valley coordinates. Leave the uphill side
// of the lodge row open for the future lift terminals and run exits.
export function planTown(seed: string, w: number, h: number, base: number) {
  const rng = createRng(seed + ':town');
  const unit = Math.min(w / 680, h / 560);
  const centre = h * 0.883;
  const small = w / h < 0.85;
  const bend = (rng() - 0.5) * 30;
  const meander = 30 + rng() * 16;
  const turn = 0.32 + rng() * 0.14;
  const spread = small ? 1.32 : 1;
  const radius = 66 + rng() * 17;
  const roads: Point[][] = [];
  function street(steps: number, point: (t: number) => Point) {
    const points = Array.from({ length: steps + 1 }, (_, i) => point(i / steps));
    roads.push(points);
    return points;
  }
  const loop = street(100, (t) => {
    const a = t * Math.PI * 2;
    return [radius * Math.cos(a) + 8 * Math.sin(2 * a), spread * (17 * Math.sin(a) + 5 * Math.cos(a))];
  });
  // Approach from the valley floor and two winding residential streets.
  const west = street(150, (t) => [
    -radius - 210 * t + meander * Math.sin(t * 5),
    -5 + spread * (65 * t + 7 * Math.sin(t * 7)),
  ]);
  const lastWest = west[west.length - 1];
  street(75, (t) => [lastWest[0] - 38 * t, lastWest[1] + (t * h * 0.2) / unit]);
  const east = street(120, (t) => [
    radius + 206 * t,
    5 + spread * (38 * t + 15 * Math.sin(t * 6) + bend * t),
  ]);
  const lastEast = east[east.length - 1];
  street(170, (t) => [
    lastEast[0] + (t * w) / unit,
    lastEast[1] + spread * (28 * Math.sin(t * 8) + t * 40),
  ]);
  const junction = east[Math.round(120 * turn)];
  const hillside = street(90, (t) => [
    junction[0] + 48 * Math.sin(3 * t) + 58 * t,
    junction[1] + (t * h * 0.2) / unit,
  ]);
  street(90, (t) => [
    west[61][0] - (w / unit) * t,
    west[61][1] + spread * (34 * t + 10 * Math.sin(t * 9)),
  ]);
  const south = street(90, (t) => [-50 * Math.sin(t * 4) + 55 * t, loop[25][1] + (t * h * 0.21) / unit]);
  // A narrow lane links the residential blocks across the lower meadow.

  const lane = new Path2D();
  const startLane = south[Math.round(90 * 0.27)];
  const endLane = hillside[Math.round(90 * 0.15)];
  const lanePoints: Point[] = [];
  for (let i = 0; i <= 80; i++) {
    const t = i / 80,
      s = 1 - t;
    const x =
      startLane[0] * (s * s * s + 3 * s * s * t) +
      endLane[0] * (3 * s * t * t + t * t * t) +
      3 * s * t * (60 * s - 54 * t);
    const y =
      startLane[1] * (s * s * s + 3 * s * s * t) +
      endLane[1] * (3 * s * t * t + t * t * t) +
      3 * s * t * (-15 * s + 14 * t);
    lanePoints.push([x, y]);
    lane.lineTo(x, y);
  }
  const streets = new Path2D();
  for (const road of roads) {
    streets.moveTo(...road[0]);
    for (const p of road) streets.lineTo(...p);
  }

  const buildings: Chalet[] = [];
  const points = roads.flat().concat(lanePoints);
  function place(x: number, y: number, size: number, angle: number, lodge = false) {
    if (!lodge && Math.abs(x) < radius && y < spread * 17 + 6) return;
    if (y > (h * 0.117) / unit || (!lodge && y < -20 * spread)) return;
    if (points.some(([a, b]) => (x - a) ** 2 + (y - b) ** 2 < (size * 0.71 + 3.5) ** 2)) return;
    if (buildings.some((b) => Math.hypot(x - b.x, y - b.y) < (size + b.size) * 0.61 + 2)) return;
    buildings.push({ x, y, size, angle, roof: Math.floor(rng() * 4), lodge });
  }
  for (const i of [-2, 2]) {
    place(i * 25, -17 * spread - 18 + i * 1.6, 15 + rng() * 5, 0.06 + (rng() - 0.5) * 0.2, true);
  }
  for (const road of roads.slice(1)) {
    for (const side of [-1, 1]) {
      let distance = 0;
      for (let i = 1; i < road.length; i++) {
        const [x, y] = road[i],
          dx = x - road[i - 1][0],
          dy = y - road[i - 1][1],
          len = Math.hypot(dx, dy);
        distance += len;
        if (distance < (small ? 18 : 12)) continue;
        distance = 0;
        if (Math.abs(x) > 210 || rng() < 0.2 || (Math.abs(x) < 64 && y < 0)) continue;
        const offset = side * (11 + rng() * 4);
        const angle = Math.atan2(dy, dx);
        place(
          x - (offset * dy) / len,
          y + (offset * dx) / len,
          7 + rng() * 5,
          Math.atan(Math.tan(angle)) * 0.38,
        );
      }
    }
  }
  buildings.sort((a, b) => a.y - b.y);
  // Reserve snow under streets and roofs before the terrain and trees are painted.
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = Math.ceil(h * 0.25);
  const m = mask.getContext('2d')!;
  const start = h - mask.height;
  m.translate(base, centre - start);
  m.scale(unit, unit);
  m.lineWidth = 15;
  m.lineCap = 'round';
  m.lineJoin = 'round';
  m.stroke(streets);
  m.lineWidth = 9;
  m.stroke(lane);
  m.fillRect(-38, -53, 66, 31);
  m.beginPath();
  m.ellipse(0, 0, 55, 13, 0, 0, Math.PI * 2);
  m.fill();
  for (const b of buildings) {
    m.beginPath();
    m.ellipse(b.x, b.y, b.size * 0.94, b.size * 0.84, 0, 0, Math.PI * 2);
    m.fill();
  }
  const pixels = m.getImageData(0, 0, w, mask.height).data;
  return {
    cleared(x: number, y: number) {
      return (
        x >= 0 &&
        x < w &&
        y >= start &&
        y < h &&
        pixels[(Math.floor(y - start) * w + Math.floor(x)) * 4 + 3] > 40
      );
    },
    paint(ctx: CanvasRenderingContext2D) {
      ctx.save();
      ctx.translate(base, centre);
      ctx.scale(unit, unit);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#e3edf5';
      ctx.lineWidth = 5;
      ctx.stroke(lane);
      ctx.strokeStyle = '#8395a2';
      ctx.lineWidth = 2;
      ctx.stroke(lane);
      ctx.beginPath();
      ctx.moveTo(-6, -30);
      ctx.lineTo(-6, -17 * spread);
      ctx.strokeStyle = '#a8b6bf';
      ctx.lineWidth = 5;
      ctx.stroke();
      for (const [width, colour] of [
        [9, '#d5e6f5'],
        [6, '#fbfbf5'],
        [4.2, '#56728a'],
        [3, '#95a6af'],
      ] as const) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = width;
        ctx.stroke(streets);
      }
      square(ctx, seed);
      lodge(ctx);
      for (const b of buildings) chalet(ctx, b);
      ctx.restore();
    },
  };
}

function chalet(c: CanvasRenderingContext2D, b: Chalet) {
  c.save();
  c.translate(b.x, b.y);
  c.rotate(b.angle);
  c.scale(b.size / 16, b.size / 16);
  function face(fill: string, ...points: Point[]) {
    c.fillStyle = fill;
    c.beginPath();
    for (const p of points) c.lineTo(...p);
    c.closePath();
    c.fill();
  }
  const wood = ['#a4583e', '#865343', '#bd7951', '#824536'][b.roof];
  face('#7698c19e', [-6, 3], [9, -1], [18, 4], [3, 7]);
  if (!b.lodge && b.roof === 2) {
    // A-frame cabins with a steep shaded side and snowy ridge.
    face('#47566a', [-9, 4], [0, -12], [6, -14], [12, 1], [7, 4]);
    face('#a6bfd6', [0, -12], [6, -14], [12, 1], [7, 4]);
    face('#a05433', [-8, 4], [0, -11], [7, 4]);
    face('#fffcf1', [-10, 4], [0, -13], [6, -14], [1, -11], [-7, 4]);
    c.fillStyle = '#ffdb8a';
    c.fillRect(-2, -3, 4, 5);
    c.restore();
    return;
  }
  if (b.roof === 1 || b.lodge) {
    c.fillStyle = '#594640';
    c.fillRect(-8, -1, 13, 9);
    c.fillStyle = '#f1c883';
    for (let x = -7; x < 4; x += 4) c.fillRect(x, 5, 2, 2);
    c.fillStyle = '#e0edf3';
    c.fillRect(-9, 3, 15, 1);
  }
  face(wood, [-8, -3], [5, -3], [5, 4], [-8, 4]);
  face('#443e46', [5, -3], [9, -6], [9, 1], [5, 4]);
  for (let x = -6; x < 4; x += 4) {
    c.fillStyle = '#43383b';
    c.fillRect(x, 0, 2.3, 3);
    c.fillStyle = '#ffd891';
    c.fillRect(x, 0, 1.6, 1.4);
  }
  face('#344c63', [-9, -2], [-5, -9], [9, -9], [11, -5], [6, 0], [-9, 0]);
  face('#fffaf0', [-9, -2], [-5, -9], [9, -9], [5, -2]);
  face('#91b2d1', [5, -2], [9, -9], [11, -5]);
  c.fillStyle = '#894b39';
  c.fillRect(-9, -2, 14, 1.2);
  if (b.lodge) {
    c.fillStyle = '#75443b';
    c.fillRect(3, -12, 2, 5);
    c.fillStyle = '#fffaf0';
    c.fillRect(2.5, -12, 3, 1);
    face(wood, [-6, -1], [-2, -6], [2, -1]);
    face('#f8fcff', [-7, -1], [-2, -7], [3, -1], [2, -1], [-2, -5], [-6, -1]);
  }
  c.restore();
}

// A timber lodge with two wings, a stone clock tower and a pennant.
// Its broad silhouette is readable even when individual windows disappear.
function lodge(c: CanvasRenderingContext2D) {
  c.save();
  c.translate(-6, -35);
  c.scale(0.93, 0.93);
  function poly(fill: string, ...points: Point[]) {
    c.fillStyle = fill;
    c.beginPath();
    for (const p of points) c.lineTo(...p);
    c.closePath();
    c.fill();
  }
  poly('#6487b38c', [-22, 5], [21, 0], [39, 10], [1, 13]);
  for (const x of [-21, 3]) {
    c.fillStyle = '#934733';
    c.fillRect(x, -5, 18, 11);
    c.fillStyle = '#503a34';
    c.fillRect(x, 0, 18, 1.6);
    for (let i = 0; i < 4; i++) {
      c.fillStyle = '#ffd587';
      c.fillRect(x + 1.5 + i * 4, -3, 2, 2);
      c.fillRect(x + 1.5 + i * 4, 2, 2, 2.5);
    }
    poly('#433943', [x + 18, -5], [x + 22, -9], [x + 22, 3], [x + 18, 6]);
    poly('#365677', [x - 2, -4], [x + 3, -12], [x + 21, -12], [x + 23, -8], [x + 18, -3], [x - 2, -3]);
    poly('#fff8e9', [x - 2, -5], [x + 3, -12], [x + 21, -12], [x + 18, -5]);
    poly('#82a5c9', [x + 18, -5], [x + 21, -12], [x + 23, -8]);
    for (const offset of [4, 11]) {
      poly('#85402b', [x + offset, -5], [x + offset + 2, -9], [x + offset + 4, -5]);
      c.fillStyle = '#fdcb73';
      c.fillRect(x + offset + 1.5, -6.5, 1, 1.5);
    }
    c.fillStyle = '#754538';
    c.fillRect(x + 14, -15, 2.4, 5);
    c.fillStyle = '#fff';
    c.fillRect(x + 13.5, -15, 3.4, 1);
  }
  c.fillStyle = '#bf8554';
  c.fillRect(-5, -17, 10, 24);
  poly('#5e4640', [5, -17], [8, -19], [8, 4], [5, 7]);
  c.fillStyle = '#49332e';
  c.fillRect(-2.5, 0, 5, 7);
  poly('#fff9ef', [-8, 0], [0, -6], [8, 0]);
  poly('#713c2d', [-6, 0], [0, -4], [6, 0]);
  c.fillStyle = '#413d40';
  c.beginPath();
  c.arc(0, -11, 3.6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fff2cd';
  c.beginPath();
  c.arc(0, -11, 2.85, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#453a36';
  c.lineWidth = 0.85;
  c.beginPath();
  c.moveTo(-1.4, -12);
  c.lineTo(0, -11);
  c.lineTo(1, -13);
  c.stroke();
  poly('#274756', [-8, -16], [1, -27], [10, -18], [6, -16]);
  poly('#48776e', [-8, -17], [1, -27], [4, -17]);
  poly('#fffaf1', [-8, -17], [1, -27], [-3, -18]);
  c.fillStyle = '#414354';
  c.fillRect(0.5, -34, 1, 8);
  poly('#c64330', [1, -34], [11, -32], [1, -29]);
  c.restore();
}

// A small skating pond and roadside parking share the inside of the loop.
function square(c: CanvasRenderingContext2D, seed: string) {
  const rng = createRng(seed + ':square');
  c.save();
  c.rotate(0.065);
  c.fillStyle = '#a8bfd1';
  c.beginPath();
  c.ellipse(-22, 0, 19, 9, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fffdfa';
  c.beginPath();
  c.ellipse(-22, 0, 18, 8, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#8fcadd';
  c.beginPath();
  c.ellipse(-22, 0, 16.5, 6.5, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#d7f4fb';
  c.lineWidth = 0.8;
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.ellipse(-26 + i * 5, 0, 7, 3, -0.23, 0.3, 4.7);
    c.stroke();
  }
  // Two skaters and their long shadows give the square a human scale.
  for (const [x, y, coat] of [
    [-28, 1, '#b64431'],
    [-18, -1, '#244d76'],
  ] as const) {
    c.fillStyle = '#5b99b5';
    c.fillRect(x, y, 4, 1);
    c.fillStyle = coat;
    c.fillRect(x - 0.7, y - 3, 1.6, 3);
    c.fillStyle = '#302f34';
    c.fillRect(x - 0.6, y - 4, 1.2, 1.2);
  }
  c.fillStyle = '#9caebd';
  c.fillRect(6, -6, 34, 12);
  for (let i = 0; i < 7; i++) {
    c.fillStyle = '#e6edf0';
    c.fillRect(7 + i * 5, -5, 0.6, 7);
    if (i === 6 || rng() < 0.18) continue;
    c.fillStyle = ['#a43e32', '#264059', '#f4eee4', '#c18b3e'][Math.floor(rng() * 4)];
    c.fillRect(8 + i * 5, -4, 3.4, 6);
    c.fillStyle = '#526879';
    c.fillRect(8.3 + i * 5, -2.5, 2.8, 1.4);
  }
  c.fillStyle = '#9caebd';
  c.fillRect(30, 5, 4, 12);
  for (const [x, y] of [
    [-47, 2],
    [-3, 5],
    [45, 1],
  ]) {
    c.fillStyle = '#274b52';
    c.beginPath();
    c.moveTo(x - 3, y);
    c.lineTo(x, y - 11);
    c.lineTo(x + 3, y);
    c.fill();
    c.fillStyle = '#e5f0f8';
    c.beginPath();
    c.moveTo(x - 2, y - 4);
    c.lineTo(x, y - 11);
    c.lineTo(x + 1, y - 5);
    c.fill();
  }
  c.restore();
}
