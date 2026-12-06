import {displayLabel} from './i18n.js';
import {isAnnotation} from './model-operations.js';
import { notation, title } from './notation.js';
import { participant } from './geometry.js';

const cross = [
  ['Trace', 'Traces'], ['Implements', 'Implements'], ['Supports', 'Supports'],
  ['CrossTrigger', 'Triggers'], ['CrossNotationLink', 'Cross-notation link'], ['Association', 'Association']
];
const association = () => ['Association', title('Association')];
const data = new Set(['DataObjectReference', 'CollectionDataObject', 'DataStoreReference', 'DataInput', 'DataOutput']);
const scope = new Set(['Pool', 'BlackBoxPool', 'Lane', 'Group', 'TextAnnotation', 'Message', 'Conversation', 'SubConversation', 'CallConversation']);
const poolKind = kind => kind === 'Pool' || kind === 'BlackBoxPool';
const isMessageEndpoint = node => poolKind(node.kind) || ['activity', 'event'].includes(node.family);
const archiType = kind => ['AndJunction', 'OrJunction'].includes(kind) ? 'Junction' : kind;

// The dialog keeps the notation's vocabulary visible while endpoint rules control availability.
export function relationshipVocabulary(source,target,catalog){
  const from=source?.family?notation(source.family):null,to=target?.family?notation(target.family):null;
  const mode=from??to;
  if(from==='erd'&&to==='erd')return ['EntityRelationship','Association'].map(k=>[k,title(k)]);
  const kinds=mode==='bpmn'?catalog.bpmnLinks:mode==='sequence'?catalog.sequenceLinks:catalog.archimateLinks;
  const mixed=from && to && from!==to;
  const labels=new Map((mixed?catalog.archimateLinks:kinds).map(k=>[k,title(k)]));
  if(mixed)for(const [k,label] of cross)labels.set(k,displayLabel(label));
  labels.set('Association',title('Association'));
  return [...labels];
}

export function relationshipChoices(source, target, catalog, nodes = []) {
  if (isAnnotation(source)||isAnnotation(target)||!source?.family || !target?.family) return [association()];
  const from = notation(source.family), to = notation(target.family);
  if (['free','erd','markdown'].includes(from) || to==='free' || from!==to) return relationshipVocabulary(source,target,catalog);
  if (from === 'sequence') return participant(source) && participant(target)
    ? catalog.sequenceLinks.map(kind => [kind, title(kind)]) : [association()];
  if (from === 'bpmn') {
    const choices = [];
    const byId = new Map(nodes.map(node => [node.id, node]));
    const pool = item => {
      for (let current = item; current; current = byId.get(current.parent)) if (poolKind(current.kind)) return current.id;
      return null;
    };
    const a = source.kind, b = target.kind;
    const sourcePool = pool(source), targetPool = pool(target);
    const samePool = sourcePool && sourcePool === targetPool;
    if (!data.has(a) && !data.has(b) && !scope.has(a) && !scope.has(b)
        && !a.endsWith('EndEvent') && !b.endsWith('StartEvent') && !b.endsWith('BoundaryEvent')
        && (!sourcePool || !targetPool || samePool)) {
      choices.push('SequenceFlow');
      if (source.family === 'activity' || ['ExclusiveGateway', 'InclusiveGateway', 'ComplexGateway'].includes(a)) {
        choices.push('ConditionalSequenceFlow', 'DefaultSequenceFlow');
      }
    }
    if (isMessageEndpoint(source) && isMessageEndpoint(target) && source.id !== target.id && !samePool
        && !a.endsWith('StartEvent') && !b.endsWith('EndEvent')) choices.push('MessageFlow');
    if (data.has(a) && target.family === 'activity' || source.family === 'activity' && data.has(b)) choices.push('DataAssociation');
    if (a.endsWith('Conversation') && poolKind(b) || b.endsWith('Conversation') && poolKind(a)) choices.push('ConversationLink');
    return [...choices.map(kind => [kind, title(kind)]), association()];
  }
  const matrix = catalog.matrix;
  const letters = matrix.rows[archiType(source.kind)]?.[archiType(target.kind)] ?? '';
  // The table distinguishes direct authoring from an explicitly modeled summary.
  const classified = new Map([...letters].map(code => [
    matrix.keys[code.toLowerCase()], code === code.toLowerCase() ? 'derived' : 'direct'
  ]));
  return catalog.archimateLinks.filter(kind => classified.has(kind)).map(kind => [kind, title(kind), classified.get(kind)]);
}

const equivalents = {
  Composition: ['Aggregation'], Aggregation: ['Composition'],
  Assignment: ['Serving', 'Realization'], Realization: ['Assignment', 'Serving', 'Implements'],
  Serving: ['Assignment', 'Supports'], Access: ['DataAssociation'],
  Triggering: ['Flow', 'SequenceFlow', 'CrossTrigger'], Flow: ['Triggering', 'SequenceFlow', 'MessageFlow'],
  SequenceFlow: ['Flow', 'Triggering'], ConditionalSequenceFlow: ['SequenceFlow'], DefaultSequenceFlow: ['SequenceFlow'], MessageFlow: ['Flow', 'AsynchronousMessage'], DataAssociation: ['Access'],
  SynchronousMessage: ['AsynchronousMessage', 'MessageFlow'], AsynchronousMessage: ['SynchronousMessage', 'MessageFlow'],
  Implements: ['Realization'], Supports: ['Serving'], CrossTrigger: ['Triggering', 'SequenceFlow']
};

export function compatibleType(current, choices) {
  const allowed = new Set(choices.map(([kind]) => kind));
  if (allowed.has(current)) return current;
  const direct = new Set(choices.filter(([, , mode]) => mode !== 'derived').map(([kind]) => kind));
  return (equivalents[current] ?? []).find(kind => direct.has(kind)) ?? (allowed.has('Association') ? 'Association' : null);
}
