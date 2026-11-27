import { smartRoute, simplify } from './routing.js';
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const center = node => ({ x: node.x + node.width / 2, y: node.y + node.height / 2 });
export const gridStep = 22;
export const snap = (value, free) => Math.round(value / (free ? 1 : gridStep)) * (free ? 1 : gridStep);
export const message = kind => /^(Synchronous|Asynchronous|Return|Create|Destroy)Message$/.test(kind);
export const participant = node => !!node && ['Lifeline', 'SequenceActor', 'Activation'].includes(node.kind);
export const emptyRoute = () => ({ points: [], source: null, target: null, messageOffset: null });

export function nearestSide(node, point) {
  const x = clamp((point.x - node.x) / node.width, 0, 1);
  const y = clamp((point.y - node.y) / node.height, 0, 1);
  const sides = [
    ['top', x, Math.abs(point.y - node.y)], ['bottom', x, Math.abs(point.y - node.y - node.height)],
    ['left', y, Math.abs(point.x - node.x)], ['right', y, Math.abs(point.x - node.x - node.width)]
  ];
  const [side, ratio] = sides.reduce((a, b) => a[2] <= b[2] ? a : b);
  return { side, ratio };
}

export function sidePoint(node, anchor) {
  const { side, ratio } = anchor;
  const y = side === 'top' ? node.y : side === 'bottom' ? node.y + node.height : node.y + ratio * node.height;
  const line = (node.kind === 'Lifeline' || node.kind === 'SequenceActor') && y > node.y + 44;
  return {
    x: line ? center(node).x : side === 'left' ? node.x : side === 'right' ? node.x + node.width : node.x + ratio * node.width,
    y
  };
}

function facing(node, target, offset) {
  const start = center(node);
  const dx = target.x - start.x, dy = target.y - start.y;
  if ((Math.abs(dx) / node.width) >= (Math.abs(dy) / node.height)) {
    return { side: dx < 0 ? 'left' : 'right', ratio: clamp(.5 + offset / node.height, .1, .9) };
  }
  return { side: dy < 0 ? 'top' : 'bottom', ratio: clamp(.5 + offset / node.width, .1, .9) };
}

export function timeBase(from, to) {
  return Math.max(from.y + (from.kind === 'Activation' ? 4 : 48), to.y + (to.kind === 'Activation' ? 4 : 48));
}

export function linkGeometry(link, from, to, orthogonal, offset = 0, sequenceIndex = 0, obstacles = []) {
  const route = link.route ?? emptyRoute();
  if (message(link.kind) && participant(from) && participant(to)) {
    const y = timeBase(from, to) + (route.messageOffset ?? (sequenceIndex * 38 + 20));
    const source = { x: center(from).x, y }, target = { x: center(to).x, y };
    if (from === to) {
      target.y += 27;
      return { points: [source, { x: source.x + 40, y }, { x: source.x + 40, y: target.y }, target], sequence: true };
    }
    return { points: [source, target], sequence: true };
  }
  const mode = typeof orthogonal === 'string' ? orthogonal : orthogonal ? 'orthogonal' : 'straight';
  const bends = route.points ?? [];
  const source = sidePoint(from, route.source ?? (from === to && !bends.length
    ? { side: 'right', ratio: .34 } : facing(from, bends[0] ?? center(to), offset)));
  const target = sidePoint(to, route.target ?? (from === to && !bends.length
    ? { side: 'right', ratio: .72 } : facing(to, bends.at(-1) ?? center(from), offset)));
  if (bends.length) return { points: [source, ...bends, target] };
  if (from === to) {
    const outside = from.x + from.width + 38;
    return { points: [source, { x: outside, y: source.y }, { x: outside, y: target.y }, target] };
  }
  if (mode === "straight") return { points: [source, target] };
  if (mode === "smart" || mode === "smooth") {
    return { points: smartRoute(source, target, obstacles.filter(node => node.id !== from.id && node.id !== to.id
      && !(source.x > node.x && source.x < node.x + node.width && source.y > node.y && source.y < node.y + node.height)
      && !(target.x > node.x && target.x < node.x + node.width && target.y > node.y && target.y < node.y + node.height))) };
  }
  const vertical = Math.abs(source.x - target.x) < Math.abs(source.y - target.y);
  const x = (source.x + target.x) / 2;
  const y = (source.y + target.y) / 2;
  return { points: simplify(vertical ? [source, { x: source.x, y }, { x: target.x, y }, target]
    : [source, { x, y: source.y }, { x, y: target.y }, target]) };
}

export function midpoint(points) {
  const lengths = points.slice(1).map((point, i) => Math.hypot(point.x - points[i].x, point.y - points[i].y));
  let rest = lengths.reduce((a, b) => a + b, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    if (length && rest <= length) return {
      x: points[i].x + (points[i + 1].x - points[i].x) * rest / length,
      y: points[i].y + (points[i + 1].y - points[i].y) * rest / length
    };
    rest -= length;
  }
  return points[0];
}

export function nearestSegment(points, position) {
  let distance = Infinity, index = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const fraction = length ? clamp(((position.x - a.x) * dx + (position.y - a.y) * dy) / length, 0, 1) : 0;
    const d = Math.hypot(position.x - a.x - fraction * dx, position.y - a.y - fraction * dy);
    if (d < distance) { distance = d; index = i; }
  }
  return index;
}

export function resizeNode(node, before, direction, pointer, free, children) {
  const x = before.x, y = before.y, right = x + before.width, bottom = y + before.height;
  const minWidth = node.kind === 'Activation' ? 12 : 42;
  const minHeight = participant(node) && node.kind !== 'Activation' ? 85 : 34;
  let left = direction.includes('w') ? Math.min(snap(pointer.x, free), right - minWidth) : x;
  let top = direction.includes('n') ? Math.min(snap(pointer.y, free), bottom - minHeight) : y;
  let endX = direction.includes('e') ? Math.max(snap(pointer.x, free), x + minWidth) : right;
  let endY = direction.includes('s') ? Math.max(snap(pointer.y, free), y + minHeight) : bottom;
  for (const child of children) {
    left = Math.min(left, child.x - 12);
    top = Math.min(top, child.y - 24);
    endX = Math.max(endX, child.x + child.width + 12);
    endY = Math.max(endY, child.y + child.height + 12);
  }
  Object.assign(node, { x: left, y: top, width: endX - left, height: endY - top });
}
