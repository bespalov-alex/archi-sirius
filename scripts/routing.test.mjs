import assert from 'node:assert/strict';
import test from 'node:test';
import { linkGeometry, moveRouteSegment, trackMovedRoutes } from '../resources/static/archistudio/geometry.js';
import { simplify } from '../resources/static/archistudio/routing.js';

const p = (x, y) => ({ x, y });
const source = { id: 'source', x: 576, y: 64, width: 128, height: 64 };
const target = { id: 'target', x: 32, y: 224, width: 80, height: 64 };
const waypoints = [p(640, 160), p(200, 160), p(336, 160), p(336, 256)];
const expected = [p(640, 128), p(640, 160), p(336, 160), p(336, 256), p(112, 256)];

for (const free of [false, true]) {
  test('removes the overshoot from ' + (free ? 'imported pixel coordinates' : 'a grid route after editing'), () => {
    const route = { points: waypoints, free, source: { side: 'bottom', ratio: .5, free },
      target: { side: 'right', ratio: .5, free } };
    for (const mode of ['straight', 'orthogonal', 'smart', 'smooth']) {
      const geometry = linkGeometry({ route }, source, target, mode);
      assert.deepEqual(geometry.points, expected);
      assert.deepEqual(geometry.bendHandles.map(handle => handle.index), [0, 2, 3]);
    }
    const resized = { ...target, width: 352 };
    const geometry = linkGeometry({ route }, source, resized, 'orthogonal');
    assert.deepEqual(geometry.points, [...expected.slice(0, -1), p(384, 256)]);
  });
}

test('removes repeated backtracking, including on a diagonal', () => {
  assert.deepEqual(simplify([p(0,0), p(16,0), p(16,8), p(16,0), p(16,0), p(8,0), p(8,16)]),
    [p(0,0), p(8,0), p(8,16)]);
  assert.deepEqual(simplify([p(0,0), p(30,30), p(10,10), p(10,25)], true), [p(0,0), p(10,10), p(10,25)]);
  assert.deepEqual(simplify([p(640,160), p(200,160.5), p(336,160)], true), [p(640,160), p(336,160)]);
});

test('preserves genuine corners, narrow detours and loops', () => {
  const loop = [p(8,8), p(40,8), p(40,9), p(8,9), p(8,8)];
  assert.deepEqual(simplify(loop, true), loop);
  const diagonal = [p(0,0), p(32,32), p(16,24)];
  assert.deepEqual(simplify(diagonal, true), diagonal);
});

test('drags the displayed segment from its original position, with grid or pixel precision', () => {
  const route = { points: waypoints, free:true, source:{side:'bottom', ratio:.5}, target:{side:'right', ratio:.5} };
  const geometry = linkGeometry({route}, source, target, 'orthogonal');
  const layout = {...geometry, from:source, to:target};
  for (const [pixel, x] of [[false,352], [true,349]]) {
    const moved = moveRouteSegment(layout, 2, 13, 70, pixel, route);
    const result = linkGeometry({route:moved}, source, target, 'orthogonal');
    assert.deepEqual(result.points, [expected[0], expected[1], p(x,160), p(x,256), expected[4]]);
    assert.deepEqual(geometry.points, expected);
  }
});

test('slides a whole line on both borders and retains its attachments beyond their range', () => {
  const from = { ...source, x:0 }, to = { ...source, x:320 };
  const layout = {...linkGeometry({},from,to,'smart'), from, to};
  const route = moveRouteSegment(layout, 0, 0, 16, false, null);
  assert.deepEqual(linkGeometry({route},from,to,'smart').points, [p(128,112),p(320,112)]);
  const beyond = moveRouteSegment(layout, 0, 0, 80, false, null);
  assert.deepEqual(linkGeometry({route:beyond},from,to,'smart').points,
    [p(128,96),p(136,96),p(136,176),p(312,176),p(312,96),p(320,96)]);
});

test('drags the vertical segment of a sequence self-message independently of message time', () => {
  const from = { ...source, kind:'Lifeline' }, link = {kind:'SynchronousMessage'};
  const layout = {...linkGeometry(link,from,from,'smart'), from, to:from};
  const route = moveRouteSegment(layout, 1, 16, 20, false, null);
  const moved = linkGeometry({...link,route},from,from,'smart').points;
  assert.deepEqual(moved,layout.points.map((point,index)=>index===1 || index===2 ? p(point.x+16,point.y) : point));
});

test('automatic facing ports remain aligned through moves and asymmetric resizes', () => {
  const a={id:'a',x:0,y:0,width:96,height:80};
  for(const mode of ['orthogonal','smart','smooth']){
    for(const b of [{id:'b',x:180,y:16,width:112,height:48},{id:'b',x:16,y:176,width:56,height:88}]){
      const geometry=linkGeometry({},a,b,mode);
      assert.equal(geometry.points.length,2);
      const [start,end]=geometry.points;
      assert(b.x>100?start.y===end.y:start.x===end.x);
    }
  }
  const b={...a,id:'b',x:240,y:8};
  const blocker={...a,id:'block',x:130,y:10,width:48,height:80};
  assert(linkGeometry({},a,b,'smooth',0,0,[a,b,blocker]).points.length>2);
  const route={source:{side:'right',ratio:.2,free:true},target:{side:'left',ratio:.75,free:true},points:[]};
  assert(linkGeometry({route},a,b,'orthogonal').points.length>2);
});

test('dragging one component slides a pinned straight realization along the wider service',()=>{
  for(const reversed of [false,true]){
    const component={id:'component',kind:'ApplicationComponent',x:96,y:192,width:160,height:80};
    const service={id:'service',kind:'BusinessService',x:32,y:32,width:512,height:80};
    const [from,to]=reversed?[service,component]:[component,service];
    const anchors=[{side:'top',ratio:.25},{side:'bottom',ratio:(136-32)/512}];
    const route={points:[],source:anchors[reversed?1:0],target:anchors[reversed?0:1]};
    const link={id:'r',kind:'Realization',source:from.id,target:to.id,route};
    const geometry=()=>linkGeometry(link,from,to,'smooth');
    const before=geometry().points;
    assert.equal(before.length,2);
    const update=trackMovedRoutes({links:[link]},new Map([['r',{...geometry(),from,to}]]),new Set([component.id]));
    component.x+=40;update();
    assert.deepEqual(geometry().points,before.map(pt=>({...pt,x:pt.x+40})));
    component.x-=40;update();
    assert.equal(link.route,route);
  }
});

test('obsolete bends reset on a single-end move and translate on a group move',()=>{
  const a={id:'a',x:48,y:160,width:80,height:64},b={id:'b',x:0,y:0,width:480,height:80};
  const initial={source:{side:'right',ratio:.5},target:{side:'bottom',ratio:.5},points:[p(240,192)]};
  const link={id:'link',source:a.id,target:b.id,route:initial};
  const layout={...linkGeometry(link,a,b,'smooth'),from:a,to:b};
  const update=trackMovedRoutes({links:[link]},new Map([['link',layout]]),new Set(['a','b']));
  a.x+=24;update();
  assert.equal(link.route,null);
  assert.deepEqual(linkGeometry(link,a,b,'smooth').points,[p(112,160),p(112,80)]);
  b.x+=24;update();
  assert.deepEqual(link.route.points,[p(264,192)]);
  a.x-=24;b.x-=24;update();
  assert.equal(link.route,initial);
});
