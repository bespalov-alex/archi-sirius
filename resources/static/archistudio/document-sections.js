// Persist these identifiers. Display names are supplied by the active locale.
export const sections = ['solutions', 'adr', 'standards'];
const legacy = new Map([['Solutions', 'solutions'], ['ADR', 'adr'], ['Standards & Guidelines', 'standards']]);
export const sectionType = value => legacy.get(value) ?? value;
