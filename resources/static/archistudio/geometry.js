import { smartRoute, simplify } from './routing.js';
import { gridCeil, gridFloor, gridStep, snap } from './lattice.js';
export { gridStep, snap } from './lattice.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const center = node => ({ x: node.x + node.width / 2, y: node.y + node.height / 2 });
export const message = kind => /^(Synchronous|Asynchronous|Return|Create|Destroy)Message$/.test(kind);
export const participant = node => !!node && (lifeline(node) || node.kind==='Activation');
export const emptyRoute = () => ({ points: [], source: null, target: null, messageOffset: null, free: false });

export const sideNormal = {
  left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
  top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 }
};
const horizontalSide = side => side === 'top' || side === 'bottom';
export const lifeline = node => ['Lifeline', 'SequenceActor', 'SequenceRounded', 'SequenceBoundary', 'SequenceControl', 'SequenceEntity', 'SequenceDatabase', 'SequenceQueue', 'SequenceCollections', 'SequenceIcon', 'SequenceGate'].includes(node?.kind);
const axis = (node, side) => horizontalSide(side) ? [node.x, node.width] : [node.y, node.height];

function outline(node) {
  const size = Math.min(node.width, node.height);
  if (node.family === 'event' || node.kind?.endsWith('Junction')) return { rx: size * .46, ry: size * .46, round: true };
  if (node.family === 'gateway') return { rx: size * .44, ry: size * .44, round: false };
  if (node.kind === 'Ellipse' || node.kind === 'Diamond') {
    return { rx: node.width / 2, ry: node.height / 2, round: node.kind === 'Ellipse' };
  }
  return null;
}

function portAxis(node, side, headerOnly = false) {
  const [start, total] = axis(node, side);
  const shape = outline(node);
  if (shape) {
    const radius = horizontalSide(side) ? shape.rx : shape.ry;
    return [start + total / 2 - radius, radius * 2];
  }
  return [start, headerOnly && lifeline(node) && !horizontalSide(side) ? Math.min(44, total) : total];
}
const range = (start, extent) => {
  const from = gridCeil(start), to = gridFloor(start + extent);
  if (to < from) return null;
  return [from, to];
};
const quantizeAxis = (position, start, extent, free) => {
  if (free) return clamp(snap(position, true), start, start + extent);
  const span = range(start, extent);
  return span ? clamp(snap(position), ...span) : start + extent / 2;
};

export function gridPorts(node, side) {
  const [start, extent] = portAxis(node, side, true);
  const span = range(start, extent);
  const [origin, total] = axis(node, side);
  if (!span) return [{ side, ratio: (start + extent / 2 - origin) / total }];
  const ports = [];
  for (let value = span[0]; value <= span[1]; value += gridStep) {
    ports.push({ side, ratio: (value - origin) / total });
  }
  return ports;
}

export function nearestSide(node, point, free = false) {
  const sides = [
    ['top', point.x, Math.abs(point.y - node.y)], ['bottom', point.x, Math.abs(point.y - node.y - node.height)],
    ['left', point.y, Math.abs(point.x - node.x)], ['right', point.y, Math.abs(point.x - node.x - node.width)]
  ];
  const [side, position] = sides.reduce((a, b) => a[2] <= b[2] ? a : b);
  const [origin, total] = axis(node, side);
  const [start, extent] = portAxis(node, side);
  return { side, ratio: (quantizeAxis(position, start, extent, free) - origin) / total, free };
}

export function sidePoint(node, anchor) {
  const { side, ratio, free } = anchor;
  const [origin, total] = axis(node, side);
  const [start, extent] = portAxis(node, side);
  const coordinate = quantizeAxis(origin + ratio * total, start, extent, free);
  const shape = outline(node);
  if (shape) {
    const { x, y } = center(node);
    const horizontal = horizontalSide(side);
    const axisOffset = Math.min(1, Math.abs(coordinate - (horizontal ? x : y)) / (horizontal ? shape.rx : shape.ry));
    const scale = shape.round ? Math.sqrt(1 - axisOffset ** 2) : 1 - axisOffset;
    return horizontal ? { x: coordinate, y: y + sideNormal[side].y * shape.ry * scale }
      : { x: x + sideNormal[side].x * shape.rx * scale, y: coordinate };
  }
  let x = horizontalSide(side) ? coordinate : side === 'left' ? node.x : node.x + node.width;
  const y = horizontalSide(side) ? side === 'top' ? node.y : node.y + node.height : coordinate;
  if (lifeline(node) && y > node.y + 44) x = center(node).x;
  return { x, y };
}

// Imports and pixel-sized nodes can have edges outside the grid. A short perpendicular lead
// joins a real boundary port to a lattice lane without shifting or scaling the node itself.
function lead(point, side) {
  const normal = sideNormal[side];
  const horizontal = !!normal.x;
  const major = horizontal ? point.x : point.y;
  const minor = horizontal ? point.y : point.x;
  const direction = horizontal ? normal.x : normal.y;
  const boundary = direction < 0 ? gridFloor(major) : gridCeil(major);
  const approach = boundary === major ? boundary + direction * gridStep : boundary;
  const bend = horizontal ? { x: approach, y: minor } : { x: minor, y: approach };
  return [point, bend, { x: snap(bend.x), y: snap(bend.y) }];
}

function manhattan(from, to, side, free = false) {
  if (from.x === to.x || from.y === to.y) return [from, to];
  const x = snap((from.x + to.x) / 2, free), y = snap((from.y + to.y) / 2, free);
  return horizontalSide(side) ? [from, { x: from.x, y }, { x: to.x, y }, to]
    : [from, { x, y: from.y }, { x, y: to.y }, to];
}

function manualPath(from, bends, to, side) {
  const points = [from];
  for (const [index, next] of [...bends, to].entries()) {
    const previous = points.at(-1);
    if (previous.x !== next.x && previous.y !== next.y) {
      const verticalFirst = index === 0 && horizontalSide(side);
      points.push(verticalFirst ? { x: previous.x, y: next.y } : { x: next.x, y: previous.y });
    }
    points.push(next);
  }
  return points;
}

function facing(node, target, offset) {
  const start = center(node);
  const dx = target.x - start.x, dy = target.y - start.y;
  if ((Math.abs(dx) / node.width) >= (Math.abs(dy) / node.height)) {
    return { side: dx < 0 ? 'left' : 'right', ratio: clamp(.5 + offset / node.height, .1, .9) };
  }
  return { side: dy < 0 ? 'top' : 'bottom', ratio: clamp(.5 + offset / node.width, .1, .9) };
}

function manualGeometry(path, waypoints, free = false) {
  const points = simplify(path, free);
  const corners = new Set(points.slice(1, -1));
  const bendHandles = waypoints.flatMap((point, index) => corners.has(point) ? [{ point, index }] : []);
  return { points, bendHandles };
}

export function timeBase(from, to) {
  return Math.max(from.y + (from.kind === 'Activation' ? 4 : 48), to.y + (to.kind === 'Activation' ? 4 : 48));
}

// Use the overlap of facing outlines rather than introducing elbows between their centres.
function alignedPorts(from,to,route,anchors,offset,mode,obstacles) {
  let sides;
  if(from.x+from.width<to.x)sides=['right','left'];
  else if(to.x+to.width<from.x)sides=['left','right'];
  else if(from.y+from.height<to.y)sides=['bottom','top'];
  else if(to.y+to.height<from.y)sides=['top','bottom'];
  if(!sides || route.source&&route.source.side!==sides[0] || route.target&&route.target.side!==sides[1])return null;
  anchors={source:{...anchors.source,side:sides[0]},target:{...anchors.target,side:sides[1]}};
  const side=sides[0],normal=sideNormal[side];
  const along=normal.x?'y':'x', across=normal.x?'x':'y';
  const [a,aw]=portAxis(from,side), [b,bw]=portAxis(to,anchors.target.side);
  const low=Math.max(a,b), high=Math.min(a+aw,b+bw);
  if (low>high) return null;
  const coordinate=route.source ? sidePoint(from,route.source)[along] : route.target ? sidePoint(to,route.target)[along]
    : clamp(snap((low+high)/2+offset),low,high);
  const attach=(node,anchor,locked)=>{
    if(locked)return anchor;
    const [start,size]=axis(node,anchor.side);
    return {...anchor,ratio:(coordinate-start)/size,free:!!(route.source?.free||route.target?.free)};
  };
  const source=attach(from,anchors.source,route.source), target=attach(to,anchors.target,route.target);
  const p=sidePoint(from,source), q=sidePoint(to,target);
  if (Math.abs(p[along]-q[along])>.00001 || (q[across]-p[across])*normal[across]<=0) return null;
  if (mode==='smart'||mode==='smooth') {
    const length=across==='x'?'width':'height', thickness=along==='x'?'width':'height';
    const inside=(n,pt)=>pt.x>n.x && pt.x<n.x+n.width && pt.y>n.y && pt.y<n.y+n.height;
    if(obstacles.some(n=>n.id!==from.id && n.id!==to.id && !inside(n,p) && !inside(n,q)
      && p[along]>n[along] && p[along]<n[along]+n[thickness]
      && Math.max(p[across],q[across])>n[across] && Math.min(p[across],q[across])<n[across]+n[length]))return null;
  }
  return {points:[p,q],anchors:{source,target}};
}

export function linkGeometry(link, from, to, orthogonal, offset = 0, sequenceIndex = 0, obstacles = [], spacing = 44, existing = []) {
  const route = link.route ?? emptyRoute();
  const free = route.free === true;
  if (message(link.kind) && participant(from) && participant(to)) {
    const base = timeBase(from, to);
    const requestedY = Math.max(free ? base : gridCeil(base), snap(base + (route.messageOffset ?? (sequenceIndex * 44 + 22)), free));
    const self = from === to;
    const bottom = Math.min(...[from,to].filter(n=>n.kind==='Activation').map(n=>n.y+n.height));
    const y = Math.min(requestedY,bottom);
    const right = self || center(to).x >= center(from).x;
    const [upper, lower] = route.points ?? [];
    const manualLoop = self && upper && lower && upper.x === lower.x && lower.y > upper.y;
    const delay=Number(link.details?.sequence?.lag||0)*32;
    const targetY = self ? y + (manualLoop ? lower.y - upper.y : free ? 27 : gridStep) : y+delay;
    function endpoint(node, time, useRight) {
      let activation = node.kind === 'Activation' ? node : null;
      if (!activation) {
        let parent=node.id;
        const visited=new Set();
        while (parent && !visited.has(parent)) {
          visited.add(parent);
          const child=obstacles.filter(n=>n.kind==='Activation' && n.parent===parent && n.y<=time && n.y+n.height>=time)
            .sort((a,b)=>b.y-a.y)[0];
          if(!child)break;
          activation=child;parent=child.id;
        }
      }
      if (!activation) return {x:center(node).x,y:time};
      return {x:activation.x+(useRight?activation.width:0), y:clamp(time,activation.y,activation.y+activation.height)};
    }
    const source = endpoint(from,y,right), target = endpoint(to,targetY,self || !right);
    if (self) {
      const loop = manualLoop ? Math.max(source.x + 1, upper.x) : free ? source.x + 40 : gridCeil(source.x + 33);
      return { points: [source, { x: loop, y:source.y }, { x: loop, y:target.y }, target], sequence: true };
    }
    return { points: [source, target], sequence: true };
  }
  const mode = typeof orthogonal === 'string' ? orthogonal : orthogonal ? 'orthogonal' : 'straight';
  const bends = route.points ?? [];
  const sourceAnchor = route.source ?? (from === to && !bends.length
    ? { side: 'right', ratio: .27 } : facing(from, bends[0] ?? center(to), offset));
  const targetAnchor = route.target ?? (from === to && !bends.length
    ? { side: 'right', ratio: .69 } : facing(to, bends.at(-1) ?? center(from), offset));
  const source = sidePoint(from, sourceAnchor), target = sidePoint(to, targetAnchor);
  const anchors = { source: sourceAnchor, target: targetAnchor };
  if (from !== to && !bends.length && mode !== 'straight') {
    const aligned=alignedPorts(from,to,route,anchors,offset,mode,obstacles);
    if(aligned)return aligned;
  }
  if (free && bends.length || mode === 'straight' && from !== to)
    return { ...manualGeometry([source, ...bends, target], bends, true), anchors };
  const sourceLead = sourceAnchor.free ? [source] : lead(source, sourceAnchor.side);
  const targetLead = targetAnchor.free ? [target] : lead(target, targetAnchor.side);
  const start = sourceLead.at(-1), end = targetLead.at(-1);
  let points;
  if (bends.length) {
    const waypoints = bends.map(point => ({ x: snap(point.x), y: snap(point.y) }));
    points = manualPath(start, waypoints, end, sourceAnchor.side);
    return { ...manualGeometry([...sourceLead, ...points, ...targetLead.reverse()], waypoints), anchors };
  } else if (from === to) {
    const outside = gridCeil(from.x + from.width + 2 * gridStep);
    points = [start, { x: outside, y: start.y }, { x: outside, y: end.y }, end];
  } else if (mode === 'smart' || mode === 'smooth') {
    points = smartRoute(start, end, obstacles.filter(node => node.id !== from.id && node.id !== to.id
      && !(source.x > node.x && source.x < node.x + node.width && source.y > node.y && source.y < node.y + node.height)
      && !(target.x > node.x && target.x < node.x + node.width && target.y > node.y && target.y < node.y + node.height)), free, spacing, existing);
  } else {
    points = manhattan(start, end, sourceAnchor.side, free);
  }
  return { points: simplify([...sourceLead, ...points, ...targetLead.reverse()]), anchors };
}

// Capture geometry once so intermediate pointer events cannot accumulate bends or rounding errors.
export function trackMovedRoutes(sheet,layouts,affected){
  const tracked=[];
  for(const link of sheet.links){
    if(!affected.has(link.source)&&!affected.has(link.target))continue;
    const layout=layouts.get(link.id);
    if(!layout)continue;
    const {from,to}=layout;
    tracked.push({link,layout,route:link.route,ax:from.x,ay:from.y,bx:to.x,by:to.y});
  }
  return ()=>{
    for(const {link,layout,route,ax,ay,bx,by} of tracked){
      const {from,to,points,anchors}=layout;
      const dx=from.x-ax,dy=from.y-ay,tx=to.x-bx,ty=to.y-by;
      if(dx===tx && dy===ty){
        link.route=route?.points?.length && (dx||dy) ? {...route,points:route.points.map(p=>({x:p.x+dx,y:p.y+dy}))} : route;
        continue;
      }
      if(layout.sequence){link.route=route;continue}
      link.route=null;
      if(points.length!==2 || !anchors || (dx||dy)&&(tx||ty))continue;
      const moving=dx||dy?'source':'target';
      const candidate={...emptyRoute(),[moving]:anchors[moving]};
      // Keep the position on the moving outline when the other outline can accept that same straight run.
      const aligned=alignedPorts(from,to,candidate,anchors,layout.offset??0,'orthogonal',[]);
      if(aligned && (points[0].x===points[1].x || points[0].y===points[1].y))link.route={...candidate,...aligned.anchors};
    }
  };
}

// Use the displayed polyline, which includes elbows introduced by automatic routing.
export function moveRouteSegment(layout, index, dx, dy, pixel, before) {
  const path = layout.points, a = path[index], b = path[index + 1];
  if (layout.sequence) {
    const route = { ...(before ?? emptyRoute()), free: pixel };
    const base = timeBase(layout.from, layout.to);
    const minimum = pixel ? 1 : gridStep;
    let time = Math.max(pixel ? base : gridCeil(base), snap(path[0].y + dy, pixel));
    if (layout.from === layout.to) {
      const upper = path[1], lower = path[2];
      const x = index === 1 ? Math.max(path[0].x + minimum, snap(upper.x + dx, pixel)) : upper.x;
      time = index === 0 ? Math.max(base, Math.min(time, lower.y - minimum)) : upper.y;
      const end = index === 2 ? Math.max(time + minimum, snap(lower.y + dy, pixel)) : lower.y;
      route.points = [{ x, y:time }, { x, y:end }];
    }
    route.messageOffset = time - base;
    return route;
  }
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (!length) return before;
  const nx = (a.y - b.y) / length, ny = (b.x - a.x) / length;
  const lane = nx * a.x + ny * a.y;
  const shift = snap(lane + nx * dx + ny * dy, pixel) - lane;
  if (!shift) return before;
  const translate = p => ({ x: p.x + nx * shift, y: p.y + ny * shift });
  const points = path.slice();
  points[index] = translate(a);
  points[index + 1] = translate(b);
  const anchors = { ...layout.anchors };

  function attach(key, node, original) {
    const side = anchors[key].side, horizontal = horizontalSide(side);
    const normalComponent = horizontal ? nx : ny;
    if (Math.abs(normalComponent) > 1e-8) {
      const [origin, total] = axis(node, side);
      const coordinate = (horizontal ? original.x : original.y) + shift / normalComponent;
      const anchor = { side, ratio: clamp((coordinate - origin) / total, 0, 1), free: pixel };
      const port = sidePoint(node, anchor);
      if (Math.abs(nx * port.x + ny * port.y - lane - shift) < 0.001) {
        anchors[key] = anchor;
        return [port];
      }
    }
    // Outside the available ports, keep the attachment and join the displaced segment.
    const normal = sideNormal[side];
    const lead = { x: original.x + normal.x * gridStep, y: original.y + normal.y * gridStep };
    const distance = lane + shift - nx * lead.x - ny * lead.y;
    return [original, lead, { x: lead.x + nx * distance, y: lead.y + ny * distance }];
  }
  if (index + 2 === path.length) points.splice(-1, 1, ...attach('target', layout.to, b).reverse());
  if (index === 0) points.splice(0, 1, ...attach('source', layout.from, a));
  const moved = simplify(points, true);
  const bends = moved.slice(1, -1);
  // A diagonal in a routed view needs a waypoint to retain its explicit straight path.
  if (!bends.length && nx && ny) bends.push(midpoint(moved));
  return { ...(before ?? emptyRoute()), ...anchors, free: true, points: bends };
}

export function midpoint(points, fraction = .5) {
  const lengths = points.slice(1).map((point, i) => Math.hypot(point.x - points[i].x, point.y - points[i].y));
  let rest = lengths.reduce((a, b) => a + b, 0) * fraction;
  for (const [i, length] of lengths.entries()) {
    if (length && rest <= length) return {
      x: points[i].x + (points[i + 1].x - points[i].x) * rest / length,
      y: points[i].y + (points[i + 1].y - points[i].y) * rest / length
    };
    rest -= length;
  }
  return points[0];
}

export function projectLabel(points,point) {
  let distance=Infinity,along=0,total=0,anchor=points[0];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], x=b.x-a.x, y=b.y-a.y, length=Math.hypot(x,y);
    if (!length) continue;
    const fraction=clamp(((point.x-a.x)*x+(point.y-a.y)*y)/(length*length),0,1);
    const projected={x:a.x+fraction*x,y:a.y+fraction*y};
    const separation=Math.hypot(point.x-projected.x,point.y-projected.y);
    if(separation<distance){distance=separation;along=total+fraction*length;anchor=projected}
    total+=length;
  }
  return {position:total?along/total:.5,dx:point.x-anchor.x,dy:point.y-anchor.y};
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
  const minWidth=free?1:gridStep,minHeight=minWidth;
  let left = direction.includes('w') ? Math.min(snap(pointer.x, free), right - minWidth) : x;
  let top = direction.includes('n') ? Math.min(snap(pointer.y, free), bottom - minHeight) : y;
  let endX = direction.includes('e') ? Math.max(snap(pointer.x, free), x + minWidth) : right;
  let endY = direction.includes('s') ? Math.max(snap(pointer.y, free), y + minHeight) : bottom;
  Object.assign(node, { x: left, y: top, width: endX - left, height: endY - top });
}
