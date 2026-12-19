// Projected trail-map symbols. A narrow cut through the forest makes each
// cable legible without covering the adjacent glades with a thick outline.
type Point = { x: number; y: number };
type Line = { bottom: Point; top: Point; colour: string; spans: number };

export function planLifts(w: number, h: number, base: number, west: Point, east: Point) {
  const scale = Math.min(w / 475, h / 550);
  const unit = Math.min(w / 680, h / 560);
  const y = h * 0.883 - 63 * unit;
  const lines: Line[] = [
    { bottom: { x: base - 39 * unit, y }, top: west, colour: '#b34133', spans: 10 },
    { bottom: { x: base + 39 * unit, y: y + 4 * unit }, top: east, colour: '#126b77', spans: 8 },
  ];
  return {
    lines,
    cleared(x: number, y: number) {
      for (const { top, bottom } of lines) {
        if (x < Math.min(top.x, bottom.x) - 16 * scale || x > Math.max(top.x, bottom.x) + 16 * scale)
          continue;
        const t = (bottom.y - y) / (bottom.y - top.y);
        const dx = x - bottom.x - (top.x - bottom.x) * t;
        if (t >= 0 && t <= 1 && Math.abs(dx) < 4.6 * scale) return true;
        if (
          ((top.x - x) / (16 * scale)) ** 2 + ((top.y - y) / (9 * scale)) ** 2 < 1 ||
          ((bottom.x - x) / (16 * scale)) ** 2 + ((bottom.y - y) / (9 * scale)) ** 2 < 1
        )
          return true;
      }
      return false;
    },
    paint(c: CanvasRenderingContext2D) {
      c.save();
      c.scale(scale, scale);
      c.lineJoin = 'round';
      c.lineCap = 'round';
      for (const line of lines) drawLift(c, line, scale);
      c.restore();
    },
  };
}

function drawLift(c: CanvasRenderingContext2D, { bottom, top, colour, spans }: Line, scale: number) {
  const point = (t: number) => ({
    x: (bottom.x + (top.x - bottom.x) * t) / scale,
    y: (bottom.y + (top.y - bottom.y) * t) / scale - 9 + 2 * t,
  });
  const ink = '#193650';
  function stroke(path: Path2D, width: number, paint: string) {
    c.lineWidth = width;
    c.strokeStyle = paint;
    c.stroke(path);
  }
  const towers = new Path2D(),
    shadows = new Path2D();
  for (let i = 1; i < spans; i++) {
    const t = i / spans,
      { x, y } = point(t);
    const foot = y + 9 - 2 * t;
    shadows.moveTo(x, foot);
    shadows.lineTo(x + 7, foot + 2);
    towers.moveTo(x, foot);
    towers.lineTo(x, y);
    towers.moveTo(x - 4, y);
    towers.lineTo(x + 4, y);
    towers.moveTo(x - 2.5, y);
    towers.lineTo(x, y + 3);
    towers.lineTo(x + 2.5, y);
  }
  stroke(shadows, 1.8, '#6089b280');
  stroke(towers, 2.3, '#f4fbffcf');
  stroke(towers, 1.15, ink);
  for (const side of [-1, 1]) {
    const cable = new Path2D();
    const start = point(0);
    cable.moveTo(start.x + side * 2.8, start.y);
    for (let i = 0; i < spans; i++) {
      const mid = point((i + 0.5) / spans),
        end = point((i + 1) / spans);
      cable.quadraticCurveTo(mid.x + side * 2.8, mid.y + 2.5, end.x + side * 2.8, end.y);
    }
    stroke(cable, 2.3, '#ffffffdc');
    stroke(cable, 1.12, ink);
    // Offset the return chairs. Match the cable's quadratic sag at each hanger.
    const f = side === 1 ? 0.32 : 0.68;
    for (let i = 0; i < spans; i++) {
      const t = (i + f) / spans,
        p = point(t);
      c.save();
      c.translate(p.x + side * 2.8, p.y + 5 * f * (1 - f));
      c.scale(1 - 0.13 * t, 1 - 0.13 * t);
      c.fillStyle = ink;
      c.fillRect(-0.5, 0, 1, 4);
      c.fillRect(-2.6, 3, 5.2, 3);
      c.fillStyle = colour;
      c.fillRect(-2, 3.3, 4, 1.7);
      c.fillStyle = '#f6fbff';
      c.fillRect(-2.7, 5, 5.4, 0.75);
      c.restore();
    }
  }
  for (const t of [0, 1]) {
    const p = point(t);
    c.save();
    c.translate(p.x, p.y + 9 - 2 * t);
    const size = t ? 0.83 : 1.12;
    c.scale(size, size);
    c.fillStyle = '#628eb577';
    c.beginPath();
    c.ellipse(5, 1, 14, 2.9, 0.12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = ink;
    for (const x of [-6, 4]) {
      c.fillRect(x, -7, 2, 7);
      c.fillRect(x - 1, -1, 4, 1.5);
    }
    c.beginPath();
    c.roundRect(-11, -13, 22, 9, 3);
    c.fill();
    c.fillStyle = colour;
    c.fillRect(-10, -9, 20, 4);
    c.fillStyle = '#fffcf0';
    c.beginPath();
    c.moveTo(-10, -10);
    c.lineTo(-6, -14);
    c.lineTo(9, -14);
    c.lineTo(11, -10);
    c.fill();
    c.fillStyle = '#c2e1f1';
    for (let i = -8; i <= 6; i += 4) c.fillRect(i, -8, 2.8, 1.5);
    c.restore();
  }
}
