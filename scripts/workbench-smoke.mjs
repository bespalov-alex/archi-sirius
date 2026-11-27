import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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
    x: parent.x + 14, y: parent.y + 30, width: 120, height: 60
};
sheet.nodes.push(nested);
const add = {
    id: crypto.randomUUID(), name: '', documentation: '', externalId: '', kind: 'Aggregation',
    source: parent.id, target: nested.id, nested: true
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
assert.equal(restored.links.find(link => link.nested).target, restoredNode.id);
assert.deepEqual(restored.appearance, persisted.appearance);
console.log('Verified workbench entry point, XML import, nesting, optimistic saves and portable model round-trip.');
