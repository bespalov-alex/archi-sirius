import {readDirectory} from '../resources/static/archistudio/project-directory.js';
import {packModels} from '../resources/static/archistudio/model-archive.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
import { mergeConcepts } from '../resources/static/archistudio/merge.js';
import { archimateXML, drawioXML } from '../resources/static/archistudio/interchange.js';
import { profileFor } from '../resources/static/archistudio/model-profiles.js';
import { relationshipChoices } from '../resources/static/archistudio/relationship-rules.js';
import { gridPorts, gridStep, linkGeometry, nearestSide, sidePoint } from '../resources/static/archistudio/geometry.js';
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
    variables: { input: { id: crypto.randomUUID(), name: 'Workbench file round-trip '+crypto.randomUUID(), templateId: 'archi-sirius', libraryIds: [] } }
});
const context = '/api/archistudio/' + project.data.createProject.project.currentEditingContext.id;
const space = await json(context + '/sheets', 'POST', {name:'New workbench space'});
assert.equal(space.active,null);
const inventory=space.sheets.find(s=>s.modelName==='New workbench space');
assert.equal(inventory.externalId,'archi-sirius:inventory');
const created = await json(context + '/sheets', 'POST', {model:inventory.modelId,name:'New workbench canvas'});
assert.equal(created.sheets.find(s=>s.id===created.active).name,'New workbench canvas');
assert.equal(created.sheets.find(s=>s.id===created.active).appearance.routing,'smooth');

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
    route: { points: [{ x: 210, y: 305 }], source: { side: 'bottom', ratio: .6, free: false }, target: null, messageOffset: null, free: false }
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

const file = { format:'archi-sirius-model',version:1,models:packModels([persisted]) };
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

// The direction and profile govern direct authoring. Imported and explicitly
// modeled summaries can also be saved, but absent entries must be rejected.
for (const version of ['3.2', '4']) {
    const profile = profileFor(catalog, version);
    const component = {kind:'ApplicationComponent', family:'application'};
    const data = {kind:'DataObject', family:'application'};
    const modes = (from,to) => new Map(relationshipChoices(from,to,profile).map(([kind,,mode])=>[kind,mode]));
    assert.equal(modes(component,component).get('Triggering'), 'derived');
    assert.equal(modes(component,component).get('Composition'), 'direct');
    assert.equal(modes(component,component).get('Realization'), version === '4' ? undefined : 'direct');
    assert.equal(modes(component,data).get('Assignment'), version === '4' ? 'direct' : undefined);
    assert.equal(modes(data,component).has('Assignment'), false);
    const first = {...other, ...component, id:crypto.randomUUID(), concept:crypto.randomUUID()};
    const second = {...first, id:crypto.randomUUID(), concept:crypto.randomUUID()};
    const link = {...validEdge, id:crypto.randomUUID(), source:first.id, target:second.id, kind:'Triggering'};
    const sheet = {...newDraft, id:crypto.randomUUID(), modelId:'draft:'+crypto.randomUUID(), archimateVersion:version,
        nodes:[first,second], links:[link]};
    const commit = (view,status=200) => json(context+'/commit','POST',{active:view.id,updates:[{revision:view.revision,sheet:view}]},status);
    const result = await commit(sheet);
    const stored = result.sheets.find(s=>s.id===sheet.id);
    assert.equal(stored.links[0].kind,'Triggering');
    await commit({...stored,links:[{...stored.links[0],kind:'Access'}]},400);
}
const eventTypes = catalog.groups.find(group => group.key === 'event').types;
for (const event of ['StartEvent', 'MessageStartEvent', 'ErrorStartEvent', 'NonInterruptingTimerStartEvent',
    'LinkIntermediateCatchEvent', 'EscalationIntermediateThrowEvent', 'ErrorBoundaryEvent',
    'NonInterruptingTimerBoundaryEvent', 'EndEvent', 'ErrorEndEvent', 'CancelEndEvent', 'TerminateEndEvent']) {
    assert(eventTypes.includes(event), event);
}

const sourceBox = { id: 'source', x: 24, y: 48, width: 128, height: 64 };
const targetBox = { id: 'target', x: 288, y: 136, width: 128, height: 64 };
const obstacle = { id: 'obstacle', x: 198, y: 44, width: 66, height: 132 };
assert.equal(gridPorts(sourceBox, 'top').length, 17);
assert.equal(gridPorts(sourceBox, 'left').length, 9);
const snapped = nearestSide(sourceBox, { x: 152, y: 83 });
assert.deepEqual(sidePoint(sourceBox, snapped), { x: 152, y: 80 });
const pixel = nearestSide(sourceBox, { x: 152, y: 83 }, true);
assert.deepEqual(sidePoint(sourceBox, pixel), { x: 152, y: 83 });
function assertGridRoute(points) {
    for (const [index, point] of points.entries()) {
        assert.equal(point.x % gridStep, 0);
        assert.equal(point.y % gridStep, 0);
        if (index) assert(point.x === points[index - 1].x || point.y === points[index - 1].y);
    }
}
assertGridRoute(linkGeometry({ kind: 'Association' }, sourceBox, targetBox, 'smart', 0, 0, [obstacle]).points);
const points = [{ x: 207, y: 119 }, { x: 227, y: 93 }];
assertGridRoute(linkGeometry({ route: { points } }, sourceBox, targetBox, 'orthogonal').points);
assert.deepEqual(linkGeometry({ route: { points, free: true } }, sourceBox, targetBox, 'orthogonal').points.slice(1, 3), points);
const withLegacyBounds = linkGeometry({}, { ...sourceBox, x: 26, y: 47 }, targetBox, 'smart').points;
assert(withLegacyBounds.slice(1).every((point, i) => point.x === withLegacyBounds[i].x || point.y === withLegacyBounds[i].y));

const drawioFixture = await readFile(new URL('../examples/architecture.drawio', import.meta.url), 'utf8');
const graph = '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="plain" value="Compressed page" vertex="1" parent="1"><mxGeometry x="10" y="20" width="70" height="30" as="geometry"/></mxCell></root></mxGraphModel>';
const encodedPage = deflateRawSync(encodeURIComponent(graph)).toString('base64');
const multiview = drawioFixture.replace('</mxfile>', '<diagram id="compressed" name="Compressed view">' + encodedPage + '</diagram></mxfile>');
const drawio = await upload(context, 'drawio', 'architecture.drawio', multiview);
const diagram = drawio.sheets.find(item => item.id === drawio.active);
const diagramPage = drawio.sheets.find(item => item.modelId === diagram.modelId && item.id !== diagram.id);
const byExternal = new Map(diagram.nodes.map(item => [item.externalId, item]));
const connections = new Map(diagram.links.map(item => [item.externalId, item]));
assert.equal(diagramPage.name, 'Compressed view');
assert.equal(diagramPage.nodes[0].name, 'Compressed page');
assert.equal(byExternal.get('actor').kind, 'BusinessActor');
assert.equal(byExternal.get('actor').name, 'Customer\nservice');
assert(byExternal.get('actor').details.properties.some(({ key, value }) => key === 'owner' && value === 'Commerce'));
assert.equal(byExternal.get('proc').kind, 'BusinessProcess');
assert.equal(byExternal.get('circle').parent, byExternal.get('group').id);
assert.equal(byExternal.get('circle').x, 584);
assert.equal(byExternal.get('circle').y, 104);
assert.equal(byExternal.get('unknown').kind, 'RoundedRectangle');
assert.equal(byExternal.get('active').kind, 'Activation');
assert.equal(connections.get('assignment').kind, 'Assignment');
assert.equal(connections.get('assignment').route.free, true);
assert.deepEqual(connections.get('assignment').route.points, [{ x: 250, y: 64 }, { x: 250, y: 85 }]);
assert.equal(connections.get('msg').kind, 'SynchronousMessage');
assert.equal(connections.get('msg').route.messageOffset, 13);
assert.equal(connections.get('feedback').kind, 'ReturnMessage');
assert.equal(connections.get('cross').target, connections.get('msg').id);
assert.equal((await upload(context, 'xml', 'diagram.xml', graph)).report[0], 'Draw.io: 1 pages.');

const examples = await json('/archistudio/examples.json');
catalog.matrix = await json('/archistudio/relationships.json');
assert.deepEqual(examples.map(item => item.id), ['bakery','mining','yoga','cups','weather','requests']);
for (const {id} of examples) {
    const base='/archistudio/examples/'+id+'/';
    const manifest=await json(base+'space.json');
    const file=await readDirectory(manifest,async path=>(await fetch(origin+base+path.split('/').map(encodeURIComponent).join('/'))).text());
    const sheets=await json('/api/archistudio/archive/unpack','POST',file.models);
    assert.equal(sheets.length,{bakery:15,mining:5,yoga:6,cups:4,weather:4,requests:1}[id]);
    for(const sheet of sheets){
        const ids=new Set(sheet.nodes.map(n=>n.id));
        assert(sheet.links.every(l=>ids.has(l.source)&&ids.has(l.target)));
    }
    if(id==='bakery'){
        const objects=Object.keys(file.models[0].objects);
        assert.equal(objects.filter(k=>k.startsWith('element/')).length,140);
        assert.equal(objects.filter(k=>k.startsWith('relationship/')).length,152);
        assert.equal(sheets.flatMap(s=>s.links).length,154);
    }
}
console.log('Verified six independent project templates and shared bakery concepts and relationships.');

const lifeline={id:'life',kind:'Lifeline',x:0,y:0,width:132,height:330};
const execution={id:'exec',kind:'Activation',parent:'life',x:55,y:44,width:22,height:154};
const peer={...lifeline,id:'peer',x:220};
const call={kind:'SynchronousMessage'};
const layout=(from,to)=>linkGeometry(call,from,to,false,0,0,[execution]).points;
assert.equal(layout(lifeline,peer)[0].x,77);
assert.equal(layout(peer,lifeline).at(-1).x,77);
assert.equal(layout(execution,peer)[0].x,77);
assert.equal(layout({...peer,x:-220},execution).at(-1).x,55);
const selfCall=layout(lifeline,lifeline);
assert.equal(selfCall[0].x,77);
assert.equal(selfCall.at(-1).x,77);

const styledView=(await json(context+'/sheets')).sheets.find(s=>s.id===committed.id);
const styledLink=styledView.links.find(l=>l.id===validEdge.id);
styledLink.details={...styledLink.details,line:{color:'#294774',width:3.5,pattern:'dotted'},
    text:{underline:true,strike:true}};
const styleSave=await json(context+'/commit','POST',{active:styledView.id,updates:[{revision:styledView.revision,sheet:styledView}]});
const styled=styleSave.sheets.find(s=>s.id===styledView.id).links.find(l=>l.id===validEdge.id);
assert.deepEqual(styled.details.line,styledLink.details.line);
assert.equal(styled.details.text.strike,true);
assert.equal(styled.details.text.underline,true);

await json(context+'/sheets','POST',{name:'Remaining view',model:savedDraft.modelId});
const removeView={revision:savedDraft.revision,sheet:savedDraft,deleted:true};
await json(context+'/commit','POST',{updates:[{...removeView,revision:'outdated'}]},400);
assert((await json(context+'/sheets')).sheets.some(s=>s.id===draftId));
const deletion=await json(context+'/commit','POST',{updates:[removeView]});
assert(!deletion.sheets.some(s=>s.id===draftId));
console.log('Verified activation boundaries, per-view connector and font styles, and revision-checked view deletion.');

const first={...other,id:crypto.randomUUID(),concept:crypto.randomUUID(),name:'Primary',documentation:'Primary note',
    details:{properties:[{key:'Owner',value:'Data'}],text:{orientation:'vertical'}}};
const duplicate={...first,id:crypto.randomUUID(),concept:crypto.randomUUID(),name:'Duplicate',documentation:'Second note',
    details:{properties:[{key:'Owner',value:'Operations'}]}};
const consumer={...first,id:crypto.randomUUID(),concept:crypto.randomUUID(),kind:'ApplicationService',name:'Consumer'};
const relation={...validEdge,source:duplicate.id,target:consumer.id,details:{text:{orientation:'vertical'}}};
const overview={...styledView,nodes:[first,duplicate,consumer],links:[relation,{...edgeEndpoint,source:relation.id,target:duplicate.id}]};
const detail={...overview,id:crypto.randomUUID(),nodes:[{...duplicate,id:crypto.randomUUID()}],links:[]};
const merged=mergeConcepts([overview,detail],[first.concept,duplicate.concept],first.id,()=>true);
assert.deepEqual(merged[0].nodes.map(n=>n.id),[first.id,consumer.id]);
assert.equal(merged[0].links[0].source,first.id);
assert.equal(merged[0].links[1].source,relation.id);
assert.equal(merged[0].links[1].target,first.id);
assert.deepEqual(merged[0].nodes[0].details.properties.map(p=>p.value),['Data','Operations']);
assert.equal(merged[1].nodes[0].concept,first.concept);
assert.equal(merged[1].nodes[0].id,detail.nodes[0].id);
assert.throws(()=>mergeConcepts([overview],[first.concept,consumer.concept],first.id,()=>true),/different types/);
assert.equal(overview.nodes.length,3);
assert.equal(mergeConcepts([overview],[first.concept,duplicate.concept],first.id,()=>false)[0].nodes.length,3);

const exchangeView={...merged[0],links:[merged[0].links[0]]};
const og=archimateXML(exchangeView);
assert(!/orientation|horizontal=/.test(og));
await upload(context,'xml','vertical.xml',og);
const mx=drawioXML(exchangeView);
assert(mx.includes('horizontal=0'));
const read=await upload(context,'drawio','vertical.drawio',mx);
const roundTrip=read.sheets.find(s=>s.id===read.active);
assert.equal(roundTrip.nodes.find(n=>n.name==='Primary').details.text.orientation,'vertical');
assert.equal(roundTrip.links[0].details.text.orientation,'vertical');
const stale={sheet:styledView,revision:styledView.revision,expectedViews:{}};
const conflict=await json(context+'/commit','POST',{updates:[stale]},400);
assert.match(conflict.error,/model changed/);
console.log('Verified multi-view merge, protected relationship endpoints, type mismatch, merge revision conflicts and vertical text exchange.');

const sizes=[{id:'small',width:22,height:44},{id:'large',width:154,height:88}];
arrange({nodes:sizes},new Set(['small','large']),'size',[]);
assert.equal(sizes[1].width,22);
sizes[1].width=88;
arrange({nodes:sizes},new Set(['large','small']),'size',[]);
assert.equal(sizes[0].width,88);

const layerNode=(id,family)=>({id,concept:id,kind:'Test',family,parent:null,x:0,y:0,width:128,height:64});
const layered={appearance:{spacing:32},nodes:[layerNode('business','business'),layerNode('facade','application'),layerNode('function','application'),
    layerNode('internal','application'),layerNode('infra','technology')],links:[
    {source:'facade',target:'business',kind:'Serving'},{source:'function',target:'facade',kind:'Realization'},
    {source:'internal',target:'function',kind:'Assignment'},{source:'infra',target:'internal',kind:'Serving'}]};
assert(arrange(layered,new Set(),'layers-connected',['business','application','technology']));
assert(layered.nodes.every((node,i)=>!i || node.y>layered.nodes[i-1].y));
assert.equal(layered.nodes[0].x,layered.nodes[1].x);
const {mergeRelationshipCopies}=await import('../resources/static/archistudio/merge.js');
const copies={nodes:[layerNode('a','business'),layerNode('b','business')],links:[
    {id:'first',kind:'Flow',source:'a',target:'b',name:'Flow 1'}, {id:'second',kind:'Flow',source:'a',target:'b',documentation:'Merged'},
    {id:'observer',kind:'Association',source:'second',target:'a'}]};
const [mergedLinks]=mergeRelationshipCopies([copies],['first','second']);
assert.equal(mergedLinks.links.length,2);
assert.equal(mergedLinks.links[0].documentation,'Merged');
assert.equal(mergedLinks.links[1].source,'first');
assert.equal(copies.links.length,3);
console.log('Verified connected ArchiMate layer ordering and semantic relationship merging.');

const detached={...additional,externalId:'archi-sirius:inventory',name:'Model catalog',nodes:[{...functionNode,parent:null}],links:[]};
const portable=await upload(context,'model','Detached.archisirius',JSON.stringify({
    format:'archi-sirius-model',version:1,models:packModels([{...additional,nodes:[],links:[],appearance:{...additional.appearance,gridStep:12,layout:'layers-connected'}},{...detached,id:crypto.randomUUID()}])}));
const reopened=portable.sheets.find(s=>s.id===portable.active);
assert.deepEqual(reopened.nodes,[]);
assert.equal(reopened.appearance.gridStep,12);
assert(portable.sheets.some(s=>s.modelId===reopened.modelId && s.externalId===detached.externalId && s.nodes.length===1));

const {smartRoute,routePath}=await import('../resources/static/archistudio/routing.js');
const detour=smartRoute({x:0,y:0},{x:160,y:0},[],false,44,[[{x:80,y:-8},{x:80,y:8}]]);
assert(detour.some(p=>p.y < -8 || p.y > 8));
assert.match(routePath(detour,true),/Q/);

const libraryPath='/api/archistudio/library/documents/'+project.data.createProject.project.currentEditingContext.id;
const initial=await json(libraryPath);
const docEntry=await json(libraryPath,'PUT',{revision:initial.revision,data:{documents:[]}});
const libraryConflict=await json(libraryPath,'PUT',{revision:initial.revision,data:{documents:[{title:'Stale draft'}]}},409);
assert.match(libraryConflict.error,/revision/i);
assert.deepEqual(await json(libraryPath),docEntry);
console.log('Verified stale library writes return an actionable conflict and preserve the saved document collection.');

const exampleNode=(kind,family,x)=>({id:crypto.randomUUID(),concept:crypto.randomUUID(),externalId:'',name:kind,documentation:'',
    kind,family,parent:null,x,y:24,width:120,height:48,presentation:'classic',style:null,details:{line:{color:'#abcdef',width:3,opacity:.4}}});
const actor=exampleNode('BusinessActor','business',24),note=exampleNode('Note','annotation',200);
const annotationLink={id:crypto.randomUUID(),externalId:'',kind:'Association',name:'Context',documentation:'',source:actor.id,target:note.id,
    manual:false,route:null,details:{line:{color:'#123456',width:2,opacity:0}}};
const paintView={...created.sheets.find(s=>s.id===created.active),name:'Paint exchange',nodes:[actor,note],links:[annotationLink]};
for(const [format,encode] of [['xml',archimateXML],['drawio',drawioXML]]){
    const result=await upload(context,'xml','Paint.'+format,encode(paintView));
    const styled=result.sheets.find(s=>s.id===result.active);
    assert.equal(styled.nodes.find(n=>n.kind==='Note').details.line.opacity,.4);
    assert.equal(styled.links[0].details.line.opacity,0);
    assert.equal(styled.links[0].details.line.color,'#123456');
}
const profiled={...paintView,archimateVersion:'4',nodes:[{...actor,kind:'Service',family:'common'},note]};
const modelData=await json('/api/archistudio/archive/pack','POST',[profiled]);
assert.equal(modelData[0].notations.archimate,'4');
assert.equal(Object.keys(modelData[0].objects).length,1);
const unpackedProfile=await json('/api/archistudio/archive/unpack','POST',modelData);
assert.equal(unpackedProfile[0].nodes[0].id,actor.id);
assert.equal(unpackedProfile[0].links[0].details.line.opacity,0);
const modernDrawio=await upload(context,'xml','Version4.drawio',drawioXML(profiled));
const modernView=modernDrawio.sheets.find(s=>s.id===modernDrawio.active);
assert.equal(modernView.archimateVersion,'4');
assert.equal(modernView.nodes[0].kind,'Service');
console.log('Verified per-occurrence paint, annotation links, versioned model archives and Draw.io notation profiles.');
