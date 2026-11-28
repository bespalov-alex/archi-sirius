export function eventSpec(kind) {
  const phase = ['IntermediateCatchEvent', 'IntermediateThrowEvent', 'BoundaryEvent', 'StartEvent', 'EndEvent']
    .find(suffix => kind.endsWith(suffix));
  if (!phase) return null;
  const prefix = kind.slice(0, -phase.length);
  return { phase, trigger: prefix.replace(/^NonInterrupting/, ''), interrupting: !prefix.startsWith('NonInterrupting'),
    doubled: phase === 'BoundaryEvent' || phase.startsWith('Intermediate'),
    throwing: phase === 'EndEvent' || phase === 'IntermediateThrowEvent' };
}

export const bpmnContainer = kind => ['Pool', 'Lane', 'BlackBoxPool'].includes(kind);

export function bpmnActivityMarker(kind) {
  if (['CollapsedSubProcess', 'CallActivity', 'SubChoreography', 'CallChoreography'].includes(kind)) return 'M2 2h12v12H2zM5 8h6m-3-3v6';
  if (kind === 'StandardLoopTask') return 'M12 10a5 5 0 1 0-3 4m3-4v4H8';
  if (kind === 'SequentialMultiInstanceTask') return 'M3 4h10M3 8h10M3 12h10';
  if (kind === 'ParallelMultiInstanceTask') return 'M4 3v10M8 3v10M12 3v10';
  if (kind === 'CompensationTask') return 'm2 8 5-4v8z m6 0 5-4v8z';
  if (kind === 'AdHocSubProcess') return 'M2 9c2-6 5 6 8 0s4-2 4-2';
  return null;
}
