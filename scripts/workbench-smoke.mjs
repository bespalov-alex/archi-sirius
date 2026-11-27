import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { arrange, depths } from '../resources/static/archistudio/diagram.js';
const [, , origin, fixture] = process.argv;

async function json(path, method = 'GET', data, expected = 200) {
    const form = data instanceof FormData;
    const response = await fetch(origin + path, {
        method,
        headers: data && !form ? { 'Content-Type': 'application/json' } : {},
        body: data && (form ? data : JSON.stringify(data))
    });
    assert.equal(response.status, expected, await response.clone().text());
    return response.json();
}

async function upload(context, format, name, bytes) {
    const form = new FormData();
    form.append('format', format);
    form.append('file', new Blob([bytes]), name);
    return json(context + '/import', 'POST', form);
}

const front = await fetch(origin + '/');
assert.match(await front.text(), /workbench\.js/);
const catalog = await json('/api/archistudio/catalog');
assert(catalog.groups.some(group => group.types.includes('BusinessFunction')));
assert(catalog.groups.some(group => group.types.includes('UserTask')));
assert(catalog.groups.some(group => group.types.includes('Lifeline')));
assert(catalog.sequenceLinks.includes('ReturnMessage'));

const project = await json('/api/graphql', 'POST', {
    query: 'mutation Test($input:CreateProjectInput!) { createProject(input:$input) { ... on CreateProjectSuccessPayload { project { currentEditingContext { id } } } } }',
    variables: { input: { id: crypto.randomUUID(), name: 'Workbench file round-trip', templateId: 'archi-sirius', libraryIds: [] } }
});
const context = '/api/archistudio/' + project.data.createProject.project.currentEditingContext.id;
const created = await json(context + '/sheets', 'POST', { name: 'New workbench sheet' });
assert(created.sheets.some(sheet => sheet.id === created.active && sheet.name === 'New workbench sheet'));

const imported = await upload(context, 'xml', 'order.xml', await readFile(fixture));
const sheet = imported.sheets.find(item => item.id === imported.active);
assert.equal(sheet.name, 'Operations');
assert.equal(sheet.nodes.length, 2);
assert.equal(sheet.links.length, 1);
assert.equal(sheet.links[0].name, '');
assert.equal(sheet.nodes[0].x, 20);

const parent = sheet.nodes[1];
const nested = {
    id: crypto.randomUUID(), name: 'Check stock', documentation: '', externalId: '',
    kind: 'BusinessFunction', family: 'business', parent: parent.id, presentation: 'symbol',
    x: parent.x + 14, y: parent.y + 30, width: 120, height: 60,
    style: { fill: '#ffaabb', ink: '#232f41', font: 'serif', size: 17, horizontal: 'left', vertical: 'bottom', bold: true }
};
sheet.nodes.push(nested);
const add = {
    id: crypto.randomUUID(), name: '', documentation: '', externalId: '', kind: 'Aggregation',
    source: parent.id, target: nested.id, nested: true, details: null,
    route: { points: [{ x: 210, y: 305 }], source: { side: 'bottom', ratio: .6 }, target: null, messageOffset: null }
};
sheet.links.push(add);
sheet.appearance.captions = false;
const route = context + '/sheets/' + encodeURIComponent(sheet.id);
const saved = await json(route, 'PUT', { revision: sheet.revision, sheet });
const persisted = saved.sheets.find(item => item.id === sheet.id);
assert.equal(persisted.nodes.find(node => node.id === nested.id).parent, parent.id);
assert.deepEqual(persisted.links.find(link => link.id === add.id), add);
assert.equal(persisted.appearance.captions, false);
assert.notEqual(persisted.revision, sheet.revision);
await json(route, 'PUT', { revision: sheet.revision, sheet }, 400);

const file = { format: 'archi-sirius', version: 1, sheets: [persisted] };
const roundtrip = await upload(context, 'model', 'roundtrip.archisirius', JSON.stringify(file));
const restored = roundtrip.sheets.find(item => item.id === roundtrip.active);
const restoredNode = restored.nodes.find(node => node.kind === 'BusinessFunction');
const restoredParent = restored.nodes.find(node => node.kind === 'BusinessProcess');
assert.notEqual(restored.id, sheet.id);
assert.notEqual(restoredNode.id, nested.id);
assert.equal(restoredNode.parent, restoredParent.id);
assert.equal(restoredNode.presentation, 'symbol');
assert.deepEqual(restoredNode.style, nested.style);
assert.equal(restored.links.find(link => link.nested).target, restoredNode.id);
assert.deepEqual(restored.links.find(link => link.nested).route, add.route);
assert.deepEqual(restored.appearance, persisted.appearance);
console.log('Verified workbench entry point, XML import, nesting, optimistic saves and portable model round-trip.');

const native = await upload(context, 'xml', 'order.archimate', await readFile(new URL('../examples/order.archimate', import.meta.url)));
const operations = native.sheets.find(item => item.id === native.active);
const functionNode = operations.nodes.find(node => node.kind === 'BusinessFunction');
const processNode = operations.nodes.find(node => node.kind === 'BusinessProcess');
assert.equal(functionNode.parent, processNode.id);
assert.equal(functionNode.x, 285);
assert.equal(functionNode.y, 88);
assert.equal(processNode.style.fill, '#ffed88');
assert.equal(operations.links[0].name, 'Performs');
assert.deepEqual(operations.links[0].route.points, [{ x: 207, y: 74.5 }]);

const view = await json(context + '/sheets', 'POST', { name: 'Interaction', model: operations.modelId });
const additional = view.sheets.find(item => item.id === view.active);
assert.equal(additional.modelId, operations.modelId);
const aliasId = crypto.randomUUID();
additional.nodes.push({ ...functionNode, id: aliasId, parent: null });
const aliasPath = context + '/sheets/' + encodeURIComponent(additional.id);
const added = await json(aliasPath, 'PUT', { revision: additional.revision, sheet: additional });
const withAlias = added.sheets.find(item => item.id === additional.id);
withAlias.nodes[0].name = 'Validate stock';
const renamed = await json(aliasPath, 'PUT', { revision: withAlias.revision, sheet: withAlias });
assert.equal(renamed.sheets.find(item => item.id === operations.id).nodes.find(node => node.id === functionNode.id).name, 'Validate stock');
console.log('Verified native Archi 5.0.0 import, editable geometry, appearance, model resources and shared concepts.');

const layerOrder = ['technology', 'application', 'business'];
for (const mode of ['layers', 'layers-compact', 'layers-aligned', 'layers-columns']) {
    const nodes = layerOrder.map((family, i) => ({ id: family, family, x: i * 45, y: i * 35,
        width: 110, height: 50, parent: null }));
    assert(arrange({ nodes, links: [], appearance: { spacing: 44 } }, new Set(), mode, layerOrder));
    const axis = mode === 'layers-columns' ? 'x' : 'y';
    assert(nodes[2][axis] < nodes[1][axis] && nodes[1][axis] < nodes[0][axis], mode);
}
const task = (id, x, y) => ({ id, x, y, width: 110, height: 50, parent: null });
const flow = { nodes: [task('end', 20, 10), task('start', 125, 70)], appearance: { spacing: 44 },
    links: [{ source: 'start', target: 'end', kind: 'SequenceFlow' }] };
assert(arrange(flow, new Set(), 'flow', []));
assert(flow.nodes[1].x < flow.nodes[0].x);
console.log('Verified four ArchiMate layouts and left-to-right process flow.');

const source = renamed.sheets.find(item => item.id === additional.id);
const archived = { ...source,
  details: { folder: ['Domain', 'Processes'] },
  folders: [{ section: 'views', path: ['Domain', 'Processes'] }],
  appearance: { ...source.appearance, routing: 'smooth' } };
const other = { ...source.nodes[0], id: crypto.randomUUID(), name: 'Document', kind: 'DataObject', family: 'application',
  concept: crypto.randomUUID(), details: { label: 'Visible\ncaption', properties: [{ key: 'team', value: 'Data' }] } };
archived.nodes.push(other);
const validEdge = { id: crypto.randomUUID(), source: source.nodes[0].id, target: other.id, kind: 'Association',
  nested: false, name: '', documentation: '', externalId: '', route: null, details: { label: 'Main\nconnection' } };
const edgeEndpoint = { ...validEdge, id: crypto.randomUUID(), source: validEdge.id, details: null };
archived.links.push(validEdge, edgeEndpoint);
const batch = await json(context + '/commit', 'POST', { active: archived.id, updates: [{ revision: archived.revision, sheet: archived }] });
const committed = batch.sheets.find(sheet => sheet.id === archived.id);
assert.equal(committed.links.find(link => link.id === edgeEndpoint.id).source, validEdge.id);
assert.equal(committed.nodes.find(node => node.id === other.id).details.label, 'Visible\ncaption');
assert.deepEqual(committed.details.folder, ['Domain', 'Processes']);
assert.equal(committed.appearance.routing, 'smooth');
committed.links.push({ ...validEdge, kind: 'SequenceFlow', id: crypto.randomUUID() });
await json(context + '/commit', 'POST', { active: committed.id, updates: [{ revision: committed.revision, sheet: committed }] }, 400);
assert.equal(depths(Array.from({ length: 130 }, (_, index) => ({ id: index.toString(), parent: index ? String(index - 1) : null }))).get('129'), 129);

const draftId = crypto.randomUUID();
const newDraft = { ...source, id: draftId, revision: '', modelId: 'draft:' + crypto.randomUUID(), modelName: 'Draft model',
    nodes: [], links: [] };
const draftResult = await json(context + '/commit', 'POST', { active: draftId, updates: [{ revision: '', sheet: newDraft }] });
const savedDraft = draftResult.sheets.find(sheet => sheet.id === draftId);
assert(savedDraft?.modelId && !savedDraft.modelId.startsWith('draft:'));
console.log('Verified atomic draft commits, folders, multiline labels, edge endpoints, relationship validation and 130 levels of nesting.');
