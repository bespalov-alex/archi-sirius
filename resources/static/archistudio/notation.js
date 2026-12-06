import {t} from './i18n.js';
import { eventSpec } from './bpmn.js';

import { svg } from './svg.js';
import { drawFreeShape } from './free-shapes.js';
export { svg, SVG } from './svg.js';

const colors = {
  strategy: ['#f8d78a', '#996913'],
  business: ['#ffeb72', '#9b7416'],
  application: ['#a9def4', '#286c9b'],
  technology: ['#bce89e', '#3b7632'],
  motivation: ['#ded0fb', '#714cab'],
  migration: ['#f8c5c8', '#a24f62'],
  other: ['#dae5ef', '#617a92'],
  activity: ['#85c8ff', '#2359a8'],
  event: ['#82dec4', '#14765f'],
  gateway: ['#ffce69', '#975711'],
  participant: ['#c0a7fa', '#6344a1'],
  sequence: ['#cbdcff', '#405d9d'], free: ['#edf2fb', '#5c6f8d']
};
const labels = {
  markdown:'Markdown',common: 'Common', annotation:'Diagram annotations', strategy: 'Strategy', business: 'Business', application: 'Application', technology: 'Technology and physical',
  motivation: 'Motivation', migration: 'Implementation and migration', other: 'Other elements',
  activity: 'Activities', event: 'Events', gateway: 'Gateways', participant: 'Participants and data', sequence: 'Participants and fragments', free: 'Free shapes'
};
export const title = value => {
  if (!value) return '';
  const key='kind.'+value, label=t(key);
  return label===key ? String(value).replace(/([a-z0-9])([A-Z])/g,'$1 $2') : label;
};
export const isBpmn = family => ['activity', 'event', 'gateway', 'participant'].includes(family);
export const notation = family => family === 'annotation' ? 'free' : ['sequence', 'free','erd','markdown'].includes(family) ? family : isBpmn(family) ? 'bpmn' : 'archimate';
export const familyLabel = family => labels[family] ?? family;
export const tone = (family, kind) => (kind==='Note'||kind==='VisualGroup')?['#ffffff','#000000']:['Pool','BlackBoxPool','Lane','Grouping'].includes(kind) ? ['#ffffff','#657588'] : colors[family] ?? colors.other;

const paths = {
  actor: 'M12 8v6m-5-4h10m-5 4-4 6m4-6 4 6M15 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  role: 'M9 5a7 7 0 0 0 0 14m6-14a7 7 0 0 1 0 14M9 5h6m-6 14h6',
  component: 'M7 3h13v18H7v-4m0-3v-4m0-3V3M4 7h6v3H4zm0 7h6v3H4z',
  process: 'M2 12h19m-7-6 7 6-7 6',
  function: 'm3 16 9-8 9 8M6 20l6-5 6 5',
  interface: 'M2 12h8m11 0a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0Z',
  service: 'M3 12a5 5 0 0 1 5-5h8a5 5 0 0 1 0 10H8a5 5 0 0 1-5-5Z',
  event: 'M4 5h12l4 7-4 7H4V5Z',
  collaboration: 'M15 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm6 0a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z',
  object: 'M3 5h18v14H3zm0 4h18',
  document: 'M6 3h8l4 4v14H6zm8 0v5h4M9 12h6m-6 4h6',
  box: 'm4 8 8-5 8 5v9l-8 4-8-4Zm0 0 8 4 8-4m-8 4v9',
  monitor: 'M3 4h18v13H3zm9 13v4m-5 0h10',
  software: 'M3 4h18v16H3zm0 4h18m-14 4 2 2-2 2m5 0h5',
  network: 'M3 5h6v5H3zm12 0h6v5h-6zm-6 10h6v5H9zm-3-5v2h12v-2m-6 2v3',
  location: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  goal: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-5 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  driver: 'm13 2-8 12h6l-1 8 9-12h-6z',
  assessment: 'M4 19h16M7 16v-4m5 4V8m5 8V4',
  requirement: 'M4 4h16v16H4zm4 8 3 3 5-6',
  constraint: 'M5 10h14v11H5zm3 0V6a4 4 0 0 1 8 0v4',
  meaning: 'M4 4h16v13h-7l-5 4v-4H4zm4 5h8m-8 4h6',
  value: 'm12 3 8 6-8 12L4 9Zm-8 6h16',
  work: 'M3 7h18v13H3zm5 0V4h8v3m-13 5h18',
  plateau: 'M3 19h18M3 15h4l3-7h9l2 7',
  gap: 'M3 6h6v12H3zm12 0h6v12h-6zm-6 6h6',
  grouping: 'M3 4h8l2 3h8v13H3z',
  facility: 'M4 20V8l8-5 8 5v12zm5 0v-7h6v7',
  equipment: 'M12 4v3m0 10v3M4 12h3m10 0h3m-14-6 2 2m8 8 2 2m0-12-2 2m-8 8-2 2m11-6a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  pool: 'M3 4h18v16H3zm5 0v16m0-8h13',
  data: 'M5 7v11c0 4 14 4 14 0V7M19 7c0 4-14 4-14 0s14-4 14 0Zm-14 5c0 4 14 4 14 0',
  envelope: 'M3 6h18v12H3zm0 0 9 7 9-7',
  hand: 'M8 21v-5l-4-4 2-2 4 2V4h2v7-5h2v5-4h2v4-2h2v8l-3 4z',
  task: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  hexagon: 'm7 4 10 0 5 8-5 8H7l-5-8z'
};
const kinds = {
  BusinessActor: 'actor', Stakeholder: 'actor', BusinessRole: 'role', ApplicationComponent: 'component',
  Resource: 'object', Capability: 'hexagon', ValueStream: 'process', CourseOfAction: 'process',
  BusinessObject: 'object', DataObject: 'object', Contract: 'document', Representation: 'document',
  Product: 'box', Node: 'box', Device: 'monitor', SystemSoftware: 'software', Path: 'network',
  CommunicationNetwork: 'network', DistributionNetwork: 'network', Artifact: 'document', Equipment: 'equipment',
  Facility: 'facility', Material: 'box', Driver: 'driver', Assessment: 'assessment', Goal: 'goal', Outcome: 'goal',
  Principle: 'document', Requirement: 'requirement', Constraint: 'constraint', Meaning: 'meaning', Value: 'value',
  WorkPackage: 'work', Deliverable: 'document', Plateau: 'plateau', Gap: 'gap', Grouping: 'grouping',
  Group: 'grouping', Location: 'location', Pool: 'pool', Lane: 'pool', DataStoreReference: 'data',
  DataObjectReference: 'document', TextAnnotation: 'meaning', SubProcess: 'process', CallActivity: 'process',
  UserTask: 'actor', ServiceTask: 'equipment', ScriptTask: 'document', BusinessRuleTask: 'requirement',
  SendTask: 'envelope', ReceiveTask: 'envelope', Message: 'envelope', ManualTask: 'hand', SequenceActor: 'actor', Lifeline: 'object',
  Activation: 'component', InteractionFrame: 'grouping', SequenceNote: 'document', BlackBoxPool: 'pool', CollectionDataObject: 'object'
};

export function imagePlaceholder() {
  return svg('svg', { viewBox:'0 0 24 24', 'aria-hidden':'true' },
    svg('path', { d:paths.monitor, fill:'none', stroke:'#192d48', 'stroke-width':1.55, 'stroke-linejoin':'round' }));
}

// A stable family symbol also identifies the section when search hides its first item.
const groupSymbols = {
  common:'Collaboration', strategy:'Capability', business:'BusinessActor', application:'ApplicationComponent',
  technology:'Node', motivation:'Goal', migration:'WorkPackage', other:'Location',
  activity:'Task', event:'StartEvent', gateway:'ExclusiveGateway', participant:'Pool', annotation:'Note'
};
const groupPaths = {
  sequence:'M2 3h7v4H2zm13 0h7v4h-7zM5.5 8v2m0 3v2m0 3v2m13-12v2m0 3v2m0 3v2M6 12h11l-3-3m3 3-3 3',
  free:'M2 13h8v8H2zM6 10l5-8 5 8zM21 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0z'
};
export function paletteGroupGlyph(family,phase){
  const kind=phase??groupSymbols[family];
  const icon=groupPaths[family] ? svg('svg',{viewBox:'0 0 24 24','aria-hidden':'true'},
    svg('path',{d:groupPaths[family],fill:'none',stroke:'#192d48','stroke-width':1.6,'stroke-linejoin':'round'})) : glyph(kind??'Grouping',family);
  const [fill,border]=tone(family,family==='annotation'?kind:phase);
  icon.classList.add('palette-group-icon');
  icon.style.setProperty('--item-fill',fill);
  icon.style.setProperty('--item-border',border);
  return icon;
}

export function glyph(kind, family) {
  const element = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  const drawing = svg('g', { fill: 'none', stroke: '#192d48', 'stroke-width': 1.55, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  element.append(drawing);
  const path = data => drawing.append(svg('path', { d: data }));
  if(family==='erd'){path('M2 3h20v18H2zM2 9h20M8 9v12M2 15h20');return element}
  if(family==='markdown'){path('M3 3h13l5 5v13H3zM16 3v5h5M6 17v-6l3 4 3-4v6m4-6v6m-2-2 2 2 2-2');return element}
  const circle = (radius, fill = 'none', width = 1.55) =>
    drawing.append(svg('circle', { cx: 12, cy: 12, r: radius, fill, 'stroke-width': width }));
  if(family==='sequence' && kind.startsWith('Sequence') && kind!=='SequenceActor'){
    const shape={SequenceQueue:'M7 5h10c7 0 7 14 0 14H7C0 19 0 5 7 5zM7 5c6 0 6 14 0 14',SequenceCollections:'M2 7V2h15v3M5 10V5h15v3M8 8h14v13H8z',SequenceBoundary:'M3 5v14m0-7h4m14 0a7 7 0 1 1-14 0a7 7 0 1 1 14 0',SequenceControl:'M20 12a7.5 7.5 0 1 1-7-7m-2 0 4-3m-4 3 4 3',SequenceEntity:'M19 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M3 20h18',SequenceDatabase:'M3 6c0-5 18-5 18 0s-18 5-18 0v12c0 5 18 5 18 0V6',SequenceRounded:'M6 5h12q4 0 4 4v6q0 4-4 4H6q-4 0-4-4V9q0-4 4-4Z',SequenceIcon:'M3 4h18v13H3zM8 21h8m-4-4v4',SequenceGate:'M18 12a6 6 0 1 1-12 0a6 6 0 1 1 12 0',SequenceReference:'M2 4h20v16H2zM2 10h8l3-3V4',SequenceBranch:'M2 9h4m3 0h4m3 0h6M3 14h7',SequenceDivider:'M2 8h20M2 16h20M6 6v12m12-12v12',SequenceLifetime:'M5 5l14 14M19 5 5 19',SequenceGroup:'M2 4h20v16H2zM4 8h16',SequenceBox:'M3 6h18v12H3z',SequenceNote:'M3 4h13l5 5v11H3zM16 4v5h5'}[kind];
    if(shape){path(shape);return element}
  }
  if (notation(family) === 'free') {
    if (kind === 'Text') {
      path('M5 7V5h14v2m-7-2v14m-3 0h6');
    } else {
      const outline = drawFreeShape({kind, x:2, y:5, width:20, height:14}, {});
      if (kind === 'GroupFrame') outline.setAttribute('stroke-dasharray','3 2');
      drawing.append(outline);
      if (kind === 'Note') path('M6 10h12M6 14h8');
      if (kind === 'ImageShape') {
        drawing.append(svg('path', { d:paths.monitor, transform:'translate(9 6) scale(.5)', 'stroke-width':2 }));
      }
    }
  } else if (family === 'event') {
    const spec = eventSpec(kind);
    const end = spec?.phase === 'EndEvent';
    circle(end ? 10.3 : 10.9, 'none', end ? 2.8 : 1.2);
    if (spec?.doubled) circle(8.8, 'none', 1.12);
    if (spec?.interrupting === false) {
      for (const ring of drawing.children) ring.setAttribute('stroke-dasharray', '2.5 1.9');
    }
    const marks = {
      Message: 'M6 8h12v8H6zm0 0 6 5 6-5',
      Timer: 'M16.8 12a4.8 4.8 0 1 1-9.6 0 4.8 4.8 0 0 1 9.6 0ZM12 9v3l2 1',
      Conditional: 'M8 6h8v12H8zm2 3h4m-4 3h4m-4 3h4',
      Signal: 'm12 7 5 10H7Z',
      Error: 'm13 6-6 7h5l-1 5 6-7h-5z',
      Escalation: 'm6 17 6-10 6 10-6-4z',
      Compensation: 'm11 8-5 4 5 4zm6 0-5 4 5 4z',
      Cancel: 'm7 8 1-1 4 4 4-4 1 1-4 4 4 4-1 1-4-4-4 4-1-1 4-4z',
      Link: 'M6 10h7V7l5 5-5 5v-3H6z',
      Multiple: 'm12 6 5 4-2 6H9l-2-6z',
      ParallelMultiple: 'M11 6h2v5h5v2h-5v5h-2v-5H6v-2h5z'
    };
    if (spec?.trigger === 'Terminate') circle(5, '#192d48', 1);
    else if (marks[spec?.trigger]) {
      const ink = spec.throwing && !['Timer', 'Conditional'].includes(spec.trigger) ? '#192d48' : 'none';
      drawing.append(svg('path', { d: marks[spec.trigger], fill: ink, 'stroke-width': 1.35 }));
      if (ink !== 'none' && spec.trigger === 'Message') drawing.append(svg('path', { d: 'm6 8 6 5 6-5', stroke: '#fff', 'stroke-width': 1 }));
    }
  } else if (kind.endsWith('Junction')) {
    circle(9, kind === 'AndJunction' ? '#192d48' : 'none');
  } else if (family === 'gateway') {
    path('m12 2 10 10-10 10L2 12z');
    if (kind === 'InclusiveGateway' || kind.endsWith('EventBasedGateway')) circle(4);
    if (kind === 'EventBasedGateway') circle(6);
    if (kind === 'ParallelGateway' || kind === 'ComplexGateway') path('M7 12h10m-5-5v10');
    if (kind === 'ExclusiveGateway' || kind === 'ComplexGateway') path('m9 9 6 6m0-6-6 6');
    if (kind.endsWith('EventBasedGateway')) {
      if (kind.startsWith('Parallel')) path('M9 12h6m-3-3v6');
      else path('m12 9 3 2-1 3h-4l-1-3z');
    }
  } else {
    const suffix = Object.keys(paths).find(key => kind.toLowerCase().endsWith(key));
    path(paths[kinds[kind] ?? suffix ?? (family === 'activity' ? 'task' : 'object')]);
  }
  return element;
}
