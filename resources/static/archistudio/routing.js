import { gridCeil, gridFloor, gridStep, snap } from './lattice.js';

function length(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function collision(a, b, box) {
  return a.x === b.x ? a.x > box.left && a.x < box.right &&
    Math.max(a.y, b.y) > box.top && Math.min(a.y, b.y) < box.bottom
    : a.y > box.top && a.y < box.bottom && Math.max(a.x, b.x) > box.left && Math.min(a.x, b.x) < box.right;
}

function redundantTurn(a, b, c, free) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const ex = c.x - b.x, ey = c.y - b.y;
  if (dx === 0 && ex === 0 || dy === 0 && ey === 0) return true;
  if (!free) return false;
  const cross = Math.abs(dx * ey - dy * ex);
  if (cross === 0) return true;
  // Imported bends can have half-pixel coordinates while the port is rounded to a pixel.
  return dx * ex + dy * ey < 0 && cross <= 0.5 * Math.max(Math.hypot(dx, dy), Math.hypot(ex, ey));
}

export function simplify(points, free = false) {
  const result = [];
  for (const point of points) {
    // Removing a complete out-and-back can expose the preceding turn.
    while (result.length) {
      const last = result.at(-1);
      const duplicate = last.x === point.x && last.y === point.y;
      if (!duplicate && (result.length < 2 || !redundantTurn(result.at(-2), last, point, free))) break;
      result.pop();
    }
    result.push(point);
  }
  return result;
}

export function smartRoute(from, to, obstacles, free = false, spacing = 44, existing = []) {
  const pad = Math.max(4,Math.round(spacing/3));
  const area = { left: Math.min(from.x, to.x), right: Math.max(from.x, to.x),
    top: Math.min(from.y, to.y), bottom: Math.max(from.y, to.y) };
  const nearby = obstacles.map(node => ({ left: node.x - pad, right: node.x + node.width + pad,
    top: node.y - pad, bottom: node.y + node.height + pad }))
    .filter(box => box.left <= area.right + 160 && box.right >= area.left - 160 && box.top <= area.bottom + 160 && box.bottom >= area.top - 160);
  const x = new Set([snap((from.x + to.x) / 2, free), from.x, to.x, free ? area.left - 18 : gridFloor(area.left - gridStep), free ? area.right + 18 : gridCeil(area.right + gridStep)]);
  const y = new Set([snap((from.y + to.y) / 2, free), from.y, to.y, free ? area.top - 18 : gridFloor(area.top - gridStep), free ? area.bottom + 18 : gridCeil(area.bottom + gridStep)]);
  for (const box of nearby) {
    x.add(free ? box.left - 1 : gridFloor(box.left)); x.add(free ? box.right + 1 : gridCeil(box.right));
    y.add(free ? box.top - 1 : gridFloor(box.top)); y.add(free ? box.bottom + 1 : gridCeil(box.bottom));
  }
  // Prefer a clean two-bend path. Penalize crossings away from shared endpoints.
  const crossing=(a,b,c,d)=>{
    const vertical=a.x===b.x && c.y===d.y,horizontal=a.y===b.y && c.x===d.x;
    if(!vertical && !horizontal)return false;
    const x=vertical?a.x:c.x,y=vertical?c.y:a.y;
    const touches=p=>p.x===x && p.y===y;
    if((touches(from)||touches(to)) && (touches(c)||touches(d)))return false;
    const within=(v,u,w)=>v>=Math.min(u,w) && v<=Math.max(u,w);
    return within(x,a.x,b.x) && within(x,c.x,d.x) && within(y,a.y,b.y) && within(y,c.y,d.y);
  };
  const segments=existing.filter(([a,b])=>Math.min(a.x,b.x)<=area.right+160 && Math.max(a.x,b.x)>=area.left-160 &&
    Math.min(a.y,b.y)<=area.bottom+160 && Math.max(a.y,b.y)>=area.top-160);
  for(const [a,b] of segments){
    if(a.x===b.x){
      y.add(gridFloor(Math.min(a.y,b.y)-gridStep));y.add(gridCeil(Math.max(a.y,b.y)+gridStep));
    }else if(a.y===b.y){
      x.add(gridFloor(Math.min(a.x,b.x)-gridStep));x.add(gridCeil(Math.max(a.x,b.x)+gridStep));
    }
  }
  const candidates = [];
  for (const column of x) candidates.push([from, { x: column, y: from.y }, { x: column, y: to.y }, to]);
  for (const row of y) candidates.push([from, { x: from.x, y: row }, { x: to.x, y: row }, to]);
  const cost=(a,b)=>length(a,b)+segments.reduce((sum,[c,d])=>sum+(crossing(a,b,c,d)?spacing*2:0),0);
  const blocked=(a,b)=>nearby.some(box=>collision(a,b,box));
  let best, bestScore=Infinity, bestBlocked=Infinity;
  for(const candidate of candidates){
    const route=simplify(candidate);
    let hits=0,score=0;
    for(let i=1;i<route.length;i++){hits+=Number(blocked(route[i-1],route[i]));score+=cost(route[i-1],route[i])+6}
    if(hits<bestBlocked || hits===bestBlocked && score<bestScore){best=route;bestScore=score;bestBlocked=hits}
  }
  if(!bestBlocked)return best;
  // Staggered obstacles can require more than two bends. Search their clearance lanes.
  const xs=[...x].sort((a,b)=>a-b),ys=[...y].sort((a,b)=>a-b),width=xs.length;
  if(width*ys.length>40000)return best;
  const start=ys.indexOf(from.y)*width+xs.indexOf(from.x),end=ys.indexOf(to.y)*width+xs.indexOf(to.x);
  const position=i=>({x:xs[i%width],y:ys[Math.floor(i/width)]});
  const queue=[],dist=new Map([[start,0]]),previous=new Map();
  function push(entry){
    let i=queue.length;queue.push(entry);
    while(i){const parent=(i-1)>>1;if(queue[parent][0]<=entry[0])break;queue[i]=queue[parent];i=parent}
    queue[i]=entry;
  }
  function pop(){
    const first=queue[0],last=queue.pop();if(!queue.length)return first;
    let i=0;
    while(i*2+1<queue.length){
      let child=i*2+1;if(child+1<queue.length && queue[child+1][0]<queue[child][0])child++;
      if(queue[child][0]>=last[0])break;queue[i]=queue[child];i=child;
    }
    queue[i]=last;return first;
  }
  push([length(from,to),start,0]);
  while(queue.length){
    const [,id,travel]=pop();if(travel!==dist.get(id))continue;
    if(id===end){
      const route=[];for(let i=end;i!==undefined;i=previous.get(i))route.push(position(i));
      return simplify(route.reverse());
    }
    const here=position(id),neighbors=[];
    if(id%width)neighbors.push(id-1);if(id%width<width-1)neighbors.push(id+1);
    if(id>=width)neighbors.push(id-width);if(id+width<width*ys.length)neighbors.push(id+width);
    for(const next of neighbors){
      const there=position(next);if(blocked(here,there))continue;
      const total=travel+cost(here,there);if(total>=(dist.get(next)??Infinity))continue;
      previous.set(next,id);dist.set(next,total);push([total+length(there,to),next,total]);
    }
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
