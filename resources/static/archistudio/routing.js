import { gridCeil, gridFloor, gridStep, snap } from './lattice.js';

function length(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function collision(a, b, box) {
  return a.x === b.x ? a.x > box.left && a.x < box.right &&
    Math.max(a.y, b.y) > box.top && Math.min(a.y, b.y) < box.bottom
    : a.y > box.top && a.y < box.bottom && Math.max(a.x, b.x) > box.left && Math.min(a.x, b.x) < box.right;
}

export function simplify(points) {
  const result = [];
  for (const point of points) {
    const last = result.at(-1);
    if (last?.x === point.x && last?.y === point.y) continue;
    const previous = result.at(-2);
    if (previous && ((previous.x === last.x && last.x === point.x) || (previous.y === last.y && last.y === point.y))
        && (last.x - previous.x) * (point.x - last.x) + (last.y - previous.y) * (point.y - last.y) >= 0) result.pop();
    result.push(point);
  }
  return result;
}

export function smartRoute(from, to, obstacles, free = false) {
  const pad = 12;
  const area = { left: Math.min(from.x, to.x), right: Math.max(from.x, to.x),
    top: Math.min(from.y, to.y), bottom: Math.max(from.y, to.y) };
  const nearby = obstacles.map(node => ({ left: node.x - pad, right: node.x + node.width + pad,
    top: node.y - pad, bottom: node.y + node.height + pad }))
    .filter(box => box.left <= area.right + 160 && box.right >= area.left - 160 && box.top <= area.bottom + 160 && box.bottom >= area.top - 160)
    .slice(0, 36);
  const x = new Set([snap((from.x + to.x) / 2, free), from.x, to.x, free ? area.left - 18 : gridFloor(area.left - gridStep), free ? area.right + 18 : gridCeil(area.right + gridStep)]);
  const y = new Set([snap((from.y + to.y) / 2, free), from.y, to.y, free ? area.top - 18 : gridFloor(area.top - gridStep), free ? area.bottom + 18 : gridCeil(area.bottom + gridStep)]);
  for (const box of nearby) {
    x.add(free ? box.left - 1 : gridFloor(box.left)); x.add(free ? box.right + 1 : gridCeil(box.right));
    y.add(free ? box.top - 1 : gridFloor(box.top)); y.add(free ? box.bottom + 1 : gridCeil(box.bottom));
  }
  const candidates = [];
  for (const column of x) candidates.push([from, { x: column, y: from.y }, { x: column, y: to.y }, to]);
  for (const row of y) candidates.push([from, { x: from.x, y: row }, { x: to.x, y: row }, to]);
  const score = route => route.slice(1).reduce((total, point, index) => {
    const previous = route[index];
    return total + length(previous, point) + 6 + nearby.filter(box => collision(previous, point, box)).length * 100000;
  }, 0);
  let best, bestScore = Infinity;
  for (const candidate of candidates) {
    const route = simplify(candidate);
    const value = score(route);
    if (value < bestScore) { best = route; bestScore = value; }
  }
  return best;
}

export function routePath(points, smooth) {
  if (!smooth) return points.map((point, index) => (index ? 'L' : 'M') + point.x + ' ' + point.y).join(' ');
  const commands = ['M' + points[0].x + ' ' + points[0].y];
  const toward = (a, b) => {
    const ratio = Math.min(.42, 12 / Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)));
    return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
  };
  for (let i = 1; i < points.length - 1; i++) {
    const before = toward(points[i], points[i - 1]);
    const after = toward(points[i], points[i + 1]);
    commands.push('L' + before.x + ' ' + before.y, 'Q' + points[i].x + ' ' + points[i].y + ' ' + after.x + ' ' + after.y);
  }
  return commands.concat('L' + points.at(-1).x + ' ' + points.at(-1).y).join(' ');
}
