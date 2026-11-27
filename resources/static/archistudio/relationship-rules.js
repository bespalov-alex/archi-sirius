import { notation, title } from './notation.js';
import { participant } from './geometry.js';

const cross = [
  ['Trace', 'Трассирует'], ['Implements', 'Реализует'], ['Supports', 'Поддерживает'],
  ['CrossTrigger', 'Инициирует'], ['CrossNotationLink', 'Общая связь между нотациями'], ['Association', 'Ассоциация']
];
const association = ['Association', 'Ассоциация'];
const data = new Set(['DataObjectReference', 'DataStoreReference']);
const scope = new Set(['Pool', 'Lane', 'Group', 'TextAnnotation']);
const isMessageEndpoint = node => node.kind === 'Pool' || ['activity', 'event'].includes(node.family);
const archiType = kind => ['AndJunction', 'OrJunction'].includes(kind) ? 'Junction' : kind;

export function relationshipChoices(source, target, catalog) {
  if (!source?.family || !target?.family) return [association];
  const from = notation(source.family), to = notation(target.family);
  if (from !== to) return cross;
  if (from === 'sequence') return participant(source) && participant(target)
    ? catalog.sequenceLinks.map(kind => [kind, title(kind)]) : [association];
  if (from === 'bpmn') {
    const choices = [];
    if (!data.has(source.kind) && !data.has(target.kind) && !scope.has(source.kind) && !scope.has(target.kind)
        && source.kind !== 'EndEvent' && !['StartEvent', 'BoundaryEvent'].includes(target.kind)) choices.push('SequenceFlow');
    if (isMessageEndpoint(source) && isMessageEndpoint(target) && source.id !== target.id) choices.push('MessageFlow');
    if (data.has(source.kind) && target.family === 'activity' || source.family === 'activity' && data.has(target.kind)) choices.push('DataAssociation');
    return [...choices.map(kind => [kind, title(kind)]), association];
  }
  const matrix = catalog.matrix;
  const letters = matrix.rows[archiType(source.kind)]?.[archiType(target.kind)] ?? '';
  const kinds = new Set([...letters].map(letter => matrix.keys[letter]));
  kinds.add('Association');
  return catalog.archimateLinks.filter(kind => kinds.has(kind)).map(kind => [kind, title(kind)]);
}

const equivalents = {
  Composition: ['Aggregation'], Aggregation: ['Composition'],
  Assignment: ['Serving', 'Realization'], Realization: ['Assignment', 'Serving', 'Implements'],
  Serving: ['Assignment', 'Supports'], Access: ['DataAssociation'],
  Triggering: ['Flow', 'SequenceFlow', 'CrossTrigger'], Flow: ['Triggering', 'SequenceFlow', 'MessageFlow'],
  SequenceFlow: ['Flow', 'Triggering'], MessageFlow: ['Flow', 'AsynchronousMessage'], DataAssociation: ['Access'],
  SynchronousMessage: ['AsynchronousMessage', 'MessageFlow'], AsynchronousMessage: ['SynchronousMessage', 'MessageFlow'],
  Implements: ['Realization'], Supports: ['Serving'], CrossTrigger: ['Triggering', 'SequenceFlow']
};

export function compatibleType(current, choices) {
  const allowed = new Set(choices.map(([kind]) => kind));
  if (allowed.has(current)) return current;
  return (equivalents[current] ?? []).find(kind => allowed.has(kind)) ?? (allowed.has('Association') ? 'Association' : null);
}
