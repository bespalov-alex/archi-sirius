import {notation} from './notation.js';
import {relationshipChoices} from './relationship-rules.js';

export function profileFor(catalog, version = catalog.defaultVersion) {
  const groups = catalog.profiles[version];
  if (!groups) throw new Error('Unknown ArchiMate version: ' + version);
  return {...catalog, version, groups, matrix:{keys:catalog.matrix.keys, rows:catalog.versionRows[version] ?? catalog.matrix.rows}};
}

export function typeFamily(profile, kind, mode) {
  return profile.groups.find(group => notation(group.key) === mode && group.types.includes(kind))?.key;
}

// Keep decisions keyed by concept so all its occurrences receive the same type.
export function migrationChoices(sheets, catalog, targetVersion) {
  const profile = profileFor(catalog,targetVersion), result = new Map();
  for (const sheet of sheets) for (const node of sheet.nodes) {
    if (notation(node.family) !== 'archimate' || result.has(node.concept ?? node.id)) continue;
    const family = kind => typeFamily(profile,kind,'archimate');
    if (family(node.kind)) continue;
    const original = node.details?.legacyKind;
    const merged = catalog.mergedTypes[node.kind];
    if (merged && family(merged) || original && family(original)) continue;
    const candidates = Object.keys(catalog.mergedTypes).filter(kind => catalog.mergedTypes[kind] === node.kind && family(kind));
    result.set(node.concept ?? node.id, {node, options:candidates.length ? candidates :
      profile.groups.filter(g=>notation(g.key)==='archimate').flatMap(g=>g.types)});
  }
  return result;
}

export function convertProfile(sheets, catalog, version, choices = new Map()) {
  const profile = profileFor(catalog,version), forward = version !== catalog.defaultVersion;
  const result = structuredClone(sheets);
  for (const sheet of result) {
    sheet.archimateVersion = version;
    const nodes = new Map(sheet.nodes.map(n=>[n.id,n]));
    for (const n of nodes.values()) {
      if (notation(n.family) !== 'archimate') continue;
      const available = kind => typeFamily(profile,kind,'archimate');
      const kind = choices.get(n.concept ?? n.id) || (!forward && available(n.details?.legacyKind) && n.details.legacyKind)
        || (available(n.kind) && n.kind) || catalog.mergedTypes[n.kind];
      const family = available(kind);
      if (!family) throw new Error('Choose a type for “' + n.name + '” (' + n.kind + ').');
      if (forward && kind !== n.kind) n.details = {...n.details, legacyKind:n.kind};
      if (!forward && n.details) delete n.details.legacyKind;
      n.kind = kind;
      n.family = family;
    }
    for (const l of sheet.links) {
      let from=nodes.get(l.source), to=nodes.get(l.target);
      const reverse = forward ? from?.kind==='Path' && catalog.pathStructure.includes(to?.kind) && l.kind==='Aggregation'
        : to?.kind==='Path' && catalog.pathStructure.includes(from?.kind) && l.kind==='Realization';
      if (reverse) {
        [l.source,l.target]=[l.target,l.source];
        [from,to]=[to,from];
        l.kind=forward?'Realization':'Aggregation';
        if(l.route){
          [l.route.source,l.route.target]=[l.route.target,l.route.source];
          l.route.points?.reverse();
        }
        if(l.details?.text?.position!=null) l.details.text.position=1-l.details.text.position;
      }
      if (!relationshipChoices(from,to,profile,sheet.nodes).some(([kind])=>kind===l.kind))
        throw new Error('“'+sheet.name+'”: '+(from?.name||l.source)+' → '+(to?.name||l.target)+' cannot use '+l.kind+' in ArchiMate '+version+'. Review this relationship before converting.');
    }
    if(sheet.details?.recentTypes) sheet.details.recentTypes=sheet.details.recentTypes.filter(t=>typeFamily(profile,t.kind,notation(t.family))===t.family);
  }
  return result;
}
