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
    if (previous && ((previous.x === last.x && last.x === point.x) || (previous.y === last.y && last.y === point.y))) result.pop();
    result.push(point);
  }
  return result;
}

export function smartRoute(from, to, obstacles) {
  const pad = 12;
  const area = { left: Math.min(from.x, to.x), right: Math.max(from.x, to.x),
    top: Math.min(from.y, to.y), bottom: Math.max(from.y, to.y) };
  const nearby = obstacles.map(node => ({ left: node.x - pad, right: node.x + node.width + pad,
    top: node.y - pad, bottom: node.y + node.height + pad }))
    .filter(box => box.left <= area.right + 160 && box.right >= area.left - 160 && box.top <= area.bottom + 160 && box.bottom >= area.top - 160)
    .slice(0, 36);
  const x = new Set([(from.x + to.x) / 2, from.x, to.x, area.left - 18, area.right + 18]);
  const y = new Set([(from.y + to.y) / 2, from.y, to.y, area.top - 18, area.bottom + 18]);
  for (const box of nearby) {
    x.add(box.left - 1); x.add(box.right + 1);
    y.add(box.top - 1); y.add(box.bottom + 1);
  }
  const candidates = [];
  for (const column of x) candidates.push([from, { x: column, y: from.y }, { x: column, y: to.y }, to]);
  for (const row of y) candidates.push([from, { x: from.x, y: row }, { x: to.x, y: row }, to]);
  const score = route => route.slice(1).reduce((total, point, index) => {
    const previous = route[index];
    return total + length(previous, point) + 6 + nearby.filter(box => collision(previous, point, box)).length * 100000;
  }, 0);
  return candidates.map(simplify).reduce((best, route) => score(route) < score(best) ? route : best);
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
