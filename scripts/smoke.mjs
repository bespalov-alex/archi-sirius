import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const [, , origin, fixture] = process.argv;
const id = () => crypto.randomUUID();

async function graphql(query, variables = {}, upload) {
    let response;
    if (upload) {
        const body = new FormData();
        body.append('operations', JSON.stringify({ query, variables }));
        body.append('map', '{"0":"variables.file"}');
        body.append('0', new Blob([await readFile(upload)], { type: 'application/xml' }), 'order.xml');
        response = await fetch(origin + '/api/graphql/upload', { method: 'POST', body });
    } else {
        response = await fetch(origin + '/api/graphql', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, variables })
        });
    }
    assert(response.ok, await response.clone().text());
    const result = await response.json();
    assert(!result.errors?.length, JSON.stringify(result.errors));
    return result.data;
}

function snapshot(query, input, field) {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket(origin.replace(/^http/, 'ws') + '/subscriptions', 'graphql-ws');
        const timer = setTimeout(() => done(reject, new Error('Timed out reading ' + field)), 15000);
        function done(callback, result) {
            clearTimeout(timer);
            socket.close();
            callback(result);
        }
        socket.onopen = () => socket.send(JSON.stringify({ type: 'connection_init' }));
        socket.onerror = () => done(reject, new Error('WebSocket error reading ' + field));
        socket.onmessage = ({ data }) => {
            const message = JSON.parse(data);
            if (message.type === 'connection_ack') {
                socket.send(JSON.stringify({ id: '1', type: 'start', payload: { query, variables: { input } } }));
            }
            if (message.type === 'data') {
                const payload = message.payload.data?.[field];
                if (!payload || payload.__typename === 'ErrorPayload') done(reject, new Error(JSON.stringify(message.payload)));
                else done(resolve, payload);
            }
            if (message.type === 'error' || message.type === 'complete') {
                done(reject, new Error(field + ': ' + JSON.stringify(message)));
            }
        };
    });
}

const { createProject } = await graphql(`
    mutation NewProject($input: CreateProjectInput!) {
        createProject(input: $input) {
            __typename
            ... on CreateProjectSuccessPayload { project { currentEditingContext { id } } }
            ... on ErrorPayload { messages { body } }
        }
    }`, { input: { id: id(), name: 'CI exchange smoke '+id(), templateId: 'archi-sirius', libraryIds: [] } });
assert.equal(createProject.__typename, 'CreateProjectSuccessPayload', JSON.stringify(createProject));
const editingContextId = createProject.project.currentEditingContext.id;

const { uploadDocument } = await graphql(`
    mutation Import($input: UploadDocumentInput!) {
        uploadDocument(input: $input) {
            __typename
            ... on UploadDocumentSuccessPayload { report }
            ... on ErrorPayload { messages { body } }
        }
    }`, { input: { id: id(), editingContextId, file: null, readOnly: false } }, fixture);
assert.equal(uploadDocument.__typename, 'UploadDocumentSuccessPayload', JSON.stringify(uploadDocument));
assert.match(uploadDocument.report, /Imported 3 elements, 2 relationships and 1 views/);

const explorerQuery = `
    subscription Explorer($input: ExplorerEventInput!) {
        explorerEvent(input: $input) {
            __typename
            ... on TreeRefreshedEventPayload {
                tree { children { ...Item children { ...Item } } }
            }
            ... on ErrorPayload { messages { body } }
        }
    }
    fragment Item on TreeItem { id label { styledStringFragments { text } } }
`;
const explorer = expanded => snapshot(explorerQuery, {
    id: id(), editingContextId,
    representationId: 'explorer://?treeDescriptionId=explorer_tree_description&expandedIds=['
        + expanded.map(encodeURIComponent).join(',') + ']&activeFilterIds=[]'
}, 'explorerEvent');
const label = item => item.label.styledStringFragments.map(part => part.text).join('');
const documents = (await explorer([])).tree.children;
const imported = documents.find(item => label(item).includes('Order fulfilment'));
assert(imported, JSON.stringify(documents));
const expanded = (await explorer([imported.id])).tree.children.find(item => item.id === imported.id);
const importedSheet = expanded.children.find(item => label(item) === 'Operations');
assert(importedSheet, JSON.stringify(expanded));

const { viewer } = await graphql(`
    query Description($context: ID!, $sheet: ID!) {
        viewer { editingContext(editingContextId: $context) {
            representationDescriptions(objectId: $sheet) { edges { node { id label } } }
        } }
    }`, { context: editingContextId, sheet: importedSheet.id });
const description = viewer.editingContext.representationDescriptions.edges
    .map(edge => edge.node).find(item => item.label === 'ArchiMate + BPMN');
assert(description, JSON.stringify(viewer));
// Persisted Sirius representations refer to this stable View description ID.
assert.match(description.id, /sourceElementId=73213e37-4081-3c73-b1fa-353a156c4ff8$/);

const { createRepresentation } = await graphql(`
    mutation Diagram($input: CreateRepresentationInput!) {
        createRepresentation(input: $input) {
            __typename
            ... on CreateRepresentationSuccessPayload { representation { id } }
            ... on ErrorPayload { messages { body } }
        }
    }`, { input: { id: id(), editingContextId, objectId: importedSheet.id,
        representationDescriptionId: description.id, representationName: 'Combined diagram' } });
assert.equal(createRepresentation.__typename, 'CreateRepresentationSuccessPayload', JSON.stringify(createRepresentation));
const diagramId = createRepresentation.representation.id;
const diagramSnapshot = () => snapshot(`
    subscription Diagram($input: DiagramEventInput!) {
        diagramEvent(input: $input) {
            __typename
            ... on DiagramRefreshedEventPayload { diagram { nodes { id targetObjectLabel } edges { id } } }
            ... on ErrorPayload { messages { body } }
        }
    }`, { id: id(), editingContextId, diagramId }, 'diagramEvent');
const { diagram } = await diagramSnapshot();
assert.equal(diagram.nodes.length, 2);
assert.equal(diagram.edges.length, 1);
console.log('Verified project template, XML import and native diagram rendering.');

const paletteQuery = `
    query Palette($context: ID!, $diagram: ID!) {
        viewer { editingContext(editingContextId: $context) {
            representation(representationId: $diagram) { description {
                ... on DiagramDescription {
                    palette(diagramElementIds: [$diagram]) {
                        paletteEntries { ... on ToolSection { label tools { id label } } }
                    }
                }
            } }
        } }
    }`;
const palette = (await graphql(paletteQuery, { context: editingContextId, diagram: diagramId }))
    .viewer.editingContext.representation.description.palette;
const taskTool = palette.paletteEntries.find(entry => entry.label === 'BPMN · Activities')
    ?.tools.find(tool => tool.label === 'User Task');
assert(taskTool, JSON.stringify(palette));
const { invokeSingleClickOnDiagramElementTool: addTask } = await graphql(`
    mutation AddTask($input: InvokeSingleClickOnDiagramElementToolInput!) {
        invokeSingleClickOnDiagramElementTool(input: $input) {
            __typename
            ... on ErrorPayload { messages { body } }
        }
    }`, { input: { id: id(), editingContextId, representationId: diagramId,
        diagramElementIds: [diagramId], toolId: taskTool.id,
        startingPositionX: 420, startingPositionY: 150, variables: [] } });
assert.equal(addTask.__typename, 'InvokeSingleClickOnDiagramElementToolSuccessPayload', JSON.stringify(addTask));

const mixed = (await diagramSnapshot()).diagram;
assert.equal(mixed.nodes.length, 3, JSON.stringify(mixed.nodes));
const task = mixed.nodes.find(node => node.targetObjectLabel === 'New User Task');
assert(task, JSON.stringify(mixed.nodes));
const archi = mixed.nodes.find(node => node.targetObjectLabel === 'Prepare order');
assert(archi, JSON.stringify(mixed.nodes));
const connectorQuery = `
    query Connector($context: ID!, $diagram: ID!, $source: ID!, $target: ID!) {
        viewer { editingContext(editingContextId: $context) {
            representation(representationId: $diagram) { description {
                ... on DiagramDescription {
                    connectorPalette(sourceDiagramElementId: $source, targetDiagramElementId: $target) {
                        ... on Tool { id label }
                        ... on Palette {
                            paletteEntries {
                                __typename
                                ... on Tool { id label }
                                ... on ToolSection { tools { id label } }
                            }
                        }
                    }
                }
            } }
        } }
    }`;
const connector = (await graphql(connectorQuery, {
    context: editingContextId, diagram: diagramId, source: archi.id, target: task.id
})).viewer.editingContext.representation.description.connectorPalette;
const connectorTool = connector.id ? connector : connector.paletteEntries
    .flatMap(entry => entry.tools ?? [entry]).find(tool => tool.label === 'Cross Notation Link');
assert(connectorTool, JSON.stringify(connector));
const { invokeSingleClickOnTwoDiagramElementsTool: connect } = await graphql(`
    mutation Connect($input: InvokeSingleClickOnTwoDiagramElementsToolInput!) {
        invokeSingleClickOnTwoDiagramElementsTool(input: $input) {
            __typename
            ... on ErrorPayload { messages { body } }
        }
    }`, { input: { id: id(), editingContextId, representationId: diagramId, toolId: connectorTool.id,
        diagramSourceElementId: archi.id, diagramTargetElementId: task.id,
        sourcePositionX: 240, sourcePositionY: 150, targetPositionX: 420, targetPositionY: 150, variables: [] } });
assert.equal(connect.__typename, 'InvokeSingleClickOnTwoDiagramElementsToolSuccessPayload', JSON.stringify(connect));
assert.equal((await diagramSnapshot()).diagram.edges.length, 2);
console.log('Verified adding a BPMN activity and connecting it to an ArchiMate element.');
