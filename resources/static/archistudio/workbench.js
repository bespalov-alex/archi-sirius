import {mountMarkdown} from './markdown-editor.js';
import {markdownBlocks} from './document-card.js';
import {treeSections as sectionNames,archimateDomains as defaultArchimateFolders,descendants,affectedGraph,cloneCanvas} from './space-tree.js';
import {readEntry,encodeBytes,decodeBytes} from './file-bytes.js';
import {assessments} from './assessments.js';
import {entityFields,cardinalities,analysisPanel} from './space-features.js';
import {exchangeDocument,archiDocument} from './exchange-document.js';
import {copyGraph,treeClipboard,preparePaste} from './clipboard.js';
import {t, english, displayLabel, localizeMarkup, setLanguage} from './i18n.js';
import {profileFor, typeFamily, migrationChoices, convertProfile} from './model-profiles.js';
import {projectDirectory,readDirectory,validateManifest,writeDirectory,readDirectoryFile} from './project-directory.js';
import {packModels,unpackModels} from './model-archive.js';
import {frame,sheetsOf,mergeProject,equal} from './project-sync.js';
import {remapDocuments,digest} from './project-file.js';
import {sections} from './document-sections.js';
import {openDocuments,draftEditors} from './documents.js';
import {surface, action} from './library-ui.js';
import {setGridStep, defaultGridStep} from './lattice.js';
import {isAnnotation,semanticItems,diagramOnlyIds,addModelRelationships,isInventory as isCatalog,preserveInInventory,removalSet,unusedModelObjects} from './model-operations.js';
import {mergeConcepts,mergeRelationshipCopies} from './merge.js';
import {iconControl} from './icons.js';
import {setupPanels,refreshPanelLabels,togglePanel,showPanel,resetPanels} from './panels.js';
import {applySequence,snippets} from './sequence.js';
import {sequenceText,readSequence,drawioXML} from './interchange.js';
import { glyph, paletteGroupGlyph, familyLabel, notation, svg, title, tone } from './notation.js';
import { ancestry, arrange, bounds, canNest, caption, externalLabelKind, publicationScene, depths, drawing, edgeLayouts, expandContainers, extendLifelines, measure, moveBranch, normalize, png, routing } from './diagram.js';
import { emptyRoute, gridStep, message, midpoint, projectLabel, moveRouteSegment, nearestSegment, nearestSide, resizeNode, sidePoint, snap, timeBase } from './geometry.js';
import { controls } from './editor-controls.js';
import { compatibleType, relationshipChoices, relationshipVocabulary } from './relationship-rules.js';
import { simplify } from './routing.js';
import { eventSpec } from './bpmn.js';

const $ = id => document.getElementById(id);
const canvas = $('diagram');
const dialog = $('dialog');
const selection = new Set();
let focusedLabel=null;
const state = {
  projects: [], project: null, sheet: null, sheets: [], catalog: null,
  palette: 'archimate', tool: null, linkFrom: null, hover: null, drag: null,
  camera: { x: 0, y: 0, zoom: 1 }, busy: false
};
let refreshAnalysis=null;
let saving, toastTimer, submitDialog, clipboard;
const expandedModels = new Map();
const layoutSelections=new Map();
const documentsByProject=new Map();
const projectLocations=new Map();
const sessions=new Map();
const documentPanels = new Map();
const openedViews = new Map();
const openProjects = new Set();
let trackSelection=recall('track-selection')!=='false';
let inspectedTree=null;
let treePicks=null,treeAnchor=null,inspectedModel=null;
const catalogKey='archi-sirius:inventory';
const linkKey=l=>l.externalId||l.id;

const interfaceKey = 'archi-sirius.interface';
function readInterfaceSettings() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(interfaceKey)); } catch {}
  const opacity = saved?.toolboxOpacity;
  return { language: saved?.language === 'ru' ? 'ru' : 'en', theme: saved?.theme === 'dark' ? 'dark' : 'light',
    toolboxOpacity: Number.isInteger(opacity) && opacity >= 10 && opacity <= 100 ? opacity : 100 };
}
function applyInterfaceSettings(profile) {
  const root = document.documentElement;
  root.dataset.theme = profile.theme;
  root.style.setProperty('--toolbox-opacity', String(profile.toolboxOpacity / 100));
}
applyInterfaceSettings(readInterfaceSettings());
localizeMarkup();

function openSettings() {
  const profile = readInterfaceSettings();
  const language = select([['en',t('language.english')], ['ru',t('language.russian')]],profile.language,'language');
  const theme = select([['light',t('light')], ['dark',t('dark')]], profile.theme, 'theme');
  const opacity = input('toolbox-opacity', profile.toolboxOpacity, 'range');
  Object.assign(opacity, { min:'10', max:'100', step:'1', value:String(profile.toolboxOpacity), id:'toolbox-opacity' });
  const percent = html('output', null, { for:opacity.id });
  const slider = field(t('toolbox.opacity'), opacity);
  slider.classList.add('opacity-field');
  slider.append(percent);
  const preview = () => {
    profile.theme = theme.value;
    profile.toolboxOpacity = opacity.valueAsNumber;
    percent.value = profile.toolboxOpacity + '%';
    opacity.setAttribute('aria-valuetext', percent.value);
    applyInterfaceSettings(profile);
  };
  theme.oninput = opacity.oninput = preview;
  language.onchange = theme.onchange = opacity.onchange = run(async () => {
    const switched = profile.language !== language.value;
    profile.language = language.value;
    preview();
    const value = JSON.stringify(profile);
    const native = window.webkit?.messageHandlers?.preferences;
    localStorage.setItem(interfaceKey, value);
    if (native) await native.postMessage({ key:interfaceKey, value });
    if (switched) {
      setLanguage(profile.language);
      localizeMarkup();
      await setupMenus(true);
      refreshPanelLabels();
      render();
      openSettings();
    }
  });
  preview();
  const group = html('fieldset', null, {class:'interface-settings'});
  group.append(html('legend',t('interface')), field(t('language'),language), field(t('theme'),theme), slider);
  $('dialog-cancel').hidden = true;
  dialog.addEventListener('close', () => { $('dialog-cancel').hidden = false; }, {once:true});
  showDialog(t('settings'), [group], () => {}, t('done'));
}


function html(tag, content, attributes = {}) {
  const node = document.createElement(tag);
  if (content != null) node.textContent = content;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (attributes['aria-label']) node.title ||= attributes['aria-label'];
  if(tag==='summary' && content)node.title=t('expand.or.collapse.arg0', content);
  return node;
}
function button(text, handler, attributes = {}) {
  const element = html('button', text, { type: 'button', ...attributes });
  element.title ||= attributes['aria-label'] || text || '';
  element.addEventListener('click', handler);
  return element;
}
function notice(text, error = false) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').toggleAttribute('data-error', error);
  $('toast').hidden = false;
  toastTimer = setTimeout(() => $('toast').hidden = true, error ? 10000 : 6500);
}
function fail(error) { notice(error.message ?? String(error), true); }
function run(task) {
  return async (...args) => {
    try { await task(...args); }
    catch (error) { fail(error); }
  };
}
function field(label, control, css = 'form-field') {
  const wrapper = html('label', null, { class: css });
  control.setAttribute('aria-label', label);
  control.title ||= label;
  if(control.type==='checkbox'){wrapper.className='check-field';wrapper.append(control,html('span',label))}
  else wrapper.append(html('span', label), control);
  return wrapper;
}
function select(options, value, name) {
  const element = html('select', null, { name });
  element.append(...options.map(([key, label]) => html('option', label, { value: key })));
  element.value = value;
  return element;
}
function input(name, value, type = 'text') {
  const element = html('input', null, { name, type });
  if (type === 'checkbox') element.checked = value;
  else element.value = value;
  return element;
}
function showDialog(label, children, action, confirmation = t('save')) {
  $('dialog-title').textContent = label;
  $('dialog-body').replaceChildren(...children);
  $('dialog-confirm').textContent = confirmation;
  $('dialog-confirm').disabled = false;
  submitDialog = action;
  dialog.showModal();
}
$('dialog-close').onclick = $('dialog-cancel').onclick = () => dialog.close();
$('dialog-form').onsubmit = run(async event => {
  event.preventDefault();
  if ($('dialog-confirm').disabled) return;
  $('dialog-confirm').disabled = true;
  try {
    await submitDialog(new FormData(event.currentTarget));
    dialog.close();
  } finally {
    $('dialog-confirm').disabled = false;
  }
});
function namedDialog(label, defaultName, onSubmit, confirmLabel = t('create')) {
  const name = input('name', defaultName);
  name.maxLength = 250;
  name.required = true;
  showDialog(label, [field(t('name'), name)], values => onSubmit(String(values.get('name')).trim()), confirmLabel);
  name.select();
}

async function request(path, options = {}) {
  const headers = options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {};
  const response = await fetch(path, { ...options, headers:{...headers,...options.headers,'Accept-Language':document.documentElement.lang} });
  const result = await response.json();
  if (!response.ok) throw new Error(displayLabel(result.error || result.message) || t('request.failed.arg0', response.status));
  return result;
}
function canEdit() { return !!state.sheet && !state.sheet.readOnly && !state.busy; }
function remember(name, value) {
  try { const key='archi-sirius.'+name;
    localStorage.setItem(key,value);
    if(name==='database-url'||name.startsWith('palette-sections.')||name.startsWith('recent-tools.')||name.startsWith('colors.')||name.startsWith('path.')||name.startsWith('closed.')||name.startsWith('views.')||name==='project'||name==='open-projects'||name==='track-selection')window.webkit?.messageHandlers?.preferences?.postMessage({key,value}).catch(()=>{});
  } catch { /* storage can be disabled */ }
}
function recall(name) {
  try { return localStorage.getItem('archi-sirius.' + name); } catch { return null; }
}
// A workspace session owns the last saved snapshot and the local document working copy.
function sessionFor(project,sheets=[],documents={revision:0,data:{}}){
  const session={project,sheets,docs:structuredClone(documents),savedDocuments:documents.data,docRevision:documents.revision,
    savedName:project.name,savedDescription:project.description,docsDirty:false,newFile:false};
  sessions.set(project.id,session);
  return session;
}
async function library(path,entry){
  const session=sessions.get(path.slice('documents/'.length));
  if(!session)throw new Error(t('open.the.project.first'));
  if(entry){
    if(entry.revision!==session.docs.revision)throw new Error(t('the.document.collection.changed.reopen.the.editor.to.use.the'));
    session.docs={revision:entry.revision+1,data:structuredClone(entry.data)};
    session.docsDirty=true;
    documentsByProject.set(session.project.id,session.docs.data.documents??[]);
    saveIndicator();
  }
  return structuredClone(session.docs);
}
function database(path='',options={}){
  return request((recall('database-url')||'')+'/api/archistudio/vault'+path,{credentials:'include',...options});
}
function connectionDialog(){
  const url=input('url',recall('database-url')||'');
  showDialog(t('database.connection'),[field(t('server.url.empty.for.this.installation'),url)],values=>{
    const value=values.get('url').trim();
    if(value){
      const server=new URL(value);
      if((server.protocol!=='https:'&&!(server.protocol==='http:'&&['localhost','127.0.0.1'].includes(server.hostname)))||
          server.username||server.password||server.search||server.hash)throw new Error(t('enter.an.https.server.url.or.localhost.address'));
    }
    remember('database-url',value.replace(/\/$/,''));
  });
}
async function workingFolder(){
  const native=window.webkit?.messageHandlers?.projectDirectory;
  if(native){const result=await native.postMessage({action:'choose'});return result?{mode:'native',token:result.token}:null}
  if(!window.showDirectoryPicker)throw new Error(t('a.writable.folder.requires.desktop.chrome.edge.or.the.macos'));
  try{
    const dir=await window.showDirectoryPicker({mode:'readwrite'});
    for await(const [name] of dir)if(name==='space.json')throw new Error(t('this.folder.already.contains.a.project.open.it.from.local'));
    return {mode:'folder',dir};
  }catch(error){if(error.name==='AbortError')return null;throw error}
}
function projectFields(project){
  const name=input('name',project.name),description=html('textarea',project.description??'',{name:'description',rows:3,maxlength:100000});
  name.required=true;name.maxLength=250;
  return [field(t('name'),name),field(t('description'),description)];
}
function editProjectProperties(project){
  showDialog(t('project.properties'),projectFields(project),values=>{
    setProjectProperties(project,values.get('name'),values.get('description'));
  },t('apply.to.working.copy'));
}
function newProjectDialog(storage,after){
  const fields=projectFields({name:''}),target=select([['local',t('local.folder')],['database',t('database.with.local.working.copy')]],storage??'local','storage');
  if(!storage)fields.unshift(field(t('storage'),target));
  showDialog(t('new.project'),fields,async values=>{
    const remote=target.value==='database',writable=!!(window.showDirectoryPicker||window.webkit?.messageHandlers?.projectDirectory);
    const location=writable||remote?await workingFolder():{mode:'zip'};
    if(!location)return;
    await createProject(values.get('name'));
    state.project.description=values.get('description');
    projectLocations.set(state.project.id,location);
    if(remote)await uploadProject();else await saveFileProject();
    if(after)await after();
  },t('create'));
}
async function chooseStoredProject() {
  const [entries,{id:repository}]=await Promise.all([database(),database('/identity')]);
  const panel=surface(t('database.projects')), table=html('table',null,{class:'vault-projects'});
  const header=table.createTHead().insertRow();
  for(const title of ['Project','Description','Models','Documents','Last modified','Actions'])header.append(html('th',displayLabel(title),{scope:'col'}));
  const body=table.createTBody();
  for(const project of entries){
    const row=body.insertRow();
    for(const value of [project.name,project.description||'—',project.models,project.documents])row.insertCell().textContent=value;
    row.insertCell().append(html('time',new Date(project.modified).toLocaleString(document.documentElement.lang),{datetime:project.modified,title:project.modified}));
    const actions=row.insertCell();
    actions.append(action(t('open'),async()=>{if(await checkoutProject(project,repository))panel.dialog.close()}),
      action(t('edit.properties'),async()=>{panel.dialog.close();editStoredProperties(project)}),
      action(t('delete'),()=>confirmVaultDeletion(project,panel)));
  }
  panel.body.append(entries.length?table:html('p',t('there.are.no.projects.in.the.vault')));
}
function editStoredProperties(project){
  showDialog(t('database.project.properties'),projectFields(project),async values=>{
    await database('/'+project.id,{method:'PUT',body:JSON.stringify({
      expected:project.modified,properties:{name:values.get('name'),description:values.get('description')}
    })});
    await chooseStoredProject();
  },t('save.to.database'));
}
function snapshotFrame(snapshot,localId){
  return frame(snapshot.project,snapshot.sheets,remapDocuments(snapshot.documents.data,snapshot.project.id,localId,{}));
}
function linkSource(session,repository,snapshot){
  session.source={repository,id:snapshot.project.id,server:recall('database-url')||null,modified:snapshot.project.modified,
    base:snapshotFrame(snapshot,session.project.id),pending:false};
}
async function checkoutProject(project,repository){
  const open=[...sessions.values()].find(s=>s.source?.id===project.id&&s.source.repository===repository);
  if(open){await openProject(open.project);return true}
  const location=await workingFolder();
  if(!location)return false;
  const snapshot=await database('/'+project.id);
  // A working folder keeps its own stable identity, even if uploaded to another installation.
  const local={...snapshot.project,id:crypto.randomUUID(),file:true};
  const documents={...snapshot.documents,data:remapDocuments(snapshot.documents.data,project.id,local.id,{})};
  const session=sessionFor(local,snapshot.sheets,documents);
  linkSource(session,repository,snapshot);session.newFile=true;
  state.projects.push(local);projectLocations.set(local.id,location);
  await openProject(local,true);
  return saveFileProject();
}
async function requireWorkingFolder(session){
  if(session.docs.data.transport?.missing?.length)throw new Error(t('restore.missing.project.files.before.synchronizing'));
  const location=projectLocations.get(session.project.id);
  if(location&&location.mode!=='zip')return true;
  const dir=await workingFolder();if(!dir)return false;
  projectLocations.set(session.project.id,dir);
  return true;
}
async function installFrame(session,merged,snapshot,repository){
  const active=state.sheet?.id,local=session.project;
  const remoteViews=new Map(snapshot.sheets.map(s=>[s.id,s]));
  const sheets=sheetsOf(merged).map(s=>({...s,revision:remoteViews.get(s.id)?.revision??'',readOnly:remoteViews.get(s.id)?.readOnly??false}));
  const previousModels=new Map(allProjectViews().map(s=>[s.id,s.modelId]));
  for(const sheet of sheets){
    const previous=previousModels.get(sheet.id);
    if(previous&&previous!==sheet.modelId){
      const file=recall(fileNameKey(local.id,previous));
      if(file)remember(fileNameKey(local.id,sheet.modelId),file);
    }
  }
  Object.assign(local,merged.properties);
  for(const {sheet} of projectDrafts())drafts.delete(draftKey(sheet.id));
  histories.delete(local.id);
  session.sheets=state.sheets=sheets;
  session.docs={revision:session.docs.revision+1,data:merged.documents};
  documentsByProject.set(local.id,merged.documents.documents??[]);
  session.newFile=true;
  linkSource(session,repository,snapshot);
  chooseSheet(sheets.find(s=>s.id===active)??sheets.find(s=>!isCatalog(s)));
  for(const [panel,editor] of [...draftEditors])if(panel.dataset.documentProject===local.id)await editor.refresh?.(session.docs);
  return saveFileProject();
}
async function uploadProject(){
  const local=state.project,session=sessions.get(local?.id);
  if(!session||session.source)throw new Error(t('select.a.local.project.without.a.database.source'));
  if(!await requireWorkingFolder(session)||!await saveFileProject())return false;
  const unlock=savingDialog();
  try{
    const repository=(await database('/identity')).id,models={};
    const views=allProjectViews();
    for(const id of new Set(views.map(s=>s.modelId))){
      // A retry after a lost response must describe exactly the same upload.
      const h=await digest(id);
      models[id]='draft:'+h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20,32);
    }
    const updates=views.map(sheet=>({sheet:{...sheet,modelId:models[sheet.modelId],revision:'',readOnly:false},revision:''}));
    const documents=remapDocuments(session.docs.data,local.id,local.id,models);
    const snapshot=await database('/upload',{method:'POST',body:JSON.stringify({localProject:local.id,
      properties:{name:local.name,description:local.description},updates,documents:{revision:0,data:documents}})});
    await installFrame(session,snapshotFrame(snapshot,local.id),snapshot,repository);
    notice(t('project.uploaded.and.working.folder.linked'));return true;
  }finally{unlock()}
}
function conflictSummary(value){
  if(value===undefined)return t('deleted');
  if(typeof value==='object'&&value!=null)return value.name||value.title||JSON.stringify(value).slice(0,300);
  return String(value).slice(0,400);
}
async function resolveMerge(base,local,remote){
  const {conflicts,result}=mergeProject(base,local,remote);
  if(!conflicts.length)return result;
  const panel=surface(t('resolve.project.changes'));
  panel.body.append(html('p',t('choose.which.changes.to.keep.keeping.both.preserves.the.database')));
  const controls=conflicts.map(c=>{
    const choices=[['local',t('local.0',conflictSummary(c.local))],['remote',t('database.0',conflictSummary(c.remote))]];
    if(c.kind)choices.unshift(['both',c.kind==='view'?t('keep.both.views'):t('keep.both.documents')]);
    const control=select(choices,choices[0][0],'resolution');
    panel.body.append(field(c.path,control));return control;
  });
  return new Promise(resolve=>{
    panel.dialog.addEventListener('close',()=>resolve(null),{once:true});
    panel.body.append(action(t('apply.choices'),()=>{
      resolve(mergeProject(base,local,remote,controls.map(c=>c.value)).result);panel.dialog.close();
    }));
  });
}
async function synchronize(push){
  const local=state.project,session=sessions.get(local?.id),source=session?.source;
  if(!source)throw new Error(t('select.a.database.linked.working.copy'));
  if(!await requireWorkingFolder(session)||!await saveFileProject())return false;
  const unlock=savingDialog();
  try{
    const repository=(await database('/identity')).id;
    if(repository!==source.repository)throw new Error(t('select.the.source.database.in.project.database.connection.the.working'));
    const snapshot=await database('/'+source.id),remote=snapshotFrame(snapshot,local.id);
    const current=frame(local,allProjectViews(),remapDocuments(session.docs.data,local.id,local.id,{}));
    const merged=await resolveMerge(source.base,current,remote);
    if(!merged)return false;
    let confirmed=snapshot,next=merged;
    if(push&&!equal(remote,merged)){
      const before=new Map(snapshot.sheets.map(s=>[s.id,s])),updates=[],modelIds={};
      const serverModels=new Set(snapshot.sheets.map(s=>s.modelId));
      for(const sheet of sheetsOf(merged)){
        const original=before.get(sheet.id);
        if(!original||!equal(remote.views[sheet.id],merged.views[sheet.id])||!equal(remote.models[sheet.modelId],merged.models[sheet.modelId])){
          if(!serverModels.has(sheet.modelId)&&!sheet.modelId.startsWith('draft:')){
            modelIds[sheet.modelId]??='draft:'+crypto.randomUUID();sheet.modelId=modelIds[sheet.modelId];
          }
          updates.push({sheet,revision:original?.revision??''});
        }
        before.delete(sheet.id);
      }
      for(const sheet of before.values())updates.push({sheet,revision:sheet.revision,deleted:true});
      const documents=equal(remote.documents,merged.documents)?null:{revision:snapshot.documents.revision,
        data:remapDocuments(merged.documents,local.id,source.id,modelIds)};
      confirmed=await database('/'+source.id,{method:'PUT',body:JSON.stringify({expected:snapshot.project.modified,properties:merged.properties,updates,documents})});
      next=snapshotFrame(confirmed,local.id);
    }
    await installFrame(session,next,confirmed,repository);
    notice(push?t('working.copy.and.database.synchronized'):t('database.changes.pulled.into.the.working.folder'));
    return true;
  }finally{unlock()}
}

function confirmVaultDeletion(project,panel){
  const modal=surface(t('delete.database.project.permanently'));
  modal.body.append(html('p',t('delete.arg0.its.models.views.and.documents.from.the.database', project.name)),
    action(t('cancel'),()=>modal.dialog.close()),action(t('delete.permanently'),async()=>{
      await database('/'+project.id+'?expected='+encodeURIComponent(project.modified),{method:'DELETE'});
      modal.dialog.close();panel.dialog.close();
      // Existing local folders remain usable after deletion of their source.
      await chooseStoredProject();
    }));
  modal.body.lastChild.classList.add('danger');
  modal.body.querySelector('button').focus();
}
async function renameProject(project) {
  if(!sessions.has(project.id))await openProject(project);
  project=sessions.get(project.id).project;
  namedDialog(t('rename.project.label'),project.name,name=>setProjectName(project,name),t('rename'));
}
function setProjectProperties(project,name,description){
  if(!name.trim())throw new Error(t('enter.a.project.name'));
  project.name=name.trim();project.description=description;
  if(state.project?.id===project.id && spaceData().rootModel){
    const sheets=modelViews(spaceData().rootModel).map(draftTarget).filter(s=>s.modelName!==project.name);
    for(const s of sheets)s.modelName=project.name;
    if(sheets.length)captureDrafts(sheets);
  }
  renderProjects();renderDiagramList();saveIndicator();
}
function setProjectName(project,name){setProjectProperties(project,name,project.description??'')}
async function createProject(name) {
  const project={id:crypto.randomUUID(),name,description:'',file:true};
  const session=sessionFor(project);session.newFile=true;
  state.projects.push(project);
  await openProject(project,true);
  createSpace(name,null,true);
}
async function openProject(project, focusFirst = false) {
  state.busy = true;
  try {
    const session=sessions.get(project.id);
    if(!session)throw new Error(t('open.the.local.project.folder.first'));
    project=session.project;
    state.projects=state.projects.map(p=>p.id===project.id?project:p);
    const docs=session.docs;
    documentsByProject.set(project.id,docs.data.documents??[]);
    if(state.project?.id!==project.id){inspectedModel=null;treeAnchor=null;$('tree-search').value=''}
    state.project = project;
    openProjects.add(project.id);
    remember('open-projects',JSON.stringify([...openProjects]));
    remember('project', project.id);
    state.sheets = session.sheets;
    const preferred = !focusFirst && recall('sheet.' + project.id);
    const stored=recall('views.'+project.id);
    if(!openedViews.has(project.id))openedViews.set(project.id,new Set(JSON.parse(stored??'[]')));
    const available=visibleSheets().filter(s=>!isCatalog(s));
    chooseSheet(available.find(s=>s.id===preferred && openIds().has(s.id)) ?? available.find(s=>openIds().has(s.id)) ?? (stored===null || focusFirst ? available[0] : null));
  } finally {
    state.busy = false;
    render();
  }
}
function chooseSheet(sheet) {
  inspectedTree=null;
  if(sheet)inspectedModel=sheet.modelId;
  if(isCatalog(sheet))sheet=null;
  state.sheet = sheet ? editableSheet(drafts.get(draftKey(sheet.id))?.sheet ?? sheet) : null;
  setGridStep(state.sheet?.appearance.gridStep);
  treePicks=null;
  if (sheet) {openIds().add(sheet.id);saveOpenViews();remember('sheet.' + state.project.id, sheet.id);}
  selection.clear();
  cancelTool();
  fit();
  render();revealView();
}
function sheetRecord(name,modelId,modelName,version,folder=[]){
  return {id:crypto.randomUUID(),name,documentation:'',externalId:'',readOnly:false,modelId,modelName,revision:'',
    archimateVersion:version??state.catalog.defaultVersion,
    appearance:{mode:'classic',captions:true,grid:true,orthogonal:true,spacing:44,routing:'smooth'},
    details:{folder},folders:[],nodes:[],links:[]};
}
function createSpace(name,parent,root=false){
  const id='draft:'+crypto.randomUUID();
  const inventory=sheetRecord('Model catalog',id,name);
  inventory.externalId=catalogKey;
  captureDrafts([inventory]);
  const data=spaceData();
  if(root)data.rootModel=id;
  if(parent)(data.parents??={})[id]=parent;
  metadataChanged();
  if(!root)inspectTree({kind:'model',model:id});
  render();
  return id;
}
function newDiagram(name,model,folder=[]){
  if(!name||!model)return;
  const reference=modelViews(model)[0];
  if(!reference||reference.readOnly)return;
  const previous=state.sheet?.id??null;
  const sheet=sheetRecord(name,model,reference.modelName,reference.archimateVersion,folder);
  journal().active = previous;
  chooseSheet(sheet);
  changed();
  render();
}
const drafts = new Map();
const draftKey=id=>state.project.id+'/'+id;
const histories = new Map();
function journal() {
  const id = state.project?.id;
  if (!histories.has(id)) histories.set(id, { past: [], future: [], current: new Map(), active: null, at: 0, key: null });
  return histories.get(id);
}
function projectDrafts() {
  return [...drafts.values()].filter(entry => entry.project === state.project?.id);
}
function visibleSheets() {
  const result = new Map(state.sheets.map(sheet => [sheet.id, sheet]));
  for (const { sheet } of projectDrafts()) result.set(sheet.id, sheet);
  return [...result.values()].filter(sheet => !sheet.deleted);
}
function editableSheet(value) {
  const sheet = normalize(structuredClone(value));
  for(const n of sheet.nodes)if(isAnnotation(n)){n.family='annotation';n.concept=n.id}
  if(isCatalog(sheet))Object.assign(sheet,semanticItems(sheet));
  const ids=new Set(sheet.nodes.map(n=>n.id));
  for(const n of sheet.nodes)if(n.parent && !ids.has(n.parent))n.parent=null;
  sheet.folders ??= [];
  return sheet;
}
let lastMenuSource;
function updateProjectMenus(){
  const source=state.project?(sessions.get(state.project.id)?.source?'vault':'file'):'none';
  if(source===lastMenuSource)return;
  lastMenuSource=source;
  window.webkit?.messageHandlers?.projectMenu?.postMessage({source}).catch(()=>{});
  for(const button of document.querySelectorAll('[data-project-command]')){
    button.disabled=source==='none'||(button.dataset.projectCommand.startsWith('vault-')&&source!=='vault')||(button.dataset.projectCommand==='upload-project'&&source!=='file');
  }
}
function saveIndicator() {
  updateProjectMenus();
  $('save-status').textContent = state.busy ? t('loading') : state.sheet?.readOnly ? t('read.only')
    : isDirty() ? t('unsaved.changes') : state.sheet ? t('saved') : '';
  $('save-changes').disabled = state.busy || (!isDirty() && !projectLocations.has(state.project?.id));
  const history = journal();
  $('undo').disabled = !history.past.length || state.busy;
  $('redo').disabled = !history.future.length || state.busy;
}
function captureDrafts(sheets, key = null, expectedViews = null) {
  const history = journal();
  if (!key || history.key !== key || Date.now() - history.at > 550) {
    history.past.push({ frame: history.current, active: history.active });
    if (history.past.length > 100) history.past.shift();
  }
  history.future.length = 0;
  history.current = new Map(history.current);
  history.active = state.sheet?.id;
  history.key = key;
  history.at = Date.now();
  for (const sheet of sheets) {
    const entry = { project: state.project.id, sheet: structuredClone(sheet),
      expectedViews:drafts.get(draftKey(sheet.id))?.expectedViews ?? (sheet===sheets[0] ? expectedViews : null) };
    drafts.set(draftKey(sheet.id), entry);
    history.current.set(sheet.id, entry);
  }
  saveIndicator();
}
function projectDirty(id){
  const s=sessions.get(id);
  return !!s && (s.newFile||s.docsDirty||s.savedName!==s.project.name||s.savedDescription!==s.project.description||
    [...drafts.values()].some(d=>d.project===id));
}
function isDirty(){return projectDirty(state.project?.id)}
function changed(key = null) { if (state.sheet) captureDrafts([state.sheet], key); }
function undoRedo(redo) {
  if (state.busy || state.drag) return;
  const history = journal();
  const from = redo ? history.future : history.past;
  const to = redo ? history.past : history.future;
  const previous = from.pop();
  if (!previous) return;
  to.push({ frame: history.current, active: state.sheet?.id });
  for (const entry of projectDrafts()) drafts.delete(draftKey(entry.sheet.id));
  for (const [id, entry] of previous.frame) drafts.set(draftKey(id), entry);
  history.current = previous.frame;
  history.active = previous.active;
  history.key = null;
  const options = visibleSheets().filter(s=>!isCatalog(s));
  const current = options.find(sheet => sheet.id === previous.active) ?? options.find(sheet => sheet.id === state.sheet?.id) ?? options[0];
  const camera = state.camera;
  chooseSheet(current);
  state.camera = camera;
  renderCanvas();
}
$('undo').onclick = () => undoRedo(false);
$('redo').onclick = () => undoRedo(true);

function historyAfterSave(previous, saved, pending) {
  const history = journal();
  const old = new Map(previous.map(sheet => [sheet.id, sheet]));
  const current = new Map(saved.map(sheet => [sheet.id, sheet]));
  const updates = new Set(pending.map(entry => entry.sheet.id));
  function compare(sheet) {
    const sort = value => value && typeof value === 'object'
      ? Array.isArray(value) ? value.map(sort) : Object.fromEntries(Object.keys(value).sort().map(key => [key, sort(value[key])]))
      : value;
    return JSON.stringify(sort(editableSheet(sheet)));
  }
  const savedContents = new Map([...updates].filter(id => current.has(id)).map(id => [id, compare(current.get(id))]));
  function convert(item) {
    const frame = new Map(item.frame);
    for (const id of updates) {
      const base = current.get(id);
      const snapshot = frame.get(id)?.sheet ?? old.get(id);
      // A committed new view is retained. Earlier frames can still undo edits in it.
      if (!base || !snapshot) {
        if(!base && snapshot && !snapshot.deleted)frame.set(id,{project:state.project.id,sheet:{...snapshot,revision:''}});
        else frame.delete(id);
        continue;
      }
      const sheet = { ...snapshot, revision: base.revision, modelId: base.modelId };
      if (compare(sheet) === savedContents.get(id)) frame.delete(id);
      else frame.set(id, { project: state.project.id, sheet });
    }
    return { ...item, frame };
  }
  history.past = history.past.map(convert);
  history.future = history.future.map(convert);
  while (history.past.length && history.past.at(-1).frame.size === 0) history.past.pop();
  while (history.future.length && history.future.at(-1).frame.size === 0) history.future.pop();
  history.current = new Map();
  history.at = 0;
  history.key = null;
}

function savingDialog(){
  const progress=html('dialog',null,{'aria-label':t('saving.project')});
  progress.append(html('p',t('progress.saving')));
  progress.oncancel=event=>event.preventDefault();
  document.body.append(progress);progress.showModal();
  return ()=>{progress.close();progress.remove()};
}
function closeModelViews(id) {
  for(const view of visibleSheets())if(id==null || view.modelId===id)openIds().delete(view.id);
  saveOpenViews();
  if(state.sheet && !openIds().has(state.sheet.id))chooseSheet(visibleSheets().find(s=>openIds().has(s.id)));
  else render();
}

async function forgetProject(id,deleted=false){
  const closed=sessions.get(id);
  const active=state.project?.id===id;
  for(const [key,draft] of drafts)if(draft.project===id)drafts.delete(key);
  for(const panel of [...documentPanels.values()])if(panel.owner===id)panel.close();
  histories.delete(id);documentsByProject.delete(id);openedViews.delete(id);openProjects.delete(id);
  sessions.delete(id);projectLocations.delete(id);
  remember('open-projects',JSON.stringify([...openProjects]));
  if(active){
    state.project=null;state.sheets=[];inspectedModel=null;treeAnchor=null;
    $('tree-search').value='';$('navigator-search').value='';remember('project','');chooseSheet(null);
  }
  if(deleted||closed?.project.file)state.projects=state.projects.filter(p=>p.id!==id);
  else if(closed)state.projects=state.projects.map(p=>p.id===id?{...p,name:closed.savedName,description:closed.savedDescription}:p);
  const next=active&&state.projects.find(p=>openProjects.has(p.id));
  if(next)await openProject(next);else render();
}
function closeProject() {
  const project=state.project;
  if(!project || state.busy || state.drag)return;
  const windows=[...document.querySelectorAll('dialog[open]')];
  if(windows.some(w=>w.dataset.documentProject!==project.id))return;
  const editors=windows.map(w=>draftEditors.get(w)).filter(Boolean);
  const finish=async()=>{for(const w of windows)w.close();await forgetProject(project.id)};
  const linked=sessions.get(project.id)?.source;
  if(!isDirty() && !linked?.pending && !editors.some(e=>e.dirty()))return finish();
  const discard=button(linked?t('close.without.saving.or.pushing'):t('discard.changes.and.close'),run(async()=>{dialog.close();await finish()}));
  showDialog(t('close.project'), [html('p',t('save.changes.to.arg0.before.closing', project.name)),discard],async()=>{
    discard.disabled=true;
    try {
      for(const editor of editors)if(editor.dirty())await editor.save();
      if(await saveChanges()!==false && (!linked || await synchronize(true)))await finish();
    } finally {discard.disabled=false}
  },linked?t('save.push.and.close'):t('save.and.close'));
}

function renameModel(id) {
  const views=modelViews(id);
  if(!views.length || views.some(s=>s.readOnly))return;
  namedDialog(t('rename.model.label'),views[0].modelName,name=>{
    if(name)setModelName(id,name);
  },t('rename'));
}
function setModelName(id,name) {
  commitModelEdit(id,modelViews(id).map(s=>({...draftTarget(s),modelName:name})));
}
function deleteModel(id) {
  confirmRemoval(descendants(id,spaceData().parents),[],id);
}

window.addEventListener('beforeunload', event => {
  if (window.archiSiriusHasUnsaved()) { event.preventDefault(); event.returnValue = ''; }
});
window.archiSiriusHasUnsaved = () => [...sessions.keys()].some(projectDirty) || [...draftEditors.values()].some(editor=>editor.dirty());
window.archiSiriusUndo = redo => {
  if (editingText(document.activeElement)) document.execCommand(redo ? 'redo' : 'undo');
  else undoRedo(redo);
};
window.archiSiriusSave = async () => {
  // Other projects keep independent drafts while the user switches between them.
  for(const editor of draftEditors.values())if(editor.dirty())await editor.save();
  const original = state.project;
  for (const project of state.projects) {
    if (!projectDirty(project.id)) continue;
    if (state.project?.id !== project.id) await openProject(project);
    await saveChanges();
  }
  if (original && state.project?.id !== original.id) await openProject(original);
  return !window.archiSiriusHasUnsaved();
};
async function saveChanges(){
  for(const editor of draftEditors.values())if(editor.dirty())await editor.save();
  return saveFileProject();
}
$('save-changes').onclick = run(saveChanges);

async function openFile(control, format) {
  const file = control.files[0];
  if (!file) return;
  control.value = '';
  const path=window.studioPickedPath??file.name;
  if (/\.drawio$/i.test(file.name)) format = 'drawio';
  else if (/\.(archimate|xml)$/i.test(file.name)) format = 'xml';
  await importModel(file, format);
  if(format==='model' && state.sheet && /\.archisirius$/i.test(file.name))remember(fileNameKey(state.project.id,state.sheet.modelId),file.name);
  for(const s of modelSheets())remember('path.'+s.id,path);
}

async function importModel(file, format) {
  if (!state.project)return newProjectDialog(null,()=>importModel(file,format));
  state.busy = true;
  render();
  try {
    const body = new FormData();
    body.append('file', file);
    body.append('format', format);
    const result = await request('/api/archistudio/archive/preview', { method: 'POST', body });
    const views=result.sheets.map(sheet=>({...sheet,modelId:'draft:'+sheet.modelId,revision:''}));
    captureDrafts(views);
    chooseSheet(views.find(sheet=>sheet.id===result.active));
    if (format === 'model') notice(t('model.opened.in.the.current.project'));
    else {
      const warnings = result.report.slice(1).filter(line => line!==t('sirius.web.arranges.imported.diagrams.source.bounds.are.recorded.as') && !line.startsWith('Sirius Web arranges'));
      const summary = result.report[0]?.startsWith('Draw.io:') ? t('draw.io.diagram.imported') : t('archimate.model.imported');
      notice(summary + (warnings.length ? '\n' + warnings.slice(0, 4).join('\n') : ''), warnings.length > 0);
    }
  } finally {
    state.busy = false;
    render();
  }
}
$('examples').onclick = run(async () => {
  const examples = await request('/archistudio/examples.json');
  if (dialog.open || state.busy) return;
  const choice = select(examples.map(example => [example.id,t('example.'+example.id+'.name')]), examples[0].id, 'example');
  const description = html('p', t('example.'+examples[0].id+'.description'), { class: 'quiet' });
  const selectedExample = () => examples.find(example => example.id === choice.value);
  choice.onchange = () => { description.textContent = t('example.'+choice.value+'.description'); };
  showDialog(t('example.models'), [field(t('example'), choice), description], async () => {
    const example = selectedExample();
    const location=window.showDirectoryPicker||window.webkit?.messageHandlers?.projectDirectory ? await workingFolder() : {mode:'zip'};
    if(!location)return;
    const base='/archistudio/examples/'+example.id+'/';
    const manifest=await request(base+'space.json');
    const files=new Map();
    const bundle=await readDirectory(manifest,async path=>{
      const response=await fetch(base+path.split('/').map(encodeURIComponent).join('/'));
      if(!response.ok)throw new Error(t('invalid.project.manifest'));
      const text=await response.text();files.set(path,text);return text;
    });
    manifest.project=bundle.project=crypto.randomUUID();
    manifest.modified=bundle.modified=new Date().toISOString();
    let name='space.json';
    if(location.mode==='folder')await writeDirectory(location.dir,name,manifest,files);
    else if(location.mode==='native'){
      const result=await window.webkit.messageHandlers.projectDirectory.postMessage({action:'save',name,token:location.token,
        manifest:JSON.stringify(manifest,null,2),files:JSON.stringify(Object.fromEntries(files))});
      if(!result)return;
      location.token=result.token;name=result.name;
    }else{
      const {zipProject}=await import('./vendor/project-zip.js');
      if(await saveFile(new Blob([zipProject(name,manifest,files)],{type:'application/zip'}),filename(bundle.name)+'.zip')===false)return;
    }
    await restoreProject(bundle,name,location);
  }, t('open'));
});

function base64Image(blob){
  return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
}
async function copyViewPNG(sheet){
  const native=window.webkit?.messageHandlers?.copyPNG;
  if(native)await native.postMessage({data:await base64Image(await png(sheet,spaceData().documents))});
  else{
    if(!window.ClipboardItem || !navigator.clipboard?.write)throw new Error(t('clipboard.png.unavailable'));
    try{await navigator.clipboard.write([new ClipboardItem({'image/png':png(sheet,spaceData().documents)})])}
    catch{throw new Error(t('clipboard.png.unavailable'))}
  }
  notice(t('copied.view.png'));
}
async function saveFile(blob, name) {
  const native = window.webkit?.messageHandlers?.saveExport;
  if (native) {
    const data=await base64Image(blob);
    return native.postMessage({ name, data });
  }
  const url = URL.createObjectURL(blob);
  const link = html('a', null, { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function fileNameKey(project,model=null){return 'path.filename.'+project+(model?'/'+model:'')}
function bundleFilename(project,model=null){
  const chosen=recall(fileNameKey(project,model));
  if(chosen)return chosen;
  if(!model)return 'space.json';
  const previous=modelViews(model).map(s=>recall('path.'+s.id)).find(path=>path && /[.]archisirius$/i.test(path));
  return previous?.split(/[\\/]/).at(-1) || 'Model.archisirius';
}
function fileNameField(project,model=null){
  const control=input('file-name',bundleFilename(project,model));
  control.maxLength=125;
  control.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();control.blur()}};
  control.onchange=()=>{
    const ext=model?'.archisirius':'.json';
    const raw=control.value.trim();
    const base=raw.toLowerCase().endsWith(ext)?raw.slice(0,-ext.length):raw;
    control.value=base?filename(base)+ext:bundleFilename(project,model);
    remember(fileNameKey(project,model),control.value);
  };
  return field(t('file.name'),control);
}
async function saveBundle(blob,project,model=null){
  const result=await saveFile(blob,bundleFilename(project,model));
  if(typeof result==='string')remember(fileNameKey(project,model),result.split('/').at(-1));
  return result;
}
function filename(label) { return (label || 'archi-sirius').replace(/[\\/:*?"<>|]/g, '_').slice(0, 100); }
$('new-project').onclick = () => newProjectDialog();
function requestCanvas(model){
  if(!state.project)return newProjectDialog(null,()=>requestCanvas(spaceData().rootModel));
  namedDialog(t('new.view.label'),'',name=>{
    const target=model??spaceData().rootModel??createSpace(state.project.name,null,true);
    newDiagram(name,target);
  });
}
$('new-diagram').onclick=()=>state.project?namedDialog(t('space.new'),'',name=>createSpace(name,inspectedTree?.kind==='model'?inspectedTree.model:null)):newProjectDialog();
$('projects').onchange = run(event => openProject(state.projects.find(item => item.id === event.target.value)));
$('xml-file').onchange = run(() => openFile($('xml-file'), 'xml'));
$('model-file').onchange = run(() => openFile($('model-file'), 'model'));
$('save-model').onclick = run(async () => {
  if(!state.sheet && !inspectedModel)return;
  const sheets=modelViews(inspectedTree?.model??state.sheet?.modelId??inspectedModel).map(draftTarget);
  if(!sheets.length)return;
  const file = { format:'archi-sirius-model', version:1, models:await archive('pack',sheets) };
  const saved = await saveBundle(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }),state.project.id,sheets[0].modelId);
  if(typeof saved==='string') for(const sheet of sheets)remember('path.'+sheet.id,saved);
  if (saved !== false) notice(t('model.file.saved'));
});
$('export-png').onclick = run(async () => {
  if (!state.sheet) return;
  const saved = await saveFile(await png(state.sheet,spaceData().documents), filename(state.sheet.name) + '.png');
  if (saved !== false) notice(t('png.exported'));
});

function renderProjects() {
  const options = state.projects.map(project => html('option', project.name, { value: project.id }));
  if (!state.project) options.unshift(html('option', t('no.project'), { value: '' }));
  $('projects').replaceChildren(...options);
  $('projects').value = state.project?.id??'';
}
const VIEW_DRAG = 'application/x-archisirius-view';

function pathOf(node) {
  if (node.details?.folder?.length) return node.details.folder;
  return notation(node.family) === 'archimate' ? [defaultArchimateFolders[node.family] ?? 'Other'] : [familyLabel(node.family)];
}
function placement(node, modelId) {
  const same = modelId === state.sheet.modelId;
  return { kind: node.kind, family: node.family, name: node.name, documentation: node.documentation,
    externalId:node.externalId, concept:node.concept,
    presentation: node.presentation, style: structuredClone(node.style), details: { ...structuredClone(node.details), z: null } };
}
function draftTarget(sheet) {
  return state.sheet?.id === sheet.id ? state.sheet : editableSheet(sheet);
}
function storeViews(values) {
  if (values.length) captureDrafts(values);
  renderSelection();
}
const FOLDER_DRAG = 'application/x-archisirius-folder';
const prefix = (path, parent) => parent.every((part,i)=>path?.[i]===part);
function modelViews(id) { return visibleSheets().filter(sheet=>sheet.modelId===id); }

function folderPaths(sheet,section) {
  const paths=(sheet.folders??[]).filter(f=>f.section===section).map(f=>f.path);
  if(section==='views') paths.push(sheet.details?.folder??[]);
  else for(const n of sheet.nodes) if(notation(n.family)===section) paths.push(pathOf(n));
  return paths;
}
function assertFreeFolder(sheets,section,path) {
  if(sheets.some(s=>folderPaths(s,section).some(p=>prefix(p,path)))) throw new Error(t('a.folder.with.that.name.already.exists'));
}
function createFolder(model,section,path) {
  const sheets=modelViews(model), owner=sheets.find(s=>!s.readOnly);
  if(!owner || state.busy)return;
  const name=input('name','');name.required=true;name.maxLength=250;
  const group=select(Object.entries(sectionNames),section??'views','section');
  showDialog(t('new.folder'),[...(!section?[field(t('section'),group)]:[]),field(t('name'),name)],()=>{
    const text=name.value.trim();if(!text)throw new Error(t('enter.a.folder.name'));
    const target=draftTarget(owner), nested=[...path,text], key=section??group.value;
    assertFreeFolder(sheets,key,nested);
    target.folders.push({section:key,path:nested});storeViews([target]);
  },t('create'));
  name.focus();
}
function editFolder(model,section,path,destination) {
  const sheets=modelViews(model);
  if(state.busy || sheets.some(s=>s.readOnly))return;
  const removing=destination===null;
  if(!removing) {
    if(JSON.stringify(destination)===JSON.stringify(path))return;
    if(prefix(destination,path))throw new Error(t('choose.a.destination.outside.this.folder'));
    assertFreeFolder(sheets,section,destination);
  }
  const rewrite=p=>[...destination,...p.slice(path.length)];
  const affectedConcepts=new Set();
  for(const s of sheets)for(const n of s.nodes)if(notation(n.family)===section && prefix(pathOf(n),path))affectedConcepts.add(n.concept);
  const changed=[];
  for(const source of sheets) {
    const sheet=draftTarget(source);
    let dirty=false;
    const folders=[];
    for(const folder of sheet.folders) {
      if(folder.section!==section || !prefix(folder.path,path))folders.push(folder);
      else { dirty=true;if(!removing)folders.push({...folder,path:rewrite(folder.path)}); }
    }
    sheet.folders=folders;
    if(section==='views' && prefix(sheet.details?.folder??[],path)) {
      dirty=true;
      if(removing)sheet.deleted=true;
      else sheet.details={...sheet.details,folder:rewrite(sheet.details.folder)};
    }
    const ids=new Set();
    for(const n of sheet.nodes)if(affectedConcepts.has(n.concept)) {
      dirty=true;
      if(removing)ids.add(n.id);
      else n.details={...n.details,folder:rewrite(pathOf(n))};
    }
    if(ids.size) {
      sheet.nodes=sheet.nodes.filter(n=>!ids.has(n.id));
      for(const n of sheet.nodes)if(ids.has(n.parent))n.parent=null;
      deleteLinks(ids,sheet);
    }
    if(dirty)changed.push(sheet);
  }
  // Keep the space and its folder metadata when its last canvas is deleted.
  const removed=changed.filter(s=>s.deleted);
  if(removed.length) {
    let survivor=sheets.find(s=>!removed.some(gone=>gone.id===s.id));
    survivor=survivor && (changed.find(s=>s.id===survivor.id)??draftTarget(survivor));
    if(!survivor) {
      survivor={...catalogFor(removed[0],[]),deleted:false};
    }
    // Explicit model directories may have been stored in the view that owned them.
    for(const s of removed)for(const f of s.folders)if(!survivor.folders.some(other=>other.section===f.section && JSON.stringify(other.path)===JSON.stringify(f.path)))survivor.folders.push(f);
    if(!changed.includes(survivor))changed.push(survivor);
  }
  captureDrafts(changed);
  if(state.sheet?.deleted)chooseSheet(modelViews(model).find(s=>!isCatalog(s)));
  else {
    if(state.sheet)for(const id of selection)if(!entity(id))selection.delete(id);
    render();
  }
}
function folderMenu(event,model,section,path) {
  event.preventDefault();event.stopPropagation();
  const disabled=state.busy || modelViews(model).some(s=>s.readOnly);
  const entries=[contextAction(t('action.new.folder'),()=>createFolder(model,section,path),disabled)];
  if(section==='views')entries.push(contextAction(t('new.view'),()=>namedDialog(t('new.view.label'),'',name=>newDiagram(name,model,path)),disabled));
  if(path.length) {
    entries.push(contextAction(t('rename.folder'),()=>{
      const name=input('name',path.at(-1));name.required=true;name.maxLength=250;
      showDialog(t('action.rename.folder'),[field(t('name'),name)],()=>{
        if(!name.value.trim())throw new Error(t('enter.a.folder.name'));
        editFolder(model,section,path,[...path.slice(0,-1),name.value.trim()]);
      },t('rename'));name.select();
    },disabled),contextAction(t('delete.folder'),()=>showDialog(t('delete.folder.and.contents'),[
      html('p',t('delete.arg0.and.its.subfolders.arg1', path.join(' / '), section==='views'
        ? t('all.views.in.this.folder.will.be.removed')
        : t('its.elements.and.their.relationships.will.be.removed.from.every')))],
      ()=>editFolder(model,section,path,null),t('action.delete')),disabled));
  }
  if(section!=='views')entries.push(folderCleanup(model,section,path));
  openTreeMenu(event,entries);
}
function openTreeMenu(event,entries) {
  const menu=$('context-menu');
  menu.replaceChildren(...entries);menu.hidden=false;
  menu.style.left=Math.max(0,Math.min(event.clientX,innerWidth-menu.offsetWidth))+'px';
  menu.style.top=Math.max(0,Math.min(event.clientY,innerHeight-menu.offsetHeight))+'px';
}
function moveToFolder(model, section, path, data) {
  if (data.model !== model || state.busy || modelViews(model).some(s=>s.readOnly)) return;
  if(data.relationships?.length){
    // Relationship folders follow their source. A group move must never move only part of the selection.
    const sources=new Map();
    for(const sheet of modelViews(model)){
      const nodes=new Map(sheet.nodes.map(n=>[n.id,n.concept]));
      for(const link of sheet.links)sources.set(linkKey(link),nodes.get(link.source));
    }
    if(data.relationships.some(id=>!data.concepts?.includes(sources.get(id)))){notice(t('tree.relationship.folder'));return}
  }
  if(data.concepts?.length && section!=='views'){
    const found=new Set(modelViews(model).flatMap(s=>s.nodes.filter(n=>notation(n.family)===section).map(n=>n.concept)));
    if(data.concepts.some(id=>!found.has(id))){notice(t('choose.a.folder.in.the.notation.shared.by.all.selected'));return}
  }
  const changedSheets = [];
  for (const source of visibleSheets().filter(sheet => sheet.modelId === model && !sheet.readOnly)) {
    const sheet = draftTarget(source);
    if (section === 'views' && data.id === sheet.id) {
      sheet.details = { ...sheet.details, folder: path };
      changedSheets.push(sheet);
    } else if (section !== 'views') {
      const nodes = sheet.nodes.filter(node => (data.concepts??[data.concept]).includes(node.concept) && notation(node.family) === section);
      for (const node of nodes) node.details = { ...node.details, folder: path };
      if (nodes.length) changedSheets.push(sheet);
    }
  }
  storeViews(changedSheets);
}
function folderBranch(model, section, item, depth = 0, domainOrder = []) {
  const lookup = model + '/' + section + '/' + JSON.stringify(item.path);
  const details = html('details', null, { class: depth ? 'model-branch model-folder' : 'model-branch' });
  details.open = !!$('tree-search').value || (expandedModels.get(lookup) ?? (depth === 0 && section === 'views' || item.active));
  details.ontoggle = () => { if (!$('tree-search').value && details.isConnected) expandedModels.set(lookup, details.open); };
  const summary = html('summary', depth ? (item.domainFolder ? displayLabel(item.path.at(-1)) : item.path.at(-1)) : displayLabel(sectionNames[section])??t('relationships'));
  summary.dataset.treeKey=lookup;
  summary.prepend(treeIcon(depth?'folder':section));
  summary.title=t('expand.or.collapse.arg0.arg1', summary.textContent, depth?t('drag.to.move.this.folder'):'');
  details.append(summary);
  summary.onclick=()=>{
    const real=depth && section!=='relationships' && modelViews(model).some(s=>
      s.folders?.some(f=>f.section===section && prefix(f.path,item.path)) ||
      (section==='views'?prefix(s.details?.folder??[],item.path):s.nodes.some(n=>notation(n.family)===section && prefix(n.details?.folder??[],item.path))));
    inspectTree(real?{kind:'folder',model,section,path:item.path}:{kind:'section',name:summary.textContent,key:lookup});
  };
  summary.oncontextmenu=event=>folderMenu(event,model,section,item.path);
  if(depth) {
    summary.draggable=true;
    summary.ondragstart=event=>{
      event.dataTransfer.setData(FOLDER_DRAG,JSON.stringify({model,section,path:item.path}));
      event.dataTransfer.effectAllowed='move';
    };
  }
  function compareDomains(a,b) {
    const first=domainOrder.indexOf(a), second=domainOrder.indexOf(b);
    return (first < 0 ? domainOrder.length : first) - (second < 0 ? domainOrder.length : second) || a.localeCompare(b);
  }
  const children=[...item.children].sort(([a],[b])=>depth === 0 ? compareDomains(a,b) : a.localeCompare(b));
  for(const [,child] of children)details.append(folderBranch(model,section,child,depth+1,domainOrder));
  const loose=[],domains=new Map();
  for(const row of item.items) {
    const domain=row.dataset.domain;
    if(!domain || item.path.some(part=>part.toLowerCase()===domain.toLowerCase())){loose.push(row);continue}
    if(!domains.has(domain)){
      const group=html('details',null,{class:'model-folder'});
      const key=lookup+'/domain/'+domain;
      group.open=!!$('tree-search').value || (expandedModels.get(key)??false);
      group.ontoggle=()=>{if(group.isConnected && !$('tree-search').value)expandedModels.set(key,group.open)};
      const heading=html('summary',displayLabel(domain));heading.prepend(treeIcon('folder'));heading.dataset.treeKey=key;heading.onclick=()=>inspectTree({kind:'section',name:domain,key});
      heading.oncontextmenu=e=>{e.preventDefault();openTreeMenu(e,[folderCleanup(model,section,item.path,domain)])};
      group.append(heading);domains.set(domain,group);
    }
    domains.get(domain).append(row);
  }
  const domainEntries=[...domains];
  if(domainOrder.length)domainEntries.sort(([a],[b])=>compareDomains(a,b));
  for(const [,group] of domainEntries)details.append(group);
  details.append(...loose);
  if(section==='relationships'){summary.oncontextmenu=e=>{e.preventDefault();openTreeMenu(e,[folderCleanup(model,section,item.path)])};summary.draggable=false;return details}
  const format = section === 'views' ? VIEW_DRAG : CONCEPT_DRAG;
  summary.ondragover = event => {
    if (![format,FOLDER_DRAG].some(type=>event.dataTransfer.types.includes(type))) return;
    event.preventDefault();
    event.stopPropagation();
    details.dataset.drop = '';
    event.dataTransfer.dropEffect = 'move';
  };
  summary.ondragleave = () => delete details.dataset.drop;
  summary.ondrop = event => {
    const folder=event.dataTransfer.getData(FOLDER_DRAG);
    if(folder) {
      event.preventDefault();event.stopPropagation();delete details.dataset.drop;
      const data=JSON.parse(folder);
      if(data.model===model && data.section===section)run(()=>editFolder(model,section,data.path,[...item.path,data.path.at(-1)]))();
      return;
    }
    const payload = event.dataTransfer.getData(format);
    if (!payload) return;
    event.preventDefault();
    event.stopPropagation();
    delete details.dataset.drop;
    moveToFolder(model, section, item.path, JSON.parse(payload));
  };
  return details;
}
function folderTree() { return { path: [], children: new Map(), items: [], active: false }; }
function insertFolder(tree, path, item = null, active = false) {
  let branch = tree;
  branch.active ||= active;
  for (const name of path ?? []) {
    if (!branch.children.has(name)) branch.children.set(name, { ...folderTree(), path: [...branch.path, name] });
    branch = branch.children.get(name);
    branch.active ||= active;
  }
  if (item) branch.items.push(item);
}
function renderDiagramList() {
  const container = $('diagrams');
  const query=$('tree-search').value.trim().toLocaleLowerCase();
  const groups = new Map();
  for (const sheet of visibleSheets()) {
    if (!groups.has(sheet.modelId)) groups.set(sheet.modelId, []);
    groups.get(sheet.modelId).push(sheet);
  }
  const hiddenSpaces=new Set();
  for(const [id,a] of Object.entries(spaceData().assessments??{})){
    if(groups.has(id)&&a.visibility==='Archived')for(const child of descendants(id,spaceData().parents))hiddenSpaces.add(child);
  }
  const list = [];
  for (const [modelId, sheets] of groups) {
    if(hiddenSpaces.has(modelId))continue;
    const active = state.sheet?.modelId === modelId;
    const first = sheets[0];
    const model = html('details', null, { 'data-model': modelId });
    model.open = !!query || (expandedModels.get(modelId) ?? active);
    model.ontoggle = () => { if (!query && model.isConnected) expandedModels.set(modelId, model.open); };
    const label = html('summary', null, { class: 'model-title' });
    label.dataset.treeKey=modelId;
    label.title=t('model.properties.and.folders.for.arg0', first.modelName);
    label.append(treeIcon('model'),html('span',first.modelName));
    label.onclick=()=>inspectTree({kind:'model',model:modelId});
    label.oncontextmenu=event=>treeMenu(event,modelId);
    definitionDrop(label,modelId);
    model.append(label);
    const trees = Object.fromEntries(Object.keys(sectionNames).map(section => [section, folderTree()]));
    trees.relationships=folderTree();
    const concepts = new Map(), relationships=new Map();
    for (const sheet of sheets) {
      for (const folder of sheet.folders ?? []) if (!query && trees[folder.section]) insertFolder(trees[folder.section], folder.path);
      const view = button(sheet.name, () => {
        if (!state.busy) {if(sheet.id!==state.sheet?.id)chooseSheet(sheet);else {inspectedTree=null;selection.clear();treePicks=null;renderSelection()}}
      }, { 'aria-current': String(sheet.id === state.sheet?.id), title: sheet.name, 'data-view': sheet.id, draggable: 'true' });
      view.prepend(treeIcon('view'));
      view.oncontextmenu=e=>{e.preventDefault();const docs=(documentsByProject.get(state.project.id)??[]).filter(d=>d.views?.some(v=>v.id===sheet.id)||d.scopeViews?.includes(sheet.id)||d.body?.includes('archisirius://canvas/'+sheet.id));
        openTreeMenu(e,[referenceAction('canvas',sheet.id,sheet.name),contextAction(t('space.move'),()=>pickSpace(target=>moveCanvas(sheet,target)),sheet.readOnly),contextAction(t('space.duplicate.canvas'),()=>pickSpace(id=>{const copy=cloneCanvas(sheet,id,modelViews(id)[0].modelName);chooseSheet(copy);changed();render()})),contextAction(t('copy.view.png'),run(()=>copyViewPNG(draftTarget(sheet)))),...(docs.length?[contextSubmenu(t('used.in.documents'),docs.map(d=>contextAction(d.title,run(()=>openSpaceDocument(d)))))]:[]),contextAction(t('delete.view'),()=>deleteView(sheet),sheet.readOnly)])};
      view.ondragover=event=>{
        if(!sheet.readOnly && event.dataTransfer.types.includes(CONCEPT_DRAG)){event.preventDefault();event.dataTransfer.dropEffect='copy'}
      };
      view.ondrop=event=>{
        const raw=event.dataTransfer.getData(CONCEPT_DRAG);if(!raw || sheet.readOnly || state.busy)return;
        event.preventDefault();event.stopPropagation();chooseSheet(sheet);
        const frame=bounds(state.sheet.nodes);
        placeConcepts(JSON.parse(raw),{x:state.sheet.nodes.length?frame.x+frame.width+96:96,y:frame.y+48},event.altKey);
        fit();
      };
      view.ondragstart = event => {
        event.dataTransfer.setData(VIEW_DRAG, JSON.stringify({ model: modelId, id: sheet.id }));
        event.dataTransfer.effectAllowed = 'move';
      };
      if(!query && !isCatalog(sheet)&&spaceData().assessments?.[sheet.id]?.visibility!=='Archived')insertFolder(trees.views, sheet.details?.folder, view, sheet.id === state.sheet?.id);
      const current=sheet.id===state.sheet?.id?state.sheet:sheet;
      const index=new Map([...current.nodes,...current.links].map(n=>[n.id,n]));
      const semantic=semanticItems(current);
      for(const link of semantic.links){
        const id=linkKey(link);
        if(!relationships.has(id)||current===state.sheet)relationships.set(id,{link,index});
      }
      for (const node of semantic.nodes) {
        if (!concepts.has(node.concept)||current===state.sheet) concepts.set(node.concept, node);
      }
    }
    const selectedConcepts=new Set(active ? state.sheet.nodes.filter(n=>selection.has(n.id)).map(n=>n.concept) : []);
    for (const node of concepts.values()) {
      if(spaceData().owners?.[node.concept]&&spaceData().owners[node.concept]!==modelId)continue;
      if(node.family==='markdown'||spaceData().assessments?.[node.concept]?.visibility==='Archived')continue;
      if(query && !node.name.toLocaleLowerCase().includes(query))continue;
      const selected=treePicks ? pickedIds(modelId,false).includes(node.concept) : trackSelection && selectedConcepts.has(node.concept);
      const row=paletteItem(node.kind,node.family,node.name||title(node.kind),event=>{
        if(state.busy)return;
        pickTreeItem(event,modelId,node.concept,false);
      },'palette-item');
      row.dataset.domain=defaultArchimateFolders[node.family]??familyLabel(node.family);
      row.title=t('arg0.arg1.click.to.select.shift.click.to.select.multiple', node.name||title(node.kind), title(node.kind));
      row.dataset.concept=node.concept;row.setAttribute('aria-pressed',String(selected));
      row.ondblclick=()=>{if(state.sheet)focusConcept(modelId,node.concept)};
      row.oncontextmenu=event=>{
        event.preventDefault();
        const ids=treePicks ? pickedIds(modelId,false) : [...selectedConcepts];
        const picked=ids.includes(node.concept)?ids:[node.concept];
        openTreeMenu(event,[referenceAction('node',node.concept,node.name),moveDefinition(modelId,picked,false),contextAction(t('copy'),()=>copyTree({model:modelId,ids:picked,links:false,otherIds:selected?pickedIds(modelId,true):[]})),contextAction(t('delete.from.model'),()=>deleteFromTree(modelId,picked,false)),contextAction(t('show.in.view'),()=>focusConcept(modelId,node.concept)),
          contextAction(t('merge.duplicates'),()=>mergeSelection(modelId,picked,null),picked.length<2),
          cleanupAction(modelId,t('selected.elements'),n=>n.family && picked.includes(n.concept))]);
      };
      definitionDrag(row,modelId,node.concept,false);
      const path=pathOf(node),tree=trees[notation(node.family)];
      insertFolder(tree,path,row);
      if(!node.details?.folder?.length && path.length===1)tree.children.get(path[0]).domainFolder=true;
    }
    for(const [key,{link,index}] of relationships){
      if(spaceData().owners?.[key]&&spaceData().owners[key]!==modelId)continue;
      if(spaceData().assessments?.[key]?.visibility==='Archived')continue;
      const source=index.get(link.source),target=index.get(link.target);
      const name=(link.name||title(link.kind))+' · '+(source?.name||title(source?.kind))+' → '+(target?.name||title(target?.kind));
      if(query && !name.toLocaleLowerCase().includes(query))continue;
      const row=button(name,e=>pickTreeItem(e,modelId,key,true),{class:'palette-item','data-relationship':key});
      row.prepend(relationshipIcon(link.kind));
      definitionDrag(row,modelId,key,true);
      const picked=treePicks ? pickedIds(modelId,true)
        : trackSelection && active ? state.sheet.links.filter(l=>selection.has(l.id)).map(linkKey) : [];
      row.setAttribute('aria-pressed',String(picked.includes(key)));
      row.oncontextmenu=e=>{
        e.preventDefault();const ids=picked.includes(key)?picked:[key];
        openTreeMenu(e,[referenceAction('node',key,name),moveDefinition(modelId,ids,true),contextAction(t('copy'),()=>copyTree({model:modelId,ids,links:true,otherIds:picked.includes(key)?pickedIds(modelId,false):[]})),contextAction(t('merge.duplicates'),()=>mergeRelationships(modelId,ids),ids.length<2),
          contextAction(t('delete.from.model'),()=>deleteFromTree(modelId,ids,true)),
          cleanupAction(modelId,t('selected.relationships'),l=>!l.family && ids.includes(linkKey(l)))]);
      };
      insertFolder(trees.relationships,relationshipFolder(link,index,concepts),row);
    }
    const profile=activeProfile(first);
    const domainOrder=profile.version==='4' ? profile.groups.map(group=>defaultArchimateFolders[group.key]).filter(Boolean) : [];
    const definitions=[];
    for(const [section,tree] of Object.entries(trees)){
      if(!tree.children.size&&!tree.items.length)continue;
      const branch=folderBranch(modelId,section,tree,0,section==='archimate'?domainOrder:[]);
      if(section==='views')model.append(...[...branch.children].slice(1));else definitions.push(branch);
    }
    if(definitions.some(branch=>branch.querySelector('[data-concept],[data-relationship]')))model.append(collection('elements/'+modelId,definitions,true,t('space.definitions')));
    if(!query || model.querySelector('[data-concept],[data-relationship]'))list.push(model);
  }
  function collection(name,children,expanded=true,label=displayLabel(name)) {
    const branch=html('details'),heading=html('summary',label);
    heading.prepend(treeIcon('folder'));
    const key=state.project.id+'/'+name;
    branch.open=children.length>0 && (!!query || (expandedModels.get(key)??expanded));
    branch.ontoggle=()=>{if(branch.isConnected&&!query)expandedModels.set(key,branch.open)};
    heading.dataset.treeKey=key;
    heading.onclick=event=>{if(!children.length)event.preventDefault();inspectTree({kind:'section',name:label,key})};
    if(sections.includes(name))heading.oncontextmenu=event=>{event.preventDefault();openTreeMenu(event,[contextAction(t('documents.manage'),run(()=>openDocuments(libraryApi,name)))])};
    branch.append(heading,...children);
    return branch;
  }
  if(state.project){
    const children=new Map(list.map(row=>[row.dataset.model,row]));
    const parents=spaceData().parents??{};
    for(const row of [...list]){
      const parent=children.get(parents[row.dataset.model]);
      if(parent&&parent!==row&&!row.contains(parent)){parent.append(row);list.splice(list.indexOf(row),1)}
    }
    for(const f of spaceData().attachments??[]){
      if(hiddenSpaces.has(f.spaceId)||spaceData().assessments?.[f.id]?.visibility==='Archived')continue;
      const row=button(f.title,()=>inspectTree({kind:'file',id:f.id}),{'data-tree-key':'file/'+f.id});row.ondblclick=run(()=>openAttachment(f));row.prepend(treeIcon('view'));
      row.oncontextmenu=e=>{e.preventDefault();openTreeMenu(e,attachmentMenu(f))};
      if(children.has(f.spaceId))children.get(f.spaceId).append(row);else list.push(row);
    }
    for(const doc of documentsByProject.get(state.project.id)??[]){
      if(hiddenSpaces.has(doc.spaceId)||query&&!doc.title.toLowerCase().includes(query)||spaceData().assessments?.[doc.id]?.visibility==='Archived')continue;
      const row=button(doc.title,()=>inspectTree({kind:'document',id:doc.id}),{draggable:true,'data-tree-key':'document/'+doc.id});
      row.prepend(treeIcon('view'));row.ondblclick=run(()=>openSpaceDocument(doc));
      row.ondragstart=e=>e.dataTransfer.setData('application/x-space-document',doc.id);
      row.oncontextmenu=e=>{e.preventDefault();openTreeMenu(e,documentMenu(doc))};
      if(children.has(doc.spaceId))children.get(doc.spaceId).append(row);else list.push(row);
    }
  }
  const roots=[];
  for(const id of openProjects){
    const project=state.projects.find(p=>p.id===id);
    if(!project)continue;
    const active=id===state.project?.id;
    const root=html('details',null,{'data-project':id});
    const heading=html('summary',project.name,{'aria-current':String(active)});
    heading.prepend(treeIcon('model'));
    heading.dataset.treeKey='project/'+id;
    heading.title=(sessions.get(project.id)?.source?t('database.working.copy'):t('local.project'))+' · '+(active?t('expand.or.collapse.arg0',project.name):t('activate.0',project.name));
    if(active&&spaceData().rootModel)definitionDrop(heading,spaceData().rootModel);
    heading.oncontextmenu=e=>{
      e.preventDefault();openTreeMenu(e,[contextAction(t('rename.project'),()=>renameProject(project)),...(active?spaceMenu(null):[])]);
    };
    root.append(heading);
    if(active){
      heading.onclick=()=>inspectTree({kind:'project',project});
      const owner=list.findIndex(row=>row.hasAttribute('data-model')&&row.dataset.model===spaceData().rootModel);
      if(owner>=0){
        const branch=list.splice(owner,1)[0],wrapper=html('div',null,{'data-model':branch.dataset.model});
        wrapper.append(...[...branch.children].slice(1));root.append(wrapper);
      }
      root.append(...list);
      root.open=!!query || (expandedModels.get('project/'+id)??true);
      root.ontoggle=()=>{if(root.isConnected&&!query)expandedModels.set('project/'+id,root.open)};
    }else heading.onclick=run(async e=>{
      e.preventDefault();
      if(!state.busy){expandedModels.set('project/'+id,true);await openProject(project);inspectTree({kind:'project',project})}
    });
    roots.push(root);
  }
  container.replaceChildren(...roots);
  markTreeSelection();
  if(trackSelection || treePicks)for(const row of container.querySelectorAll('[data-concept][aria-pressed="true"],[data-relationship][aria-pressed="true"]')) {
    revealTreeRow(row,selection.size===1);
  }
}

function treeIcon(kind) {
  const paths={model:'M2 5 10 1l8 4-8 4zM2 9l8 4 8-4M2 13l8 4 8-4',view:'M2 3h16v14H2zM5 6h4v3H5zm6 5h4v3h-4z',relationships:'M2 14h4v4H2zm12-12h4v4h-4zM4 14V9h12V6',folder:'M1 5h7l2 2h9l-2 9H1z'};
  const path=paths[kind]??paths.folder;
  return svg('svg',{viewBox:'0 0 20 20',class:'tree-icon','aria-hidden':'true'},svg('path',{d:path,fill:'none',stroke:'currentColor','stroke-width':1.5}));
}
function definitionDrag(row,model,id,links){
  row.draggable=true;
  row.ondragstart=event=>{
    const rows=row.closest('[data-model]');
    const selected=selector=>[...rows.querySelectorAll('['+selector+'][aria-pressed=true]')]
      .filter(item=>item.closest('[data-model]')===rows).map(item=>item.getAttribute(selector));
    const inSelection=row.getAttribute('aria-pressed')==='true';
    const concepts=inSelection?selected('data-concept'):(links?[]:[id]);
    const relationships=inSelection?selected('data-relationship'):(links?[id]:[]);
    event.dataTransfer.setData(CONCEPT_DRAG,JSON.stringify({model,concept:concepts[0],concepts,relationships}));
    event.dataTransfer.effectAllowed='copyMove';
  };
}
function definitionDrop(row,target){
  row.ondragover=e=>{if(e.dataTransfer.types.includes(CONCEPT_DRAG)){e.preventDefault();e.dataTransfer.dropEffect='move'}};
  row.ondrop=e=>{
    const raw=e.dataTransfer.getData(CONCEPT_DRAG);
    if(!raw||state.busy)return;
    e.preventDefault();e.stopPropagation();
    const {model,concepts,relationships}=JSON.parse(raw);
    run(()=>transferDefinitions(model,target,concepts,relationships))();
  };
}
function pickedIds(model,links) {
  if(treePicks?.model!==model)return [];
  return !!treePicks.links===links ? treePicks.ids : treePicks.otherIds??[];
}
function pickTreeItem(event,model,id,links) {
  inspectedModel=model;
  const key=links?'relationship':'concept',row=event.currentTarget;
  const additive=event.metaKey||event.ctrlKey;
  const previous=pickedIds(model,links);
  let otherIds=additive?pickedIds(model,!links):[];
  let ids=[id];
  if(event.shiftKey && treeAnchor?.model===model){
    const scope=row.closest('[data-model]');
    const rows=[...scope.querySelectorAll('[data-concept],[data-relationship]')].filter(item=>
      item.closest('[data-model]')===scope && !item.closest('details:not([open])'));
    const start=rows.findIndex(item=>item.dataset[treeAnchor.links?'relationship':'concept']===treeAnchor.id);
    const end=rows.indexOf(row);
    if(start>=0 && end>=0){
      const range=rows.slice(Math.min(start,end),Math.max(start,end)+1);
      ids=[...new Set([...(additive?previous:[]),...range.map(item=>item.dataset[key]).filter(Boolean)])];
      otherIds=[...new Set([...otherIds,...range.map(item=>item.dataset[links?'concept':'relationship']).filter(Boolean)])];
    }else treeAnchor={model,id,links};
  }else{
    if(additive)ids=previous.includes(id)?previous.filter(i=>i!==id):[...previous,id];
    treeAnchor={model,id,links};
  }
  if(trackSelection && state.sheet && !links && ids.length===1 && !event.shiftKey && !event.ctrlKey && !event.metaKey)focusConcept(model,id);
  treePicks=ids.length ? {model,ids,links,otherIds} : {model,ids:otherIds,links:!links};
  if(trackSelection && state.sheet?.modelId===model){
    selection.clear();
    for(const [pool,ident,keys] of [[state.sheet.nodes,n=>n.concept,pickedIds(model,false)], [state.sheet.links,linkKey,pickedIds(model,true)]]){
      for(const k of keys){const item=pool.find(x=>ident(x)===k);if(item)selection.add(item.id)}
    }
  }
  inspectedTree=ids.length===1 && !otherIds.length && !(trackSelection && state.sheet?.modelId===model && selection.size===1)
    ? {kind:links?'relationship':'element',model,id} : null;
  renderSelection();
}

function openIds() { return openedViews.get(state.project?.id)??new Set(); }
function renderOpenViews() {
  const index=new Map(visibleSheets().filter(s=>!isCatalog(s)).map(s=>[s.id,s]));
  const rows=[];
  for(const id of openIds()) {
    const s=index.get(id);
    if(!s)continue;
    const row=html('div',null,{class:'view-row'});
    const activate=button(s.name,()=>{$('tree-search').value='';chooseSheet(s)},{'aria-current':String(state.sheet?.id===id),title:t('open.arg0.arg1', s.modelName, s.name)});
    const close=iconControl(button(null,()=>{
      openIds().delete(id);saveOpenViews();
      if(state.sheet?.id===id)chooseSheet(index.get([...openIds()].filter(k=>index.has(k)).at(-1)));
      else renderOpenViews();
    }),'close',t('close.view.arg0', s.name));
    row.append(activate,close);rows.push(row);
  }
  for(const panel of [...documentPanels.values()]){
    panel.box.hidden=panel.owner!==state.project?.id;
    if(panel.box.hidden)continue;
    const doc=spaceData().documents?.find(d=>d.id===panel.id);
    if(!doc){panel.close(false);continue}
    panel.heading.textContent=doc.title;
    const row=html('div',null,{class:'view-row'});
    row.append(button(doc.title,panel.activate,{title:doc.title}),iconControl(button(null,panel.close),'close',t('close')));
    rows.push(row);
  }
  $('open-views').replaceChildren(...(rows.length?rows:[html('p',t('choose.a.view.in.the.project.tree'),{class:'quiet'})]));
}
function saveOpenViews(){if(state.project)remember('views.'+state.project.id,JSON.stringify([...openIds()]))}
function revealTreeRow(row,scroll=true) {
  if(!row)return;
  for(let p=row.parentElement;p!==$('diagrams');p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
  if(scroll)row.scrollIntoView({block:'nearest',inline:'nearest'});
}
function clearFilterHiding(item){
  const search=$('tree-search');
  if(!trackSelection || !search.value || isAnnotation(item))return;
  const key=item.family?'data-concept':'data-relationship',value=item.family?item.concept:linkKey(item);
  const model=$('diagrams').querySelector('[data-model="'+CSS.escape(state.sheet.modelId)+'"]');
  if(!model?.querySelector('['+key+'="'+CSS.escape(value)+'"]'))search.value='';
}
function revealView(){
  revealTreeRow($('diagrams').querySelector('[data-view][aria-current=true]'));
}
function focusConcept(model,concept,viewId) {
  const candidates=modelViews(model).filter(s=>!isCatalog(s));
  const has=s=>s?.nodes.some(n=>n.concept===concept);
  const requested=candidates.find(s=>s.id===viewId);
  const owner=has(requested)?requested:state.sheet?.modelId===model && has(state.sheet)?state.sheet:candidates.find(has);
  if(!owner){treePicks={model,ids:[concept]};renderSelection();return}
  if(owner.id!==state.sheet?.id)chooseSheet(owner);
  jump(state.sheet.nodes.find(n=>n.concept===concept));
}
function* textAttributes(value) {
  if(typeof value==='string')yield value;
  else if(value && typeof value==='object')for(const field of Object.values(value))yield* textAttributes(field);
}
function findElements() {
  const views=visibleSheets(),models=new Map(views.map(s=>[s.modelId,s.modelName]));
  const query=input('query','', 'search');
  const scope=select([['',t('all.open.models')],...models],'','scope');
  const match=select([['contains',t('contains')],['exact',t('exact.text')]],'contains','match');
  const fields=select([['name',t('name')],['all',t('all.text.attributes')]],'name','fields');
  const results=html('div',null,{class:'search-results','aria-label':t('matching.elements')});
  let first;
  const focus=(s,n)=>{dialog.close();$('tree-search').value='';treePicks=null;focusConcept(s.modelId,n.concept,s.id)};
  const search=()=>{
    results.replaceChildren();first=null;
    const text=query.value.trim().toLocaleLowerCase(),seen=new Set();
    if(!text)return;
    for(const s of views) {
      if(scope.value && scope.value!==s.modelId)continue;
      for(const n of s.nodes) {
        const key=JSON.stringify([s.modelId,n.concept]);
        if(seen.has(key))continue;
        const values=fields.value==='name'?[n.name]:[familyLabel(n.family),notation(n.family),...textAttributes(n)];
        if(!values.some(v=>typeof v==='string' && (match.value==='exact'?v.toLocaleLowerCase()===text:v.toLocaleLowerCase().includes(text))))continue;
        seen.add(key);
        const select=()=>focus(s,n);first??=select;
        results.append(button((n.name||title(n.kind))+' · '+s.modelName+' / '+s.name,select));
      }
    }
    if(!first)results.append(html('p',t('no.matching.elements'),{class:'quiet'}));
  };
  for(const el of [query,scope,match,fields])el.oninput=search;
  const replacement=input('replacement','');
  const replace=button(t('replace.all.matches'),run(()=>{
    const needle=query.value;if(!needle)return;
    const escaped=Array.from(needle,c=>'\\^$.*+?()[]{}|'.includes(c)?'\\'+c:c).join('');
    const regex=new RegExp(match.value==='exact'?'^'+escaped+'$':escaped,'gi');
    const changedViews=[];let count=0;
    for(const source of views){
      if(scope.value && scope.value!==source.modelId)continue;
      const sheet=editableSheet(source);const before=count;
      const edit=(obj,key,limit)=>{
        if(typeof obj?.[key]!=='string')return;
        const value=obj[key].replace(regex,()=>replacement.value);
        if(value===obj[key])return;
        if(value.length>limit)throw new Error(t('replacement.exceeds.the.field.length'));
        obj[key]=value;count++;
      };
      for(const obj of [...sheet.nodes,...sheet.links]){
        edit(obj,'name',250);
        if(fields.value==='all'){
          edit(obj,'documentation',100000);edit(obj.details,'label',100000);
          for(const p of obj.details?.properties??[]){edit(p,'key',500);edit(p,'value',100000)}
        }
      }
      if(count>before){if(sheet.readOnly)throw new Error(t('a.matching.view.is.read.only'));changedViews.push(sheet)}
    }
    if(!count){notice(t('no.editable.text.matches'));return}
    if(!window.confirm(t('replace.0.matching.fields.in.1.views',count,changedViews.length)))return;
    captureDrafts(changedViews);state.sheet=changedViews.find(s=>s.id===state.sheet?.id)??state.sheet;dialog.close();render();
  }));
  showDialog(t('find.element'),[field(t('search.text'),query),field(t('match'),match),field(t('search.in'),fields),field(t('model'),scope),results,field(t('replace.with'),replacement),replace],
    ()=>{if(!first)throw new Error(t('enter.text.matching.a.model.element'));first()},t('open.first.match'));
  query.focus();
}
function mergeSelection(model,ids,preferred) {
  const sheets=modelViews(model);
  const order=[...new Set(ids)];
  if(order.length<2)return;
  const plan=mergeConcepts(sheets,order,preferred,(link,source,target,nodes)=>
    relationshipChoices(source,target,activeProfile(sheets[0]),nodes).some(([kind])=>kind===link.kind));
  const first=plan.flatMap(s=>s.nodes).find(n=>n.concept===order[0]);
  showDialog(t('merge.duplicate.elements'),[
    html('p',t('keep.arg0.and.merge.arg1.other.element.s.into.it', first.name, order.length-1))
  ],()=>{
    const expected=Object.fromEntries(state.sheets.filter(s=>s.modelId===model).map(s=>[s.id,s.revision]));
    captureDrafts(plan,null,expected);
    treePicks=null;
    const current=plan.find(s=>s.id===state.sheet?.id);
    if(current)state.sheet=editableSheet(current);
    focusConcept(model,order[0]);render();
  },t('merge'));
}
function treeMenu(event,id,path=[]){
  event.preventDefault();
  openTreeMenu(event,[...spaceMenu(id),contextAction(t('paste.occurrence'),run(()=>pasteNodes(clipboard,true,id)),!clipboard||state.busy||modelViews(id).some(v=>v.readOnly)),
    contextAction(t('paste.independent.clone'),run(()=>pasteNodes(clipboard,false,id)),!clipboard||state.busy||modelViews(id).some(v=>v.readOnly)),html('hr'),contextAction(t('action.new.folder'),()=>createFolder(id,null,[])),
    contextAction(t('new.view'),()=>namedDialog(t('new.view.label'),'',name=>newDiagram(name,id,path))),
    contextAction(t('model.properties'),()=>inspectTree({kind:'model',model:id})),contextAction(t('rename.model'),()=>renameModel(id)),contextAction(t('close.model.views'),()=>closeModelViews(id)),
    cleanupAction(id,'Entire model',()=>true),contextAction(t('menu.delete.model'),()=>deleteModel(id))]);
}
function markTreeSelection() {
  const tree=$('diagrams'), target=inspectedTree;
  tree.querySelector('[data-selected]')?.removeAttribute('data-selected');
  let key=target?.key;
  if(target?.kind==='project')key='project/'+target.project.id;
  if(target?.kind==='model')key=target.model;
  if(['document','file'].includes(target?.kind))key=target.kind+'/'+target.id;
  if(target?.kind==='folder')key=target.model+'/'+target.section+'/'+JSON.stringify(target.path);
  const row=key ? tree.querySelector('[data-tree-key="'+CSS.escape(key)+'"]')
    : !target && !selection.size && !treePicks?.ids.length ? tree.querySelector('[data-view][aria-current=true]') : null;
  row?.toggleAttribute('data-selected',true);
}
function inspectTree(target) {
  inspectedTree=target;
  treePicks=null;
  selection.clear();
  if(target.model)inspectedModel=target.model;
  for(const row of $('diagrams').querySelectorAll('[aria-pressed=true]'))row.setAttribute('aria-pressed','false');
  markTreeSelection();
  renderInspector();renderCanvas();updateToolbar();if(refreshAnalysis&&!refreshAnalysis())refreshAnalysis=null;
}

function treeNameField(value,rename,readOnly=false,limit=250,allowEmpty=false) {
  const control=input('name',value);
  control.maxLength=limit;
  control.disabled=readOnly;
  control.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();control.blur()}};
  control.onchange=run(async()=>{
    const next=control.value.trim();
    if(next===value || (!allowEmpty && !next)){control.value=value;return}
    control.disabled=true;
    try {await rename(next);value=next}
    finally {control.value=value;control.disabled=readOnly}
  });
  return field(t('name'),control);
}

async function setDocumentName(projectId,document,name) {
  const path='documents/'+projectId;
  const entry=await library(path);
  const current=entry.data.documents.find(d=>d.id===document.id);
  if(!current || current.title!==document.title)throw new Error(t('document.changed.reload.the.project.before.renaming'));
  current.title=name;
  if(current.section===sections[2] && current.status==='Active' && current.revisions?.length)current.status='Draft';
  const saved=await library(path,{revision:entry.revision,data:entry.data});
  documentsByProject.set(projectId,saved.data.documents);
  if(state.project?.id===projectId){renderDiagramList();renderInspector()}
}

function treeOccurrences(sheet,target) {
  return target.kind==='relationship'?sheet.links.filter(l=>linkKey(l)===target.id):sheet.nodes.filter(n=>n.concept===target.id);
}
function renameTreeOccurrences(target,name,field='name') {
  const owners=visibleSheets().filter(sheet=>treeOccurrences(sheet,target).length);
  if(owners.some(sheet=>sheet.readOnly))throw new Error(t('this.model.is.read.only'));
  const views=owners.map(draftTarget);
  for(const sheet of views)for(const item of treeOccurrences(sheet,target))item[field]=name;
  captureDrafts(views,field+':'+target.id);
}

function renderTreeData(target,area) {
  const {kind,model,id}=target;
  const views=model?modelViews(model):[];
  const readonly=views.some(s=>s.readOnly);
  if(kind==='model'){modelInspector(model);return}
  if(kind==='section'){area.replaceChildren(html('h3',target.name));return}
  let nameField,action;
  if(kind==='project'){
    nameField=treeNameField(target.project.name,name=>setProjectName(target.project,name));
    const p=target.project,description=html('textarea',p.description??'',{rows:3,maxlength:100000});
    description.oninput=()=>setProjectProperties(p,p.name,description.value);
    action=html('div',null,{class:'project-fields'});action.append(field(t('description'),description),fileNameField(p.id));
  }else if(kind==='file'){
    const f=spaceData().attachments.find(x=>x.id===id);
    if(f){nameField=treeNameField(f.title,name=>{f.title=name;metadataChanged();render()});action=button(t('open'),run(()=>openAttachment(f)))}
  }else if(kind==='document'){
    const projectId=state.project.id;
    const doc=documentsByProject.get(projectId)?.find(d=>d.id===id);
    if(doc){
      nameField=treeNameField(doc.title,name=>setDocumentName(projectId,doc,name));
      action=button(t('open.document'),run(()=>openSpaceDocument(doc)));
    }
  }else if(kind==='folder'){
    nameField=treeNameField(target.path.at(-1),name=>{
      const path=[...target.path.slice(0,-1),name];
      editFolder(model,target.section,target.path,path);
      target.path=path;
      renderInspector();
    },readonly);
  }else{
    const owner=views.find(s=>treeOccurrences(s,target).length);
    if(owner && kind==='element'){
      action=changeTypeButton(treeOccurrences(owner,target)[0],model);
      action.disabled=readonly;
    }
    if(owner)nameField=treeNameField(treeOccurrences(owner,target)[0].name,name=>{
      renameTreeOccurrences(target,name);
      renderSelection();
    },readonly,100000,true);
  }
  area.replaceChildren(html('h3',kind.charAt(0).toUpperCase()+kind.slice(1)),...(nameField?[nameField]:[]),...(action?[action]:[]));
}

function activeProfile(sheet=state.sheet) {
  return profileFor(state.catalog,sheet?.archimateVersion ?? state.catalog.defaultVersion);
}

function convertWithReview(sheets, version, apply, exporting=false) {
  const required=migrationChoices(sheets,state.catalog,version);
  const controls=[], selections=new Map();
  for(const [id,{node,options}] of required) {
    const control=select([['',t('choose.a.type')],...options.map(k=>[k,title(k)])],'','type-'+id);
    control.required=true;
    controls.push(field(node.name+' ('+title(node.kind)+')',control));
    selections.set(id,control);
  }
  const destination=select([['current',t('update.this.model')],['copy',t('create.an.independent.model')]],'current','conversion-target');
  const convert=async()=>{
    const plan=convertProfile(sheets,state.catalog,version,new Map([...selections].map(([id,c])=>[id,c.value])));
    if(destination.value==='copy'){
      const name=sheets[0].modelName+' (ArchiMate '+version+')';
      for(const view of plan)view.modelName=name;
      const model={format:'archi-sirius-model',version:1,models:await archive('pack',plan)};
      return importModel(new File([JSON.stringify(model)],filename(name)+'.archisirius'),'model');
    }
    return apply(plan);
  };
  if(!sheets.some(s=>s.nodes.length) || exporting && !controls.length) return convert();
  showDialog(exporting?t('export.as.archimate.arg0', version):t('change.archimate.version'),
    [html('p',exporting?t('choose.how.each.element.will.appear.in.the.exchange.file'):
      t('convert.every.view.in.this.model.to.archimate.arg0.existing', version)),...(exporting?[]:[field(t('destination'),destination)]),...controls],
    convert,exporting?t('export'):t('convert.model'));
}

function modelInspector(id){
  inspectedModel=id;updateToolbar();
  const sheets=visibleSheets().filter(s=>s.modelId===id);
  if(!sheets.length){$('inspector').replaceChildren();return}
  const first=sheets.find(s=>!isCatalog(s))??sheets[0],notes=html('textarea',first.details?.modelDescription??'',{maxlength:100000});
  notes.disabled=first.readOnly;
  notes.oninput=()=>{const views=sheets.map(s=>draftTarget(visibleSheets().find(v=>v.id===s.id)));
    for(const view of views)view.details={...view.details,modelDescription:notes.value};
    captureDrafts(views,'model-description:'+id)};
  $('visual-properties').replaceChildren(html('p',t('select.a.view.element.or.relationship.to.edit.its.visual'),{class:'quiet'}));
  $('inspector').replaceChildren(html('h3',t('space.space')),treeNameField(first.modelName,name=>setModelName(id,name),sheets.some(s=>s.readOnly)),fileNameField(state.project.id,id),html('p',sheets.map(s=>recall('path.'+s.id)).find(Boolean)??t('stored.in.the.sirius.project')),field(t('model.description'),notes));
}
function paletteItem(kind, family, label, handler, className) {
  const item = button(null, handler, { class: className, title: label });
  const [fill, border] = tone(family,kind);
  item.style.setProperty('--item-fill', fill);
  item.style.setProperty('--item-border', border);
  item.append(glyph(kind, family), html('span', label));
  return item;
}
const paletteSections = new Map();
function expansionFor(profile, mode, groups) {
  const key='palette-sections.'+(mode==='archimate' ? profile.version+'.' : '')+mode;
  if(!paletteSections.has(key)){
    let saved;
    try { saved=JSON.parse(recall(key)); } catch {}
    paletteSections.set(key,new Set(Array.isArray(saved)?saved:groups.length===1?[groups[0].key]:[]));
  }
  return {expanded:paletteSections.get(key),save:()=>remember(key,JSON.stringify([...paletteSections.get(key)]))};
}
const eventPhases = {
  StartEvent: 'Start',
  IntermediateCatchEvent: 'Intermediate catch',
  IntermediateThrowEvent: 'Intermediate throw',
  BoundaryEvent: 'Boundary',
  EndEvent: 'End'
};

function renderTypeList(list,mode,query,expandedPhases,createItem,profile=activeProfile(), scope=null) {
  const groups=profile.groups.filter(group=>(group.key==='annotation'?'annotation':notation(group.key))===mode);
  const visible = [];
  const {expanded,save}=expandedPhases ?? expansionFor(profile,mode,groups);
  function bindSection(details,key){
    details.open=!!query || expanded.has(key);
    details.ontoggle=()=>{
      if(query || !details.isConnected || details.open===expanded.has(key))return;
      if(details.open)expanded.add(key);else expanded.delete(key);
      save();
    };
  }
  for (const group of groups) {
    if(scope !== null && (group.key === 'annotation') !== scope) continue;
    const matches = group.types.filter(kind => title(kind).toLowerCase().includes(query) || kind.toLowerCase().includes(query) || kind.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().includes(query));
    if (!matches.length) continue;
    const details = html('details');
    bindSection(details,group.key);
    const label = mode === 'archimate' && profile.version === '4' ? displayLabel(group.name.split(' · ')[1]) : displayLabel(familyLabel(group.key));
    const summary=html('summary',label);
    summary.prepend(paletteGroupGlyph(group.key));
    details.append(summary);
    const phaseSections = new Map();
    for (const kind of matches) {
      let section = details;
      const phase = group.key === 'event' ? eventSpec(kind)?.phase : null;
      if (phase) {
        if (!phaseSections.has(phase)) {
          const wrapper = html('details', null, { class: 'event-phase' });
          bindSection(wrapper,phase);
          const heading = html('summary', displayLabel(eventPhases[phase]));
          heading.prepend(paletteGroupGlyph(group.key,phase));
          wrapper.append(heading);
          details.append(wrapper);
          phaseSections.set(phase, wrapper);
        }
        section = phaseSections.get(phase);
      }
      section.append(createItem(kind,group.key));
    }
    visible.push(details);
  }
  list.replaceChildren(...(visible.length ? visible : [html('p', t('no.matches'), {class:'quiet'})]));
}

const paletteOffsets=new Map();
function renderPalette() {
  if(!state.catalog)return;
  const list=$('palette-list'),profile=activeProfile(),search=$('palette-search').value.toLowerCase().trim();
  const location=state.palette+(state.palette==='archimate'?'/'+profile.version:'')+(search?'/search':'');
  if(list.dataset.location)paletteOffsets.set(list.dataset.location,list.scrollTop);
  list.dataset.location=location;
  renderTypeList(list,state.palette,search,null,(kind,family)=>{
    const item = paletteItem(kind, family, title(kind), () => chooseTool(kind,family), 'palette-item');
    item.dataset.kind=kind;
    item.dataset.family=family;
    item.setAttribute('aria-pressed',String(state.tool?.kind===kind && state.tool?.family===family));
    item.disabled = !canEdit();
    item.draggable = canEdit();
    item.ondragstart = event => {
      event.dataTransfer.setData('application/x-archisirius-element', JSON.stringify({ kind, family }));
      event.dataTransfer.effectAllowed = 'copy';
    };
    return item;
  });
  list.scrollTop=paletteOffsets.get(location)??0;
}

$('palette-search').oninput = renderPalette;
$('palette-tabs').onclick = event => {
  const mode=event.target.closest('button[data-mode]')?.dataset.mode;
  if(!mode)return;
  state.palette=mode;
  for (const tab of $('palette-tabs').querySelectorAll('button')) tab.setAttribute('aria-pressed', tab.dataset.mode === state.palette);
  renderPalette();
};

function jump(node) {
  inspectedTree=null;
  treePicks=null;
  selection.clear();
  selection.add(node.id);
  const visible=clearCanvasWidth();
  state.camera.x = node.x + node.width / 2 - (visible.left+visible.width/2) / state.camera.zoom;
  state.camera.y = node.y + node.height / 2 - canvas.clientHeight / (2 * state.camera.zoom);
  renderSelection();
}
function renderNavigator() {
  const container = $('navigator-list');
  if (!state.sheet?.nodes.length) {
    container.replaceChildren(html('p', t('diagram.elements.will.appear.here'), { class: 'quiet' }));
    return;
  }
  const query = $('navigator-search').value.trim().toLowerCase();
  const seen = new Set();
  const groups = [];
  for (const [mode, family] of [['ArchiMate', 'archimate'], ['BPMN', 'bpmn'], ['Sequence', 'sequence'], ['Primitives', 'free']]) {
    const section = html('details', null, { open: '' });
    section.append(html('summary', displayLabel(mode)));
    const nodes = state.sheet.nodes.filter(node => notation(node.family) === family);
    const children = new Map();
    for (const node of nodes) {
      if (!children.has(node.parent)) children.set(node.parent, []);
      children.get(node.parent).push(node);
    }
    const ids = new Set(nodes.map(node => node.id));
    const pending = nodes.filter(node => !ids.has(node.parent)).reverse().map(node => ({ node, depth: 0 }));
    while (pending.length) {
      const { node, depth } = pending.pop();
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      const name = caption(node) || title(node.kind);
      if (!query || (name + ' ' + node.name + ' ' + title(node.kind)).toLowerCase().includes(query)) {
        const row = paletteItem(node.kind, node.family, name, () => jump(node), 'nav-row');
        row.style.paddingLeft = Math.min(50, 6 + depth * 13) + 'px';
        row.setAttribute('aria-current', String(selection.has(node.id)));
        section.append(row);
      }
      pending.push(...[...(children.get(node.id) ?? [])].reverse().map(item => ({ node: item, depth: depth + 1 })));
    }
    if (section.children.length > 1) groups.push(section);
  }
  const byId = new Map(state.sheet.nodes.map(node => [node.id, node]));
  const links = html('details', null, { open: '' });
  links.append(html('summary', t('relationships')));
  for (const link of state.sheet.links) {
    const source = byId.get(link.source)?.name;
    const target = byId.get(link.target)?.name;
    const label = (caption(link) || title(link.kind)) + ' · ' + source + ' → ' + target;
    if (query && !label.toLowerCase().includes(query)) continue;
    links.append(button(label, () => {
      selection.clear();
      selection.add(link.id);
      renderSelection();
    }, { class: 'nav-row', title: label, 'aria-current': String(selection.has(link.id)) }));
  }
  if (links.children.length > 1) groups.push(links);
  container.replaceChildren(...(groups.length ? groups : [html('p', t('no.matches'), { class: 'quiet' })]));
}
$('navigator-search').oninput = renderNavigator;

const colorPalette = ['#ffeb72', '#f9d28a', '#a9def4', '#9bd9dc', '#bce89e', '#82dec4', '#ded0fb', '#f8c5c8', '#dae5ef', '#ffffff', '#19324f', '#333333'];
// Keep each hue in one column, increasing contrast down the palette.
const shades=[0,.14,.43].flatMap(depth=>colorPalette.map(hex=>{
  const components=hex.slice(1).match(/../g).map(part=>parseInt(part,16));
  const light=Math.max(...components);
  return '#'+components.map(c=>Math.max(0,Math.round((c-(light-c)*depth*2.7)*(1-depth))).toString(16).padStart(2,'0')).join('');
}));
function colorField(key, value, defaultColor, onColor) {
  const label=t(key);
  const root = html('div', null, { class: 'form-field' });
  const ramp = html('div', null, { class: 'color-ramp' });
  const custom = input('custom-color', value ?? defaultColor, 'color');
  custom.title=t('choose.a.custom.arg0', label.toLowerCase());
  custom.setAttribute('aria-label', t('arg0.custom.color', label));
  const set = color => {
    onColor(color);
    custom.value = color ?? defaultColor;
    for (const item of ramp.children) item.setAttribute('aria-pressed', String(item.dataset.color === custom.value));
  };
  for (const color of shades) {
    const swatch = button('', () => set(color), { 'aria-label': label + ' ' + color, 'aria-pressed': String(color === custom.value), 'data-color': color });
    swatch.style.setProperty('--swatch', color);
    ramp.append(swatch);
  }
  custom.oninput = () => set(custom.value);
  const row = html('div', null, { class: 'color-field' });
  row.append(custom, button('', () => set(null),{class:'reset-color','aria-label':t('reset.arg0.to.default', label.toLowerCase())}));
  const historyKey='colors.'+english(key);
  let recent=JSON.parse(recall(historyKey)??'[]');
  const slots=html('div',null,{class:'recent-colors',role:'group','aria-label':t('recent.custom.colors')});
  function paint(){
    slots.replaceChildren();
    for(let i=0;i<9;i++){
      const color=recent[i],slot=button('',()=>set(color),{'aria-label':color?t('use.arg0', color):t('empty.custom.color.slot')});
      slot.disabled=!color;
      if(color)slot.style.backgroundColor=color;
      slots.append(slot);
    }
  }
  custom.onchange=()=>{
    recent=[custom.value,...recent.filter(c=>c!==custom.value)].slice(0,9);
    remember(historyKey,JSON.stringify(recent));set(custom.value);paint();
  };
  paint();row.append(slots);
  root.append(html('span', label), ramp, row);
  return root;
}
function propertiesEditor(object, update) {
  const root = html('div', null, { class: 'property-list' });
  root.append(html('h2', t('custom.properties')));
  const list = html('div', null, { class: 'property-list' });
  const add = button(t('property'), () => {
    if (!canEdit()) return;
    addRow({ key: '', value: '' }, list.children.length);
    list.lastElementChild?.querySelector('input')?.focus();
  });
  const collect = key => {
    object.details = { ...object.details, properties: [...list.children].map(line => ({
      key: line.querySelector('input').value, value: line.querySelector('textarea').value
    })).filter(item => item.key || item.value) };
    update(key);
  };
  function addRow(entry, i) {
    const row = html('div', null, { class: 'property-line' });
    const key = input('property-key', entry.key);
    key.placeholder = t('key');key.title=t('edit.property.key');
    key.maxLength = 500;
    key.setAttribute('aria-label', t('property.key'));
    const value = html('textarea', entry.value, { name: 'property-value', placeholder: t('value'), 'aria-label': t('property.value') });
    key.oninput = value.oninput = () => collect('properties:' + i);
    row.append(key, value, button('×', () => { row.remove(); collect(null); }, { 'aria-label': t('delete.property') }));
    list.append(row);
  }
  for (const [i, property] of (object.details?.properties ?? []).entries()) addRow(property, i);
  root.append(list, add);
  return root;
}

function changeTypeButton(node,model){
  return button(t('change.element.type'),()=>{
    let mode=node.family==='annotation'?'annotation':notation(node.family),choice=null;
    const tabs=$('palette-tabs').cloneNode(true);
    tabs.removeAttribute('id');
    const search=input('type-search','','search');
    search.placeholder=t('find.element.type');
    search.setAttribute('aria-label',t('find.element.type'));
    const list=html('div',null,{class:'palette-list type-picker-list'});
    const phases={expanded:new Set([node.family]),save:()=>{}};
    const currentPhase=eventSpec(node.kind)?.phase;
    if(currentPhase)phases.expanded.add(currentPhase);

    function refresh(){
      choice=null;
      $('dialog-confirm').disabled=true;
      for(const tab of tabs.querySelectorAll('button')){
        tab.type='button';
        tab.setAttribute('aria-pressed',String(tab.dataset.mode===mode));
      }
      renderTypeList(list,mode,search.value.trim().toLowerCase(),phases,(kind,family)=>{
        const current=kind===node.kind && family===node.family;
        const item=paletteItem(kind,family,title(kind),()=>{
          list.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
          item.setAttribute('aria-pressed','true');
          choice={kind,family};
          $('dialog-confirm').disabled=current;
        },'palette-item');
        item.setAttribute('aria-pressed',String(current));
        return item;
      },activeProfile(state.sheet??modelViews(model)[0]),isAnnotation(node));
    }
    tabs.onclick=e=>{
      const tab=e.target.closest('[data-mode]');if(!tab||tab.dataset.mode===mode)return;
      mode=tab.dataset.mode;list.scrollTop=0;refresh();
    };
    search.oninput=refresh;
    showDialog(t('dialog.change.type'),[tabs,search,list],()=>{
      if(choice)changeEntityType(model,node,choice);
    },t('change.type'));
    refresh();
    list.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest'});
  },{title:t('change.element.type.arg0', title(node.kind))});
}

function changeEntityType(model,node,{kind,family}) {
  if(kind===node.kind && family===node.family)return;
  const changes = [];
  let converted = 0;
  const owners=modelViews(model).filter(s=>s.nodes.some(n=>n.concept===node.concept));
  if(owners.some(s=>s.readOnly))throw new Error(t('this.model.is.read.only'));
  for (const source of owners) {
    const sheet = draftTarget(source);
    const affected = new Set(sheet.nodes.filter(item => item.concept === node.concept).map(item => item.id));
    for (const current of sheet.nodes.filter(item => affected.has(item.id))) {
      current.kind = kind;
      current.family = family;
      current.presentation = '';
      current.style = {...current.style,fill:null};
      if(current.details?.properties?.some(p=>p.key==='drawio.style')) {
        current.details.properties=current.details.properties.map(p=>p.key==='drawio.style'?{...p,key:'drawio.originalStyle'}:p);
      }
      if(!['archimate','free'].includes(notation(family)) && !sheet.nodes.some(child=>child.parent===current.id))Object.assign(current,measure(family,kind));
      expandContainers(sheet,current.id);
    }
    const endpoints = new Map(sheet.nodes.map(item => [item.id, item]));
    for (const link of sheet.links.filter(link => affected.has(link.source) || affected.has(link.target))) {
      const compatible = compatibleType(link.kind, relationshipChoices(endpoints.get(link.source), endpoints.get(link.target), activeProfile(sheet), sheet.nodes));
      if (compatible && compatible !== link.kind) {
        link.kind = compatible;
        converted++;
      }
    }
    changes.push(sheet);
  }
  storeViews(changes);
  if (converted) notice(t('converted.relationships.arg0', converted));
}

function renderInspector() {
  const area = $('inspector'), visual=$('visual-properties');
  const scrollTop=visual.scrollTop;
  if(inspectedTree || !state.sheet)visual.replaceChildren(html('p',t('select.a.view.element.or.relationship.to.edit.its.visual'),{class:'quiet'}));
  if(inspectedTree){renderTreeData(inspectedTree,area);const id=inspectedTree.id??inspectedTree.project?.id??(inspectedTree.kind==='model'?inspectedTree.model:null);if(id)area.append(nodeAssessment(id));return}
  const node = state.sheet?.nodes.find(item => selection.has(item.id));
  const link = state.sheet?.links.find(item => selection.has(item.id));
  if(!state.sheet){area.replaceChildren(html('p',t('open.a.diagram'),{class:'quiet'}));return}
  const selected=[...selection].map(entity).filter(Boolean);
  const selectedLinks=selected.filter(item=>!item.family);
  const object = node ?? link ?? state.sheet;
  const looks=html('form');looks.onsubmit=e=>e.preventDefault();
  const form = html('form');
  form.onsubmit = event => event.preventDefault();
  const name = input('name', object.name);
  name.maxLength = node || link ? 100000 : 250;
  if (link) name.placeholder = t('enter.the.relationship.label');
  const notes = html('textarea', object.documentation, { name: 'documentation', maxlength: '100000' });
  const update = (key = null) => {
    changed(key ? object.id + ':' + key : null);
    renderCanvas();
    renderNavigator();
    renderDiagramList();renderOpenViews();
    $('active-title').textContent = state.sheet.name;
  };
  name.oninput = () => {
    if (!canEdit() || (object === state.sheet && !name.value.trim())) return;
    if((node||link)&&!isAnnotation(object)){
      renameTreeOccurrences({kind:node?'element':'relationship',id:node?node.concept:linkKey(link)},name.value);
      renderCanvas();renderNavigator();renderDiagramList();return;
    }
    object.name=name.value;
    update('name');
  };
  notes.oninput = () => {
    if (!canEdit()) return;
    if((node||link)&&!isAnnotation(object)){
      renameTreeOccurrences({kind:node?'element':'relationship',id:node?node.concept:linkKey(link)},notes.value,'documentation');
      return;
    }
    object.documentation=notes.value;
    changed(object.id + ':documentation');
  };
  form.append(field(link ? t('relationship.name') : t('name'), name));
  if (node || link) {
    const label = html('textarea', object.details?.label ?? '', { name: 'display-label', maxlength: '100000',
      placeholder: t('optional.display.text.for.this.view') });
    label.oninput = () => {
      if (!canEdit()) return;
      for(const item of selected)item.details={...item.details,label:label.value};
      update('label');
    };
    label.rows=2;looks.append(field(t('label'), label));
  }
  const description=field(t('description'), notes);
  form.append(description);
  if (object === state.sheet) looks.append(viewSettings(state.sheet));
  if(node?.family==='erd')form.append(entityFields(node,patch=>editSemanticAttributes(node,patch)));
  if(link?.kind==='EntityRelationship')form.append(cardinalities(link,patch=>editSemanticAttributes(link,patch)));
  if(node?.family==='markdown'){
    const doc=spaceData().documents?.find(d=>d.id===node.concept);
    if(doc){
      const blocks=markdownBlocks(doc.body),block=select([['',t('space.whole.doc')],...blocks.map(b=>[b.id,b.name])],node.details?.attributes?.blockId??'','markdown-block');
      block.onchange=()=>{node.details={...node.details,attributes:{...node.details?.attributes,blockId:block.value}};changed();renderCanvas()};
      looks.append(field(t('space.insert.block'),block));
    }
    if(doc)form.append(button(t('open.document'),run(()=>openSpaceDocument(doc,node))));
    const modes=html('div',null,{class:'symbol-toggle'});
    for(const mode of ['classic','symbol'])modes.append(button(t(mode==='symbol'?'symbol':'block'),()=>{node.presentation=mode;changed();renderSelection()},{'aria-pressed':String((node.presentation||'classic')===mode)}));
    looks.append(modes);
  }
  if (node || link) form.prepend(html('div', title(object.kind), { class: 'quiet' }));
  if (node) {
    form.append(changeTypeButton(node,state.sheet.modelId));
    const archimate=selected.filter(n=>n.family && notation(n.family)==='archimate');
    if(archimate.length) {
      const modes=html('div',null,{class:'symbol-toggle',role:'group','aria-label':t('symbol')});
      for(const [value,text] of [['classic',t('block')],['symbol',t('symbol')]]){
        const control=button(text,()=>{
          for(const n of archimate)n.presentation=value;
          update();renderInspector();
        },{'aria-pressed':String(archimate.every(n=>(n.presentation||state.sheet.appearance.mode)===value))});
        modes.append(control);
      }
      looks.append(modes);
    }
  }
  if(node || link){
    const style={...node?.style,...Object.fromEntries(Object.entries(object.details?.text??{}).filter(([,v])=>v!=null))};
    const set = (key, value) => {
      if (!canEdit()) return;
      for(const item of selected){
        if(item.family && ['fill','horizontal','vertical'].includes(key)){
          if(item.family)item.style={...item.style,[key]:value};
        }else item.details={...item.details,text:{...item.details?.text,[key]:value}};
      }
      update();
    };
    const font = select([['system', t('system.font')], ['sans', t('arial')], ['serif', t('georgia')], ['mono', t('monospace')]], style.font ?? 'system', 'font');
    const nativeFont=window.webkit?.messageHandlers?.chooseFont;
    if(style.font && !Array.from(font.options).some(o=>o.value===style.font))font.add(new Option(style.font,style.font,true,true));
    if(nativeFont)font.add(new Option(t('choose.font'),'@choose'));
    font.onchange = run(async()=>{
      if(font.value!=='@choose'){set('font',font.value);return}
      font.value=style.font??'system';
      const result=await nativeFont.postMessage({family:font.value,size:String(style.size??13),bold:String(!!style.bold),italic:String(!!style.italic)});
      if(result && canEdit()){
        for(const item of selected)item.details={...item.details,text:{...item.details?.text,...result}};
        update();renderInspector();
      }
    });
    const size = input('font-size', style.size ?? 13, 'number');
    Object.assign(size, { min: '8', max: '64', step: '1', required: true });
    size.oninput = () => { if (size.checkValidity()) set('size', size.valueAsNumber); };
    const alignment=(label,key,values,initial)=>{
      const buttons=values.map(([value,title])=>iconControl(button(null,()=>{
        set(key,value);
        buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(values[i][0]===value)));
      },{'aria-pressed':String(value===initial)}),value,title));
      const row=html('div',null,{class:'format-buttons symbol-toggle',role:'group','aria-label':label});row.append(...buttons);return row;
    };
    const fontRow=html('div',null,{class:'font-row'});
    size.title=t('font.size');size.setAttribute('aria-label',t('size'));
    fontRow.append(field(t('font'),font),size);
    const styles=Object.entries({bold:'Bold',italic:'Italic',underline:'Underline',strike:'Strikethrough'}).map(([key,label])=>{
      const b=iconControl(button(null,()=>{
        const on=b.getAttribute('aria-pressed')!=='true';
        b.setAttribute('aria-pressed',String(on));set(key,on);
      },{'aria-pressed':String(!!style[key])}),key,displayLabel(label));
      return b;
    });
    let alignmentRow;
    if(node){
      const pair=document.createDocumentFragment();
      pair.append(alignment(t('vertical'),'vertical',[['top',t('align.top')],['middle',t('center.vertically')],['bottom',t('align.bottom')]],style.vertical??'middle'),
        alignment(t('horizontal'),'horizontal',[['left',t('align.left')],['center',t('center.horizontally')],['right',t('align.right')]],style.horizontal??'center'));
      alignmentRow=pair;
      looks.append(colorField('fill',style.fill,tone(node.family,node.kind)[0],value=>set('fill',value)));
    }
    if(!alignmentRow)alignmentRow=alignment(t('horizontal'),'horizontal',[['left',t('align.left')],['center',t('center.horizontally')],['right',t('align.right')]],style.horizontal??'center');
    const styleGroup=html('div',null,{class:'format-buttons symbol-toggle',role:'group','aria-label':t('font.style')});
    styleGroup.append(...styles);fontRow.append(styleGroup);
    const pool=['Pool','Lane'].includes(node?.kind);
    const direction=alignment(t('text.direction'),'orientation',[['vertical',t('vertical.text')],['horizontal',t('horizontal.text')]],style.orientation??(pool?'vertical':'horizontal'));
    const typography=html('fieldset',null,{class:'typography'});
    const alignRow=html('div',null,{class:'align-controls'});
    if(alignmentRow)alignRow.append(alignmentRow);alignRow.append(direction);
    typography.append(html('legend',t('font')),fontRow,alignRow);
    looks.firstElementChild.after(typography);
    looks.append(colorField('text.color',style.ink,'#19324f',value=>set('ink',value)),
      colorField('text.background',style.background,'#ffffff',value=>set('background',value)));
  }
  const labelKind=externalLabelKind(node);
  if(link || labelKind){
    const items=selected.filter(n=>link?!n.family:externalLabelKind(n));
    const placement=object.details?.text?.placement??{};
    const apply=patch=>{
      for(const n of items){
        const text=n.details?.text??{};
        n.details={...n.details,text:{...text,placement:{...text.placement,...patch}}};
      }
      update();
    };
    if(labelKind){
      const sides=['auto','top','bottom','left','right'];
      if(labelKind==='optional')sides.unshift('internal');
      const side=select(sides.map(s=>[s,t('label.side.'+s)]),placement.side??sides[0],'label-side');
      side.onchange=()=>apply({side:side.value,dx:null,dy:null});
      looks.append(field(t('label.placement'),side));
    }
    const width=input('label-width',placement.width??'','number');
    Object.assign(width,{min:'16',max:'4096',placeholder:t('label.side.auto')});
    width.onchange=()=>{if(width.checkValidity())apply({width:width.value?width.valueAsNumber:null})};
    looks.append(field(t('label.wrap.width'),width),button(t('label.reset.position'),()=>{
      for(const n of items){
        const text=n.details?.text??{};
        n.details={...n.details,text:{...text,position:null,placement:{width:text.placement?.width??null,side:text.placement?.side==='internal'?'internal':externalLabelKind(n)==='optional' && text.placement?.side?'auto':null}}};
      }
      update();renderInspector();
    }));
  }
  const setPaint=(items,key,value)=>{
    for(const item of items)item.details={...item.details,line:{...item.details?.line,[key]:value}};
    update(key);
  };
  if (node || link) {
    const alpha=input('opacity',Math.round((object.details?.line?.opacity??1)*100),'range');
    Object.assign(alpha,{min:'0',max:'100',step:'1'});
    const output=html('output',alpha.value+'%');
    alpha.oninput=()=>{output.textContent=alpha.value+'%';setPaint(selected,'opacity',alpha.valueAsNumber/100)};
    const row=html('div',null,{class:'opacity-row'});row.append(field(t('opacity'),alpha),output);looks.append(row);
  }
  if (node) {
    const nodes=selected.filter(item=>item.family);
    const line=node.details?.line??{};
    const width=input('outline-width',line.width??1.45,'number');
    Object.assign(width,{min:'.5',max:'12',step:'any',required:true});
    width.oninput=()=>{if(width.checkValidity())setPaint(nodes,'width',width.valueAsNumber)};
    looks.append(colorField('outline.color',line.color,tone(node.family,node.kind)[1],color=>setPaint(nodes,'color',color)),field(t('outline.width'),width));
  }
  if (link) {
    const line=link.details?.line??{};
    const setLine=(key,value)=>{for(const item of selectedLinks)item.details={...item.details,line:{...item.details?.line,[key]:value}};update()};
    const width=input('line-width',line.width??2,'number');Object.assign(width,{min:'0.5',max:'12',step:'any',required:true});
    width.oninput=()=>{if(width.checkValidity())setLine('width',width.valueAsNumber)};
    const pattern=html('div',null,{class:'symbol-toggle line-pattern',role:'group','aria-label':t('line.style')});
    for(const key of ['', 'solid', 'dashed', 'dotted']){
      const control=button(null,()=>{
        setLine('pattern',key||null);
        for(const option of pattern.children)option.setAttribute('aria-pressed',String(option.dataset.pattern===key));
      },{'data-pattern':key,'aria-pressed':String(selectedLinks.every(l=>(l.details?.line?.pattern??'')===key))});
      pattern.append(iconControl(control,'line-'+(key||'default'),t(key||'default')));
    }
    looks.append(colorField('line.color',line.color,'#4c6481',v=>setLine('color',v)));
    const pos=input('position',Math.round((link.details?.text?.position??.5)*100),'range');
    pos.oninput=()=>{for(const item of selectedLinks)item.details={...item.details,text:{...item.details?.text,position:Number(pos.value)/100}};update('position')};
    const row=html('div',null,{class:'connector-metrics'});
    row.append(field(t('line.width'),width),field(t('label.position.along.connector'),pos));
    looks.firstElementChild.after(pattern,row);
    const source = entity(link.source);
    const target = entity(link.target);
    const choices = relationshipChoices(source, target, activeProfile(), state.sheet.nodes).filter(([, , mode]) => mode !== 'derived');
    if (!choices.some(([kind]) => kind === link.kind)) choices.unshift([link.kind, title(link.kind)]);
    const kind = select(choices, link.kind, 'relation-kind');
    kind.onchange = () => { link.kind = kind.value; update(); };
    form.prepend(field(t('relationship.type'), kind));
    form.append(html('div', [caption(source) || title(source?.kind), caption(target) || title(target?.kind)].join(' → '), { class: 'quiet' }));
    if (selectedLinks.some(l=>l.route)) looks.append(button(t('clear.all.bends'), () => resetRoutes()),
      button(t('reset.entire.route'), () => { for(const item of selectedLinks)item.route=null; update(); renderInspector(); }));
  }
  if (node || link) description.after(propertiesEditor(object, key => {
    if (node) for (const occurrence of state.sheet.nodes) if (occurrence.concept === node.concept && occurrence !== node) {
      occurrence.details = { ...occurrence.details, properties: structuredClone(node.details.properties) };
    }
    update(key);
  }));
  if(!isAnnotation(object))form.append(nodeAssessment(node?.concept??(link?linkKey(link):object.id)));
  for (const control of [...form.elements,...looks.elements]) if(!canEdit())control.disabled=true;
  visual.replaceChildren(looks);
  visual.scrollTop=scrollTop;
  area.replaceChildren(selected.length>1?html('p',t('selected.objects.arg0', selected.length),{class:'quiet'}):form);
}
function updateToolbar() {
  const edit = canEdit();
  const node = state.sheet?.nodes.find(item => selection.has(item.id));
  const selected = selection.size;
  $('connect').disabled = !edit;
  $('remove').disabled = !edit || !selected;
  $('copy').disabled = !selected && !treePicks?.ids?.length;
  $('paste').disabled = !edit && inspectedTree?.kind!=='model';

  $('note').disabled=!edit; $('fit-width').disabled=$('fit').disabled = !state.sheet;
  $('export-png').disabled = !state.sheet?.nodes.length || state.busy;
  $('save-model').disabled = (!state.sheet && !modelViews(inspectedModel).length) || state.busy;
  $('group').disabled = !edit || state.sheet.nodes.filter(item => selection.has(item.id)).length < 2;
  $('new-diagram').disabled = state.busy;
  $('projects').disabled = state.busy || !state.projects.length;
  $('new-project').disabled = state.busy;
  $('examples').disabled = $('xml-file').disabled = $('model-file').disabled = state.busy;
  const palette=$('palette-list'), previous=palette.querySelector('[aria-pressed=true]');
  const current=state.tool?.kind ? palette.querySelector('[data-kind="'+CSS.escape(state.tool.kind)+'"][data-family="'+CSS.escape(state.tool.family)+'"]') : null;
  if(previous!==current){
    previous?.setAttribute('aria-pressed','false');
    current?.setAttribute('aria-pressed','true');
  }
  $('connect').setAttribute('aria-pressed', String(state.tool === 'link'));
  $('canvas-instruction').textContent = state.tool === 'link'
    ? state.linkFrom ? t('select.the.target.element') : t('select.the.source.element')
    : state.tool ? t('click.the.canvas.to.place.arg0', title(state.tool.kind)) : '';
  if (state.tool) canvas.dataset.tool = state.tool==='link'?'connect':'active';
  else delete canvas.dataset.tool;
}
function renderBlank() {
  const empty = $('empty-canvas');
  empty.hidden = !!state.sheet?.nodes.length;
  if (empty.hidden) return;
  if (!state.sheet) {
    if(!state.project && !state.busy){
      const actions=[button(t('menu.new.project'),()=>$('new-project').click()),button(t('open.project.file'),run(pickProject))];
      actions.push(button(t('browse.database'),run(chooseStoredProject)));
      empty.replaceChildren(html('h1',t('no.project.open')),...actions);return;
    }
    if(!state.busy && visibleSheets().some(s=>!isCatalog(s))) {empty.replaceChildren(html('h1',t('no.view.open')),html('p',t('choose.a.view.in.the.project.tree.to.continue.editing')));return}
    empty.replaceChildren(html('h1', state.busy ? t('opening.project') : t('create.a.diagram')),
      html('p', t('import.open.group.xml.or.start.with.an.empty.canvas')),
      button(t('new.view'), () => requestCanvas(inspectedModel??spaceData().rootModel), { class: 'primary' }));
  } else {
    empty.replaceChildren(html('h1', t('empty.diagram')), html('p', t('choose.a.palette.item.and.click.the.canvas.or.drag')));
  }
}
function renderSelection() { if(refreshAnalysis&&!refreshAnalysis())refreshAnalysis=null;renderOpenViews(); renderDiagramList(); renderNavigator(); renderInspector(); updateToolbar(); renderCanvas(); }
function render() {
  renderTools(); renderProjects(); renderPalette(); renderSelection(); renderBlank();
  $('active-title').textContent = state.sheet?.name ?? t('workspace');
  saveIndicator();
}

function dimensions() {
  const z = state.camera.zoom;
  return { width: Math.max(1, canvas.clientWidth) / z, height: Math.max(1, canvas.clientHeight) / z };
}
function renderCanvas() {
  const { x, y, zoom } = state.camera;
  const { width, height } = dimensions();
  canvas.setAttribute('viewBox', [x, y, width, height].join(' '));
  $('zoom-label').textContent = Math.round(zoom * 100) + '%';
  const layers = [];
  if (state.sheet?.appearance.grid) {
    const step = gridStep;
    const grid = svg('pattern', { id: 'canvas-grid', width: step, height: step, x:-step/2, y:-step/2, patternUnits: 'userSpaceOnUse' },
      svg('circle', { cx: step/2, cy: step/2, r: Math.min(1.1, 1.1 / zoom), fill: '#b0bfd3', opacity: '.58' }));
    layers.push(svg('defs', {}, grid), svg('rect', { x, y, width, height, fill: 'url(#canvas-grid)' }));
  }
  state.layouts = state.sheet ? edgeLayouts(state.sheet) : new Map();
  const scene = drawing(state.sheet, selection, state.hover, state.layouts,spaceData().documents??[]);
  layers.push(scene);
  if (canEdit()) layers.push(controls(state.sheet, selection, zoom, state.drag, state.layouts, state.tool==='link'));
  canvas.replaceChildren(...layers);
}
function clearCanvasWidth() {
  const rect=canvas.getBoundingClientRect();
  let left=0,right=rect.width;
  for(const panel of document.querySelectorAll('.floating:not([hidden]):not(.collapsed)')) {
    const box=panel.getBoundingClientRect();
    if(box.left-rect.left<rect.width*.18)left=Math.max(left,box.right-rect.left);
    if(rect.right-box.right<rect.width*.18)right=Math.min(right,box.left-rect.left);
  }
  return right-left>180 ? {left,width:right-left} : {left:0,width:rect.width};
}
function fit(widthOnly=false) {
  const frame = state.sheet ? publicationScene(state.sheet).frame : bounds([]);
  const visible=clearCanvasWidth(), width=Math.max(1,visible.width), height=Math.max(1,canvas.clientHeight);
  const zoom = widthOnly===true ? Math.min(3,width/(frame.width+32)) : Math.min(1.2, width / (frame.width + 112), height / (frame.height + 100));
  state.camera = { zoom, x: frame.x + (frame.width - width / zoom) / 2-visible.left/zoom, y: frame.y + (frame.height - height / zoom) / 2 };
  renderCanvas();
}
function zoomBy(factor, atX = canvas.clientWidth / 2, atY = canvas.clientHeight / 2) {
  const camera = state.camera;
  const old = camera.zoom;
  camera.zoom = Math.min(3, Math.max(.13, old * factor));
  camera.x += atX / old - atX / camera.zoom;
  camera.y += atY / old - atY / camera.zoom;
  renderCanvas();
}
$('fit').onclick = ()=>fit();
$('fit-width').onclick=()=>fit(true);
$('note').onclick=()=>{if(canEdit()){state.tool={kind:'Note',family:'annotation'};updateToolbar()}};
$('zoom-in').onclick = () => zoomBy(1.2);
$('zoom-out').onclick = () => zoomBy(1 / 1.2);
new ResizeObserver(renderCanvas).observe(canvas);
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  const rect = canvas.getBoundingClientRect();
  if(pinchZoom!=null)return;
  if (event.ctrlKey || event.metaKey) zoomBy(Math.exp(-event.deltaY * .003), event.clientX - rect.left, event.clientY - rect.top);
  else {
    state.camera.x += event.deltaX / state.camera.zoom;
    state.camera.y += event.deltaY / state.camera.zoom;
    renderCanvas();
  }
}, { passive: false });
let pinchZoom;
canvas.addEventListener('gesturestart',e=>{e.preventDefault();pinchZoom=state.camera.zoom},{passive:false});
canvas.addEventListener('gesturechange',e=>{
  e.preventDefault();
  if(pinchZoom==null || !(e.scale>0))return;
  const box=canvas.getBoundingClientRect();
  // A logarithmic response preserves fine control at both ends of a pinch.
  zoomBy(pinchZoom*Math.pow(e.scale,.65)/state.camera.zoom,e.clientX-box.left,e.clientY-box.top);
},{passive:false});
canvas.addEventListener('gestureend',e=>{e.preventDefault();pinchZoom=null},{passive:false});
function modelPoint(event) {
  const box = canvas.getBoundingClientRect();
  return { x: state.camera.x + (event.clientX - box.left) / state.camera.zoom,
    y: state.camera.y + (event.clientY - box.top) / state.camera.zoom };
}
function cancelTool() { requestedLinkType=''; state.tool = null; state.linkFrom = null; state.hover = null; }
function addNode(tool, position, free = false, target = null, batch = false) {
  if(tool.family==='markdown'&&!tool.concept){
    const doc=createMarkdown(title(tool.kind),state.sheet.modelId);tool={...tool,name:doc.title,concept:doc.id};
  }
  if(!activeProfile().groups.some(g=>g.key===tool.family && g.types.includes(tool.kind))) throw new Error(t('this.type.is.unavailable.in.the.active.model'));
  const size = measure(tool.family, tool.kind);
  const id = crypto.randomUUID();
  const node = { id, name: title(tool.kind), documentation: '', externalId: '',
    presentation: '', style: null, concept: id, ...tool, ...size, x: snap(position.x - size.width / 2, free), y: snap(position.y - size.height / 2, free),
    parent: null };
  state.sheet.nodes.push(node);
  state.sheet.details = {...state.sheet.details, recentTypes:rememberTool(tool)};
  if(batch)return node;
  selection.clear();
  selection.add(node.id);
  cancelTool();
  changed();
  renderBlank();
  renderSelection();
  if (target && canNest(node, target)) nest([node], target, new Map([[node.id, { x: node.x, y: node.y }]]));
  else $('inspector').querySelector('[name="name"]')?.select();
  return node;
}
function selectId(id, multi) {
  inspectedTree=null;
  if (!multi) selection.clear();
  if (multi && selection.has(id)) selection.delete(id);
  else selection.add(id);
}
function makeLink(source, target, kind, nested = false) {
  return { id: crypto.randomUUID(), name: '', documentation: '', externalId: '', kind, source, target, nested, route: null };
}
function entity(id) {
  return state.sheet.nodes.find(node => node.id === id) ?? state.sheet.links.find(link => link.id === id);
}
// Endpoints in a view are occurrence IDs. Compare their model identities across views.
function endpointIdentity(item){
  return item.family?'node:'+ (item.concept||item.externalId||item.id):'link:'+linkKey(item);
}
function relationshipIndex(){
  const index=new Map();
  for(const view of [state.sheet,...modelViews(state.sheet.modelId).filter(v=>v.id!==state.sheet.id)]){
    const items=new Map([...view.nodes,...view.links].map(item=>[item.id,endpointIdentity(item)]));
    for(const link of semanticItems(view).links){
      const key=JSON.stringify([link.kind,items.get(link.source),items.get(link.target)]);
      if(!index.has(key))index.set(key,new Map());
      const byId=index.get(key);
      if(!byId.has(linkKey(link)))byId.set(linkKey(link),link);
    }
  }
  return (from,to,kind)=>index.get(JSON.stringify([kind,endpointIdentity(from),endpointIdentity(to)]));
}
function placeRelationship(from,to,kind,existing,nested=false){
  if(existing){
    const shown=state.sheet.links.find(l=>linkKey(l)===linkKey(existing) && l.source===from.id && l.target===to.id);
    if(shown)return {link:shown,added:false};
  }
  const link=makeLink(from.id,to.id,kind,nested);
  if(existing){
    link.externalId=linkKey(existing);
    link.name=existing.name;
    link.documentation=existing.documentation;
    if(existing.details)link.details={properties:structuredClone(existing.details.properties),folder:structuredClone(existing.details.folder)};
  }
  state.sheet.links.push(link);
  const recent=recentLinks();
  if(recent[0]!==kind){
    remember(recentLinkKey(),JSON.stringify([kind,...recent.filter(k=>k!==kind)].slice(0,12)));
    renderTools();
  }
  requestedLinkType='';
  return {link,added:true};
}
function connectNodes(source, targets, {anchor=null,drop=null,free=false,selectionOnly=false}={}) {
  const batch=targets.length>1;
  const picker=relationshipPicker(source,targets,false,relationshipIndex(),selectionOnly);
  cancelTool();
  showDialog(t('connect.elements'),picker.controls,values=>{
    const reverse=values.get('direction')==='in';
    const kind=values.get('kind');
    if(!kind)return;
    let modified=false;
    const placed=[];
    for(const target of targets){
      const [from,to]=reverse?[target,source]:[source,target];
      const {link,added}=placeRelationship(from,to,kind,picker.existing(target,from,to,kind,values));
      if(added && drop){
        if(message(kind))link.route={...emptyRoute(),free,messageOffset:Math.max(0,snap(drop.y,free)-timeBase(source,target))};
        else{
          const end=target.family?nearestSide(target,drop,free):null;
          link.route={...emptyRoute(),source:reverse?end:anchor,target:reverse?anchor:end};
        }
      }
      placed.push(link.id);
      modified ||= added;
    }
    if(modified && message(kind))extendLifelines(state.sheet);
    selection.clear();
    for(const id of placed)selection.add(id);
    if(modified)changed();
    renderSelection();
  }, batch?t('connect.create.many',targets.length):t('create.relationship'));
  $('dialog-confirm').disabled=!picker.kind.value;
}

function detach(node) { node.parent = null; }
function selectedRoots() {
  const byId = new Map(state.sheet.nodes.map(node => [node.id, node]));
  return state.sheet.nodes.filter(node => {
    if (!selection.has(node.id)) return false;
    for (let parent = byId.get(node.parent); parent; parent = byId.get(parent.parent)) {
      if (selection.has(parent.id)) return false;
    }
    return true;
  });
}

let requestedLinkType='';
function relationshipIcon(kind) {
  const icon=svg('svg',{viewBox:'0 0 30 20',width:26,height:20,'aria-hidden':'true',stroke:'currentColor',fill:'none','stroke-width':1.5});
  if(!kind){icon.append(svg('path',{d:'M2 2h25v16H2zM7 7h11v7H7z'}));return icon}
  const dashed=['Flow','Realization','Access','Influence','MessageFlow','DataAssociation','ReturnMessage'].includes(kind);
  const diamond=['Composition','Aggregation'].includes(kind);
  icon.append(svg('path',{d:diamond?'M11 10h17':'M2 10h24','stroke-dasharray':dashed?'3 2':'none'}));
  if(diamond)icon.append(svg('path',{d:'M2 10l5-4 5 4-5 4z',fill:kind==='Composition'?'currentColor':'white'}));
  else if(kind!=='Association'){
    const triangle=['Realization','Specialization','Triggering','Flow','SequenceFlow','Assignment'].includes(kind);
    icon.append(svg('path',{d:triangle?'M20 5l8 5-8 5z':'M21 5l7 5-7 5',fill:triangle&&!['Realization','Specialization'].includes(kind)?'currentColor':'none'}));
    if(kind==='Assignment')icon.append(svg('circle',{cx:4,cy:10,r:2,fill:'currentColor'}));
  }
  return icon;
}
function relationshipPicker(parent,nodes,nesting,matches=relationshipIndex(),selectionOnly=false){
  const batch=!nesting && nodes.length>1;
  const direction=input('direction','out','hidden'),kind=input('kind','','hidden');
  const buttons=html('div',null,{class:'symbol-toggle',role:'group','aria-label':t('relationship.direction')});
  const types=html('div',null,{class:'relationship-types',role:'group','aria-label':t('relationship.type')}),explain=html('p');
  const names=nodes.map(n=>caption(n)||title(n.kind)).join(', '),container=caption(parent)||title(parent.kind);
  const verbs={Triggering:'triggers',Aggregation:'aggregates',Composition:'contains',Assignment:'is assigned to',Access:'accesses',Realization:'realizes',Association:'is associated with',Serving:'serves',Flow:'sends a flow to',Specialization:'specializes',Influence:'influences'};
  const reuse=html('div',null,{class:'reuse-relationships'});
  const summaries=input('allow-summary',false,'checkbox');
  const summaryField=field(t('include.derived.relationships'),summaries,'check-field');
  const derived=new Set();
  summaries.onchange=refresh;
  function existing(node,from,to,type,values){
    return matches(from,to,type)?.get(values.get('existing-'+node.id));
  }
  function selectKind(value){
    kind.value=value;
    for(const b of types.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.kind===value));
    reuse.replaceChildren();
    for(const n of nodes){
      const [from,to]=direction.value==='out'?[parent,n]:[n,parent];
      const found=matches(from,to,value);
      if(!found?.size)continue;
      const options=[...found].map(([id,l])=>[id,t('reuse.0',l.name||title(l.kind))+(found.size>1?' · '+id:'')]);
      options.push(['',t('create.independent.relationship')]);
      reuse.append(field(t('model.relationship.arg0.arg1', caption(from)||title(from.kind), caption(to)||title(to.kind)),
        select(options,options[0][0],'existing-'+n.id)));
    }
    const [a,b]=direction.value==='out'?[container,names]:[names,container];
    explain.textContent=value?(verbs[value]?a+' '+displayLabel(verbs[value])+' '+b+'.':t('0.connects.to.1.via.2',a,b,title(value))):nesting?t('arg0.will.be.placed.inside.arg1', names, container):t('connect.no.common.type');
    if(derived.has(value))explain.textContent+=t('this.is.a.summary.use.it.when.the.underlying.relationships');
  }
  function refresh(){
    const lists=nodes.map(n=>relationshipChoices(...(direction.value==='out'?[parent,n]:[n,parent]),activeProfile(),state.sheet.nodes));
    const common=lists[0].filter(([k])=>lists.every(l=>l.some(([v])=>v===k)));
    derived.clear();
    for(const list of lists)for(const [k,,classification] of list){
      if(classification==='derived' && common.some(([allowed])=>allowed===k))derived.add(k);
    }
    summaryField.hidden=derived.size===0;
    if(nesting)common.unshift(['',t('visual.nesting.only')]);
    types.replaceChildren(kind);
    const pairs=[['Composition','Aggregation'],['Triggering','Flow'],['Realization','Serving'],['Association','Specialization'],['Assignment','Access'],['Influence'],
      ['SequenceFlow','ConditionalSequenceFlow'],['DefaultSequenceFlow','MessageFlow'],['DataAssociation','ConversationLink'],
      ['SynchronousMessage','AsynchronousMessage'],['ReturnMessage','CreateMessage'],['DestroyMessage']];
    const allowed=new Set(common.filter(([k])=>summaries.checked || !derived.has(k)).map(([k])=>k));
    const choices=selectionOnly ? common.filter(([k])=>allowed.has(k)) : nesting ? common : relationshipVocabulary(parent,nodes[0],activeProfile());
    if(!nesting && types.isConnected)$('dialog-confirm').disabled=!allowed.size;
    const visible=new Set(choices.map(([k])=>k));
    const columns=pairs.map(pair=>pair.filter(k=>visible.has(k))).filter(pair=>pair.length);
    const remaining=[...visible].filter(k=>k && !columns.flat().includes(k));
    for(let i=0;i<remaining.length;i+=2)columns.push(remaining.slice(i,i+2));
    for(const [k,label] of choices){
      const b=button(null,()=>selectKind(k),{'data-kind':k,'aria-label':displayLabel(label)});
      b.disabled=!allowed.has(k);
      if(derived.has(k))b.title=t('arg0.is.available.as.a.justified.summary.of.underlying.relationships', label);
      else if(b.disabled)b.title=t('arg0.is.unavailable.for.these.endpoints.in.this.direction', label);
      const col=columns.findIndex(pair=>pair.includes(k));
      if(!k){b.style.gridColumn='1 / -1';b.style.gridRow='1'}
      else if(col>=0){
        b.style.gridColumn=String(col%2+1);
        b.style.gridRow=String(Math.floor(col/2)*2+columns[col].indexOf(k)+(nesting?2:1));
      }
      b.append(relationshipIcon(k),html('span',displayLabel(label)));types.append(b)}
    for(const b of buttons.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.direction===direction.value));
    const recent=recentLinks();
    const wanted=kind.value || requestedLinkType || (nesting ? recall(recentLinkKey()+'.nest') : recent.find(k=>allowed.has(k)));
    selectKind(allowed.has(wanted) ? wanted : allowed.values().next().value ?? '');
  }
  buttons.append(direction);
  for(const [key,label] of [['out',nesting?t('container.element'):batch?t('connect.first.to.rest'):t('first.second')],['in',nesting?t('element.container'):batch?t('connect.rest.to.first'):t('second.first')]]){
    buttons.append(button(label,()=>{direction.value=key;refresh()},{'data-direction':key}));
  }
  refresh();return {controls:[buttons,types,summaryField,explain,reuse],kind,existing};
}
function nest(nodes, parent, dropped, batch=false) {
  const matches=relationshipIndex();
  const known=node=>{
    for(const type of ['Composition','Aggregation']){
      const match=matches(parent,node,type)?.values().next().value;
      if(match)return match;
    }
  };
  const semantic=nodes.filter(node=>!isAnnotation(node) && !known(node));
  const picker=semantic.length && !isAnnotation(parent) ? relationshipPicker(parent,semantic,true,matches) : null;
  const apply=values=>{
    const frame = bounds(nodes.map(node => ({ ...node, ...dropped.get(node.id) })));
    const dx = Math.max(0, snap(parent.x + 22 - frame.x, false));
    const dy = Math.max(0, snap(parent.y + 44 - frame.y, false));
    for (const node of nodes) {
      node.parent = parent.id;
      const point = dropped.get(node.id);
      if (node.kind.endsWith('BoundaryEvent') && parent.family === 'activity') {
        const at = { x: point.x + node.width / 2, y: point.y + node.height / 2 };
        const port = sidePoint(parent, nearestSide(parent, at));
        moveBranch(state.sheet, node.id, port.x - node.width / 2 - node.x, port.y - node.height / 2 - node.y);
      } else moveBranch(state.sheet, node.id, point.x + dx - node.x, point.y + dy - node.y);
      expandContainers(state.sheet, node.id);
      const relationship = String(values.get('kind'));
      if(isAnnotation(node) || isAnnotation(parent))continue;
      const structural=known(node);
      if(structural)placeRelationship(parent,node,structural.kind,structural,true);
      else if(relationship){
        const [from,to]=values.get('direction')==='out'?[parent,node]:[node,parent];
        placeRelationship(from,to,relationship,picker.existing(node,from,to,relationship,values),true);
      }
    }
    if(!batch){changed();renderSelection()}
  };
  if(!picker){apply(new Map([['kind','']]));return true}
  let accepted=false;
  showDialog(t('nest.elements'), [
    html('p', t('nest.selection.count',parent.name,nodes.length), { class: 'quiet' }),
    ...picker.controls
  ], values=>{remember(recentLinkKey()+'.nest',picker.kind.value);apply(values);accepted=true}, t('nest'));
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(accepted),{once:true}));

}

const contains = (node, point) => point.x >= node.x && point.x <= node.x + node.width && point.y >= node.y && point.y <= node.y + node.height;
function hitNodes(point, filter) {
  const level = depths(state.sheet.nodes);
  const index=new Map(state.sheet.nodes.map(n=>[n.id,n]));
  const visible=node=>{for(let n=node;n;n=index.get(n.parent))if(!contains(n,point))return false;return true};
  return state.sheet.nodes.filter(node => visible(node) && filter(node))
    .sort((a, b) => level.get(b.id) - level.get(a.id) || (b.details?.z ?? 0) - (a.details?.z ?? 0)
      || a.width * a.height - b.width * b.height);
}
function targetContainer(nodes, point, affected) {
  return hitNodes(point, target => !affected.has(target.id) && nodes.every(node => canNest(node, target)))[0];
}
const ELEMENT_DRAG = 'application/x-archisirius-element';
const CONCEPT_DRAG = 'application/x-archisirius-concept';
canvas.ondragover = event => {
  if (canEdit() && event.dataTransfer.types.some(type => [ELEMENT_DRAG, CONCEPT_DRAG,'application/x-space-document'].includes(type))) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }
};
function placeConcepts(data,point,free) {
  if(data.relationships?.length){
    const graph=treeClipboard(modelViews(data.model),{model:data.model,ids:data.concepts,otherIds:data.relationships});
    pasteNodes(graph,true,null,point);return;
  }
  const index=new Map(modelViews(data.model).flatMap(s=>s.nodes.map(n=>[n.concept,n])));
  const batch=(data.concepts??[data.concept]).map(id=>index.get(id)).filter(Boolean);
  if(!batch.length || batch.some(n=>isAnnotation(n) || !activeProfile().groups.some(g=>g.key===n.family && g.types.includes(n.kind))))return;
  if(batch.length===1){
    const tool=placement(batch[0],data.model);
    addNode(tool,point,free,targetContainer([tool],point,new Set()));return;
  }
  const placed=batch.map((n,i)=>addNode(placement(n,data.model),{x:point.x+i%4*160,y:point.y+Math.floor(i/4)*96},free,null,true).id);
  selection.clear();placed.forEach(id=>selection.add(id));changed();render();
}
canvas.ondrop = event => {
  if (!canEdit()) return;
  const doc=spaceData().documents?.find(d=>d.id===event.dataTransfer.getData('application/x-space-document'));
  if(doc){event.preventDefault();addNode({family:'markdown',kind:'MarkdownDocument',concept:doc.id,name:doc.title},modelPoint(event),event.altKey);return}
  const payload = event.dataTransfer.getData(CONCEPT_DRAG) || event.dataTransfer.getData(ELEMENT_DRAG);
  if (!payload) return;
  event.preventDefault();
  const data = JSON.parse(payload);
  const point = modelPoint(event);
  if((data.concept || data.relationships?.length) && data.model){placeConcepts(data,point,event.altKey);return}
  const group=activeProfile().groups.find(item=>item.key===data.family && item.types.includes(data.kind));
  if(!group)return;
  const tool={kind:data.kind,family:group.key};
  addNode(tool,point,event.altKey,targetContainer([tool],point,new Set()));
};

function pointerEdit(event, type, options) {
  event.preventDefault();
  canvas.focus({ preventScroll: true });
  canvas.setPointerCapture(event.pointerId);
  state.drag = { type, pointer: event.pointerId, start: modelPoint(event), moved: false, ...options };
}
function startRoute(event, element, link, moveSegment = false) {
  const layout = state.layouts.get(link.id);
  if (!layout) return;
  const before = structuredClone(link.route);
  const data = element.dataset;
  const anchor = data.routeAnchor;
  const edit = data.bend != null ? Number(data.bend) : null;
  const explicit = link.route?.points ?? [];
  const path = layout.points;
  const index = data.insertBend == null ? nearestSegment(path, modelPoint(event)) : Number(data.insertBend);
  const points = structuredClone(edit == null ? path.slice(1, -1) : explicit);
  pointerEdit(event, 'route', { link, source: layout.from, target: layout.to, before, anchor, edit, index, points, sequence: layout.sequence,
    segmentLayout: moveSegment && path.length >= 2 ? layout : null,
    ends:!anchor && edit==null && data.insertBend==null && !explicit.length && path.length===2?path:null });
}

let spaceHeld = false;
function panCursor(held){
  spaceHeld=held;
  canvas.toggleAttribute('data-pan-ready',held);
}
let lastClick;
let suppressSegmentMenu = false;
canvas.onpointerdown = event => {
  suppressSegmentMenu = false;
  inspectedTree=null;
  treePicks=null;
  if (!state.sheet) return;
  if (event.button === 1 || (spaceHeld && event.button === 0)) {
    canvas.setAttribute('data-panning','');
    pointerEdit(event, 'pan', { px: event.clientX, py: event.clientY, camera: { ...state.camera } });
    return;
  }
  const target = event.target;
  const handleNode = target.dataset.controlNode;
  const handleLink = target.dataset.controlLink;
  const nodeId = target.closest('[data-node]')?.dataset.node;
  const linkId = target.closest('[data-link]')?.dataset.link;
  const id = nodeId || linkId;
  const labelTarget=target.closest('[data-label-link],[data-label-node]');
  const labelId=labelTarget?.dataset.labelLink??labelTarget?.dataset.labelNode;
  focusedLabel=labelId??null;
  const segmentId = target.dataset.insertBend != null || target.dataset.routeTime != null ? handleLink : !labelId && linkId;
  if (event.ctrlKey && segmentId && [0, 2].includes(event.button) && canEdit() && !state.tool) {
    lastClick = null;
    selectId(segmentId, false);
    renderSelection();
    startRoute(event, target, entity(segmentId), true);
    return;
  }
  if (event.button !== 0) return;
  if(labelId && canEdit() && !state.tool){
    const link=entity(labelId);
    clearFilterHiding(link);
    selection.clear();selection.add(labelId);renderInspector();
    const origin=link.family?null:{x:Number(labelTarget.getAttribute('x')),y:Number(labelTarget.getAttribute('y'))+6};
    pointerEdit(event,'label',{link,before:structuredClone(link.details),side:labelTarget.dataset.side,origin,points:state.layouts.get(labelId)?.points});return;
  }
  const multi = event.shiftKey || event.metaKey;
  if (canEdit() && (!state.tool || state.tool==='link') && handleNode) {
    const node = entity(handleNode);
    if (target.dataset.resize && !state.tool) {
      const before = { x: node.x, y: node.y, width: node.width, height: node.height };
      pointerEdit(event, 'resize', { node, before, direction: target.dataset.resize,
        peers:state.sheet.nodes.filter(n=>n!==node && selection.has(n.id)).map(n=>({n,x:n.x,y:n.y,width:n.width,height:n.height})) });
    } else {
      const anchor = target.dataset.connectSide ? { side: target.dataset.connectSide, ratio: Number(target.dataset.connectRatio), free: event.altKey } : nearestSide(node,modelPoint(event),event.altKey);
      const origin = sidePoint(node, anchor);
      pointerEdit(event, 'connect', { node, anchor, origin, pointerPosition: origin });
      renderCanvas();
    }
    return;
  }
  if (canEdit() && !state.tool && event.altKey && nodeId && selection.has(nodeId)) {
    const node = entity(nodeId);
    const point = modelPoint(event);
    const anchor = nearestSide(node, point, true);
    const origin = sidePoint(node, anchor);
    if (Math.hypot(origin.x - point.x, origin.y - point.y) * state.camera.zoom <= 9) {
      pointerEdit(event, 'connect', { node, anchor, origin, pointerPosition: origin });
      renderCanvas();
      return;
    }
  }
  if (canEdit() && !state.tool && handleLink) {
    const link = entity(handleLink);
    if (target.dataset.connectEdge != null) {
      const origin = midpoint(state.layouts.get(link.id).points);
      pointerEdit(event, 'connect', { node: link, anchor: null, origin, pointerPosition: origin });
      renderCanvas();
    } else if (target.dataset.bend != null && lastClick?.key === handleLink + ':' + target.dataset.bend &&
        performance.now() - lastClick.at < 380) {
      link.route.points.splice(Number(target.dataset.bend), 1);
      lastClick = null;
      changed();
      renderSelection();
    } else {
      lastClick = target.dataset.bend == null ? null : { key: handleLink + ':' + target.dataset.bend, at: performance.now() };
      startRoute(event, target, link);
    }
    return;
  }
  if (canEdit() && state.tool === 'link') {
    if (!id) return;
    if (!state.linkFrom) state.linkFrom = entity(id);
    else {
      const from = state.linkFrom;
      connectNodes(from,[entity(id)]);
    }
    updateToolbar();
    return;
  }
  if (canEdit() && state.tool) {
    const point = modelPoint(event);
    addNode(state.tool, point, event.altKey, nodeId ? entity(nodeId) : null);
    return;
  }
  if (id) {
    clearFilterHiding(entity(id));
    if (!multi && lastClick?.key === id && performance.now() - lastClick.at < 380 && canEdit()) {
      lastClick = null;
      event.preventDefault();
      const item=entity(id),doc=item?.family==='markdown'&&spaceData().documents?.find(d=>d.id===item.concept);
      requestAnimationFrame(() => doc?run(()=>openSpaceDocument(doc,item))():renameOnCanvas(id));
      return;
    }
    lastClick = { key: id, at: performance.now() };
    if (multi || !selection.has(id)) selectId(id, multi);
    renderSelection();
    if (multi || !canEdit()) return;
    if (linkId) { startRoute(event, target, entity(linkId)); return; }
    const roots = selectedRoots();
    const affected = new Set(roots.flatMap(node => [...ancestry(state.sheet.nodes, node.id)]));
    pointerEdit(event, 'move', { id: nodeId, roots, affected,
      before: new Map(state.sheet.nodes.filter(node => affected.has(node.id)).map(node => [node.id, [node.x, node.y]])),
      routes: new Map(state.sheet.links.filter(link => affected.has(link.source) && affected.has(link.target) && link.route?.points?.length)
        .map(link => [link.id, structuredClone(link.route.points)])) });
  } else {
    lastClick = null;
    const initial = multi ? new Set(selection) : new Set();
    if (!multi) selection.clear();
    pointerEdit(event, 'marquee', { initial, pointerPosition: modelPoint(event) });
    renderSelection();
  }
};

canvas.onpointermove = event => {
  const drag = state.drag;
  if (!drag || drag.pointer !== event.pointerId) return;
  const point = modelPoint(event);
  const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
  if (!drag.moved && Math.hypot(event.movementX, event.movementY) === 0) return;
  if (!drag.moved && Math.hypot(dx, dy) * state.camera.zoom < 3) return;
  drag.moved = true;
  lastClick = null;
  switch (drag.type) {
    case 'marquee': {
      drag.pointerPosition = point;
      const x1 = Math.min(point.x, drag.start.x), x2 = Math.max(point.x, drag.start.x);
      const y1 = Math.min(point.y, drag.start.y), y2 = Math.max(point.y, drag.start.y);
      selection.clear();
      for (const id of drag.initial) selection.add(id);
      for (const node of state.sheet.nodes) if (node.x >= x1 && node.y >= y1 && node.x + node.width <= x2 && node.y + node.height <= y2) {
        selection.add(node.id);
      }
      break;
    }
    case 'label': {
      const format=drag.before?.text??{}, placement=format.placement??{};
      const x=snap(dx,event.altKey),y=snap(dy,event.altKey);
      if(drag.link.family) {
        drag.link.details={...drag.link.details,text:{...format,placement:{...placement,side:drag.side,dx:(placement.dx??0)+x,dy:(placement.dy??0)+y}}};
      } else {
        const {position,dx,dy}=projectLabel(drag.points,{x:drag.origin.x+x,y:drag.origin.y+y});
        drag.link.details={...drag.link.details,text:{...format,position,placement:{...placement,dx,dy}}};
      }
      break;
    }
    case 'resize':
      resizeNode(drag.node, drag.before, drag.direction, point, event.altKey);
      for(const p of drag.peers){
        p.n.width=Math.max(event.altKey?1:gridStep,p.width+drag.node.width-drag.before.width);
        p.n.height=Math.max(event.altKey?1:gridStep,p.height+drag.node.height-drag.before.height);
        if(drag.direction.includes('w'))p.n.x=p.x+p.width-p.n.width;
        if(drag.direction.includes('n'))p.n.y=p.y+p.height-p.n.height;
      }
      break;
    case 'connect':
      drag.pointerPosition = { x: snap(point.x, event.altKey), y: snap(point.y, event.altKey) };
      drag.free = event.altKey;
      const hovered=connectionTarget(event);
      drag.invalid=hovered && !relationshipChoices(drag.node,hovered,activeProfile(),state.sheet.nodes).length;
      state.hover=hovered && !drag.invalid ? hovered.id : null;
      if(state.hover && hovered.family)drag.pointerPosition=sidePoint(hovered,nearestSide(hovered,point,event.altKey));
      canvas.classList.toggle('invalid-target',!!drag.invalid);
      drag.attached=!!state.hover;
      break;
    case 'route': {
      const route = structuredClone(drag.before) ?? emptyRoute();
      if (drag.segmentLayout) {
        drag.link.route = moveRouteSegment(drag.segmentLayout, drag.index, dx, dy, event.altKey, drag.before);
        break;
      }
      if (drag.sequence) {
        route.free = event.altKey;
        route.messageOffset = Math.max(0, snap(point.y, event.altKey) - timeBase(drag.source, drag.target));
      }
      else if(drag.ends){for(const [i,key] of ['source','target'].entries()){const p=drag.ends[i];route[key]=nearestSide(drag[key],{x:p.x+dx,y:p.y+dy},event.altKey)}}
      else if (drag.anchor) route[drag.anchor] = nearestSide(drag[drag.anchor], point, event.altKey);
      else {
        const position = { x: snap(point.x, event.altKey), y: snap(point.y, event.altKey) };
        route.free = event.altKey;
        route.points = structuredClone(drag.points);
        if (drag.edit != null) route.points[drag.edit] = position;
        else route.points.splice(drag.index, 0, position);
      }
      drag.link.route = route;
      break;
    }
    case 'move': {
      const [originalX, originalY] = drag.before.get(drag.id);
      const x = snap(originalX + dx, event.altKey) - originalX;
      const y = snap(originalY + dy, event.altKey) - originalY;
      for (const node of state.sheet.nodes) {
        const before = drag.before.get(node.id);
        if (before) { node.x = before[0] + x; node.y = before[1] + y; }
      }
      for (const link of state.sheet.links) {
        const before = drag.routes.get(link.id);
        if (before) link.route.points = before.map(point => ({ x: point.x + x, y: point.y + y }));
      }
      state.hover = hitNodes(point, target => !drag.affected.has(target.id) && drag.roots.some(node => canNest(node,target) && contains(target,{x:node.x+node.width/2,y:node.y+node.height/2})))[0]?.id;
      break;
    }
    case 'pan':
      state.camera.x = drag.camera.x - (event.clientX - drag.px) / state.camera.zoom;
      state.camera.y = drag.camera.y - (event.clientY - drag.py) / state.camera.zoom;
      break;
  }
  renderCanvas();
};

function connectionTarget(event) {
  const hit=document.elementFromPoint(event.clientX,event.clientY);
  const edgeId=hit?.closest('[data-link]')?.dataset.link;
  return edgeId ? entity(edgeId) : hitNodes(modelPoint(event),()=>true)[0];
}

async function finishPointer(event, cancelled) {
  const drag = state.drag;
  if (!drag || drag.pointer !== event.pointerId) return;
  state.drag = null;
  canvas.removeAttribute('data-panning');
  state.hover = null;
  if(drag.type==='label'){if(cancelled)drag.link.details=drag.before;else if(drag.moved)changed();}
  else if (drag.type === 'connect') {
    canvas.classList.remove('invalid-target');
    const target=connectionTarget(event);
    if(drag.moved && !cancelled && target && relationshipChoices(drag.node,target,activeProfile(),state.sheet.nodes).length){
      connectNodes(drag.node,[target],{anchor:drag.anchor,drop:modelPoint(event),free:event.altKey});
    }
  } else if (drag.type === 'resize') {
    if (cancelled) {Object.assign(drag.node,drag.before);for(const p of drag.peers)Object.assign(p.n,{x:p.x,y:p.y,width:p.width,height:p.height})}
    else if(drag.moved)changed();
  } else if (drag.type === 'route') {
    suppressSegmentMenu = !!drag.segmentLayout && drag.moved;
    if (cancelled) drag.link.route = drag.before;
    else if (drag.segmentLayout && drag.link.route?.points?.length > 200) {
      drag.link.route = drag.before;
      notice(t('this.route.exceeds.200.bends.remove.a.bend.before.moving'));
    }
    else if (drag.moved && drag.link.route !== drag.before) {
      if (drag.sequence) extendLifelines(state.sheet);
      else if (drag.link.route.points?.length) drag.link.route.points = simplify(drag.link.route.points, drag.link.route.free);
      changed();
    }
  } else if (drag.type === 'move' && drag.moved) {
    if (cancelled) {
      for (const member of state.sheet.nodes) {
        const before = drag.before.get(member.id);
        if (before) [member.x, member.y] = before;
      }
      for (const link of state.sheet.links) if (drag.routes.has(link.id)) link.route.points = drag.routes.get(link.id);

    } else {
      const destinations=new Map();
      const staying=[];
      for (const node of drag.roots) {
        const center={x:node.x+node.width/2,y:node.y+node.height/2};
        const target=targetContainer([node],center,drag.affected);
        if(target && target.id!==node.parent){
          if(!destinations.has(target))destinations.set(target,[]);
          destinations.get(target).push(node);
        }else if (!target && drag.roots.length===1 && node.parent) detach(node);
        else if(target)staying.push(node);
      }
      for(const node of staying)expandContainers(state.sheet,node.id);
      for(const [target,items] of destinations) {
        const dropped=new Map(items.map(n=>[n.id,{x:n.x,y:n.y}]));
        if(!await nest(items,target,dropped,true)){
          for(const node of items){
            const [x,y]=drag.before.get(node.id);
            moveBranch(state.sheet,node.id,x-node.x,y-node.y);
          }
        }
      }
      changed();
    }
  } else if (drag.type === 'move' && !drag.moved && !cancelled && selection.size > 1) {
    selectId(drag.id, false);
  } else if (drag.type === 'marquee' && cancelled) {
    selection.clear();
    for (const id of drag.initial) selection.add(id);
  }
  const viewClick=trackSelection && drag.type==='marquee' && !drag.moved && !cancelled && !selection.size;
  if(viewClick)$('tree-search').value='';
  renderSelection();
  if(viewClick)revealView();
  if (drag.deferredMenu && !drag.moved && !cancelled) canvas.oncontextmenu(drag.deferredMenu);
}
canvas.onpointerup = event => finishPointer(event, false);
canvas.onpointercancel = event => finishPointer(event, true);

function startConnection(preferredKind=''){
  if(!canEdit())return;
  if(state.tool==='link' && !preferredKind)cancelTool();
  else{
    requestedLinkType=preferredKind;
    const [source,...targets]=Array.from(selection,entity);
    if(targets.length)connectNodes(source,targets,{selectionOnly:true});
    else{state.tool='link';state.linkFrom=source??null}
  }
  updateToolbar();renderCanvas();
}
$('connect').onclick=()=>startConnection();
function commitModelEdit(model,plan){
  const expected=Object.fromEntries(state.sheets.filter(s=>s.modelId===model).map(s=>[s.id,s.revision]));
  captureDrafts(plan,null,expected);
  const active=plan.find(s=>s.id===state.sheet?.id);
  if(active)state.sheet=active.deleted?null:active;
  treePicks=null;selection.clear();render();
}
function relationshipFolder(link, index, concepts) {
  let node = index.get(link.source);
  const seen = new Set();
  while (node && !node.family && !seen.has(node.id)) {
    seen.add(node.id);
    node = index.get(node.source);
  }
  if (!node?.family) return [];
  node = concepts.get(node.concept) ?? node;
  const path = [sectionNames[notation(node.family)], ...pathOf(node)];
  const domain = defaultArchimateFolders[node.family] ?? familyLabel(node.family);
  if (!path.some(part => part.toLowerCase() === domain.toLowerCase())) path.push(domain);
  return path;
}

function folderCleanup(model, section, path, domain) {
  const concepts = new Map();
  for (const sheet of modelViews(model)) for (const n of sheet.nodes) {
    if (!concepts.has(n.concept) || sheet.id === state.sheet?.id) concepts.set(n.concept,n);
  }
  const label = [sectionNames[section] ?? 'Relationships', ...path, ...(domain ? [domain] : [])].join(' / ');
  return cleanupAction(model, label, (item, index) => {
    if (section === 'relationships') return !item.family && prefix(relationshipFolder(item,index,concepts),path);
    if (!item.family) return false;
    const n = concepts.get(item.concept) ?? item;
    return notation(n.family) === section && prefix(pathOf(n),path) &&
      (!domain || (defaultArchimateFolders[n.family] ?? familyLabel(n.family)) === domain);
  });
}

function cleanupAction(model, scope, includes) {
  return contextAction(t('delete.unused.objects'), () => reviewUnused(model,scope,includes),
    state.busy || modelViews(model).some(sheet => sheet.readOnly));
}

async function reviewUnused(model, scope, includes) {
  const project = state.project.id;
  async function candidates() {
    const documents = await library('documents/'+project);
    if (state.project?.id !== project) throw new Error(t('the.active.project.has.changed'));
    const sheets = modelViews(model);
    if (!sheets.length || sheets.some(s => s.readOnly)) throw new Error(t('this.model.is.unavailable.for.editing'));
    const nodes = new Set(), links = new Set();
    for (const doc of documents.data.documents ?? []) for (const revision of [doc, ...(doc.revisions ?? [])]) {
      for (const key of [...(revision.scopeObjects ?? []), ...Object.keys(revision.decisions ?? {})]) {
        if (key.startsWith(model+'/flow/')) links.add(key.slice(model.length+6));
        else if (key.startsWith(model+'/')) nodes.add(key.slice(model.length+1));
      }
    }
    return unusedModelObjects(sheets,includes,nodes,links);
  }
  const found = await candidates();
  if (!found.elements.size && !found.relationships.size) {
    notice(t('no.unused.objects.in.this.selection')); return;
  }
  const preview = html('ul',null,{class:'cleanup-preview'});
  for (const item of [...found.elements.values(), ...found.relationships.values()]) {
    preview.append(html('li',(item.name || title(item.kind))+' · '+title(item.kind)));
  }
  showDialog(t('confirm.delete.unused'), [
    html('p', t('arg0.arg1.element.s.arg2.relationship.s', scope, found.elements.size, found.relationships.size)),
    preview
  ], async () => {
    const current = await candidates();
    const plan = [];
    for (const sheet of modelViews(model).filter(isCatalog)) {
      const nodes = sheet.nodes.filter(n => !(found.elements.has(n.concept || n.id) && current.elements.has(n.concept || n.id)));
      const links = sheet.links.filter(l => !(found.relationships.has(linkKey(l)) && current.relationships.has(linkKey(l))));
      if (nodes.length !== sheet.nodes.length || links.length !== sheet.links.length) plan.push({...sheet,nodes,links});
    }
    if (plan.length) {
      inspectedTree = null;
      commitModelEdit(model,plan);
    } else notice(t('the.selected.objects.are.now.in.use.or.have.already'));
  }, t('action.delete'));
}
function deleteFromTree(model,keys,relationships){
  confirmRemoval(new Set(),keys,model);
}

function confirmRemoval(spaces,selected,model){
  const data=spaceData(),docs=data.documents??[];
  const removedDocs=docs.filter(d=>spaces.has(d.spaceId)||selected.includes(d.id));
  const {ids,views}=affectedGraph(visibleSheets(),spaces,[...selected,...removedDocs.map(d=>d.id)],data.owners);
  const targets=new Set([...spaces,...ids,...(data.attachments??[]).filter(f=>spaces.has(f.spaceId)).map(f=>f.id)]);
  const isLink=uri=>targets.has(uri.replace(/^archisirius:\/\/(node|canvas|document|file)\//,'').split('#')[0]);
  const rewrite=body=>(body??'').replace(/!?\[([^\]]*)\]\((archisirius:\/\/(?:node|canvas|document|file)\/[^)]+)\)/g,(all,label,uri)=>isLink(uri)?label:all);
  const canvases=visibleSheets().filter(s=>selected.includes(s.id)&&!isCatalog(s));
  const affectedDocs=docs.filter(d=>removedDocs.includes(d)||d.scopeObjects?.some(k=>ids.has(k.slice(k.indexOf('/')+1)))||d.citations?.some(c=>ids.has(c.id))||rewrite(d.body)!==(d.body??'')||d.views?.some(v=>ids.has(v.id))||d.scopeViews?.some(id=>ids.has(id)));
  const choice=select([['archive',t('status.Archived')],['delete',t('action.delete')]],'archive','removal');
  showDialog(t('confirm.delete.from.model'),[field(t('space.operation'),choice),html('pre',[...new Set([...[...views,...canvases].map(v=>v.modelName+' / '+v.name),...affectedDocs.map(d=>d.title)])].join('\n'))],()=>{
    if(choice.value==='archive'){
      const a=data.assessments??={};for(const id of spaces.size?spaces:selected)a[id]={...a[id],visibility:'Archived'};
    }else{
      for(const s of canvases){
        const inventory=catalogFor(s,modelViews(s.modelId));
        preserveInInventory(s,inventory,[...s.nodes,...s.links].map(i=>i.id));
        views.push({...s,deleted:true},inventory);
      }
      if(views.some(s=>s.readOnly))throw new Error(t('the.selection.belongs.to.a.read.only.model'));
      data.documents=docs.filter(d=>!removedDocs.includes(d)).map(d=>({...d,body:rewrite(d.body),citations:d.citations?.filter(c=>!ids.has(c.id)),views:d.views?.filter(v=>!ids.has(v.id)),scopeViews:d.scopeViews?.filter(id=>!ids.has(id)),scopeObjects:d.scopeObjects?.filter(k=>!ids.has(k.slice(k.indexOf('/')+1)))}));
      if(data.attachments)data.attachments=data.attachments.filter(f=>!spaces.has(f.spaceId)&&!targets.has(f.id));
      for(const id of targets){if(data.parents)delete data.parents[id];if(data.assessments)delete data.assessments[id];if(data.owners)delete data.owners[id]}
      if(views.length)commitModelEdit(model,views);
      for(const sheet of views)if(sheet.deleted)openIds().delete(sheet.id);
      saveOpenViews();
    }
    inspectedTree=null;metadataChanged();render();
  },t('apply'));
}
function catalogFor(sheet,views){
  const existing=views.find(isCatalog);
  return existing?editableSheet(existing):{...editableSheet(sheet),id:crypto.randomUUID(),revision:'',name:'Model catalog',externalId:catalogKey,details:{},nodes:[],links:[],folders:[]};
}
function deleteView(source){
  if(source.readOnly)return;
  confirmRemoval(new Set(),[source.id],source.modelId);
}
function mergeRelationships(model,ids){
  const plan=mergeRelationshipCopies(modelViews(model),ids);
  showDialog(t('merge.duplicate.relationships'), [html('p',t('keep.the.first.selected.relationship.and.merge.the.other.arg0', ids.length-1))],()=>commitModelEdit(model,plan),t('merge'));
}
function removeSelection() {
  if(!canEdit() || !selection.size)return;
  const active=state.sheet,views=modelViews(active.modelId);
  const scope=html('fieldset',null,{class:'delete-scope'});scope.append(html('legend',t('remove.from')));
  const current=input('scope','view','radio'),entire=input('scope','model','radio');current.checked=true;
  const options=html('div',null,{class:'delete-options'});
  options.append(field(t('current.view.only'),current,'scope-option'),field(t('entire.model'),entire,'scope-option'));scope.append(options);
  const nested=input('nested',false,'checkbox');
  showDialog(t('delete.selection'),[scope,field(t('include.nested.elements'),nested)],()=>{
    const local=removalSet(active,selection,nested.checked);
    const concepts=new Set(active.nodes.filter(n=>local.has(n.id)).map(n=>n.concept));
    const links=new Set(active.links.filter(l=>local.has(l.id)).map(l=>l.externalId||l.id));
    const plan=[];
    if(entire.checked && nested.checked){
      let count;
      do {
        count=concepts.size;
        for(const view of views){
          const ids=removalSet(view,view.nodes.filter(n=>concepts.has(n.concept)).map(n=>n.id),true);
          for(const n of view.nodes)if(ids.has(n.id))concepts.add(n.concept);
        }
      }while(concepts.size!==count);
    }
    for(const original of views){
      if(current.checked && original.id!==active.id)continue;
      const sheet=editableSheet(original);
      const ids=sheet.id===active.id && current.checked?local:removalSet(sheet,[
        ...sheet.nodes.filter(n=>concepts.has(n.concept)).map(n=>n.id),...sheet.links.filter(l=>links.has(l.externalId||l.id)).map(l=>l.id)],false);
      if(!ids.size)continue;
      if(sheet.readOnly)throw new Error(t('a.selected.item.belongs.to.a.read.only.view'));
      sheet.nodes=sheet.nodes.filter(n=>!ids.has(n.id));
      for(const n of sheet.nodes)if(ids.has(n.parent))n.parent=null;
      sheet.links=sheet.links.filter(l=>!ids.has(l.id));plan.push(sheet);
    }
    if(entire.checked && plan.some(s=>s.id!==active.id && !isCatalog(s)) && !window.confirm(t('also.delete.these.elements.and.relationships.from.every.other.view')))return;
    if(current.checked){
      const inventory=catalogFor(active,views);
      preserveInInventory(active,inventory,local);plan.push(inventory);
    }
    captureDrafts(plan,null,Object.fromEntries(state.sheets.filter(s=>s.modelId===active.modelId).map(s=>[s.id,s.revision])));
    state.sheet=plan.find(s=>s.id===active.id);selection.clear();render();
  },t('action.delete'));
}
$('remove').onclick = removeSelection;
function groupSelection() {
  if (!canEdit()) return;
  const nodes = selectedRoots();
  if (nodes.length < 2) return;
  const frame = bounds(nodes);
  const id = crypto.randomUUID();
  const sameParent = nodes.every(node => node.parent === nodes[0].parent);
  const node = { id, name: 'Group', documentation: '', externalId: '', concept: id, kind: 'Grouping', family: typeFamily(activeProfile(),'Grouping','archimate'),
    parent: sameParent ? nodes[0].parent : null, x: snap(frame.x - 22, false), y: snap(frame.y - 44, false),
    width: frame.width + 44, height: frame.height + 63, style: null, presentation: '', details: { z: 0 } };
  state.sheet.nodes.push(node);
  for (const child of nodes) child.parent = id;
  selection.clear();
  selection.add(id);
  changed();
  renderSelection();
}
$('group').onclick = groupSelection;

function deleteLinks(ids,sheet=state.sheet) {
  const removed = new Set(ids);
  let count;
  do {
    count = removed.size;
    for (const link of sheet.links) if (removed.has(link.source) || removed.has(link.target)) removed.add(link.id);
  } while (removed.size !== count);
  sheet.links = sheet.links.filter(link => !removed.has(link.id));
}

function ungroupSelection() {
  const groups = new Map(selectedRoots().filter(node => node.kind === 'Grouping').map(node => [node.id, node.parent]));
  if (!groups.size) return;
  selection.clear();
  for (const node of state.sheet.nodes) if (groups.has(node.parent)) {
    node.parent = groups.get(node.parent);
    selection.add(node.id);
  }
  state.sheet.nodes = state.sheet.nodes.filter(node => !groups.has(node.id));
  deleteLinks(groups.keys());
  changed();
  renderSelection();
}

function resetRoutes(all = false) {
  let altered = false;
  for (const link of state.sheet.links) {
    if ((!all && !selection.has(link.id)) || !link.route?.points?.length) continue;
    link.route = { ...link.route, points: [] };
    altered = true;
  }
  if (altered) {
    changed();
    renderSelection();
  } else notice(t('the.selected.relationships.have.no.manual.bends'));
}
function changeStack(command) {
  const chosen = selectedRoots();
  const parents = new Set(chosen.map(node => node.parent));
  const ordered = new Set(chosen.map(node => node.id));
  for (const parent of parents) {
    const siblings = state.sheet.nodes.filter(node => node.parent === parent).sort((a, b) => (a.details?.z ?? 0) - (b.details?.z ?? 0));
    const top = command === 'top' || command === 'forward';
    if (command === 'top' || command === 'bottom') {
      siblings.sort((a, b) => (Number(ordered.has(a.id)) - Number(ordered.has(b.id))) * (top ? 1 : -1));
    } else if (top) {
      for (let i = siblings.length - 2; i >= 0; i--) if (ordered.has(siblings[i].id) && !ordered.has(siblings[i + 1].id)) {
        [siblings[i], siblings[i + 1]] = [siblings[i + 1], siblings[i]];
      }
    } else {
      for (let i = 1; i < siblings.length; i++) if (ordered.has(siblings[i].id) && !ordered.has(siblings[i - 1].id)) {
        [siblings[i], siblings[i - 1]] = [siblings[i - 1], siblings[i]];
      }
    }
    siblings.forEach((node, i) => { node.details = { ...node.details, z: i }; });
  }
  changed();
  renderSelection();
}

function renameOnCanvas(id) {
  selection.clear();
  selection.add(id);
  renderSelection();
  const editor = $('inspector').querySelector('[name="name"]');
  editor?.focus();
  editor?.select();
}

function contextAction(label, action, disabled = false) {
  const item = button(label, run(async () => { $('context-menu').hidden = true; await action(); }), { role: 'menuitem' });
  item.disabled = disabled;
  return item;
}
function contextSubmenu(label, actions) {
  const menu = html('details');
  menu.append(html('summary', label), ...actions);
  return menu;
}
canvas.oncontextmenu = event => {
  treePicks=null;
  event.preventDefault();
  if (state.drag?.segmentLayout) { state.drag.deferredMenu = event; return; }
  if (suppressSegmentMenu && event.ctrlKey) return;
  if (!state.sheet) return;
  const id = event.target.closest('[data-node],[data-link]')?.dataset;
  const object = id?.node || id?.link;
  if (!object) {selection.clear();renderSelection()}
  else if (!selection.has(object)) selectId(object, false);
  const nodes = selectedRoots();
  const link = state.sheet.links.some(item => selection.has(item.id));
  const edit = canEdit();
  const menu = $('context-menu');
  const entries = [];
  const selectedNodes=[...selection].map(entity).filter(n=>n?.family);
  const selectedConcepts=[...new Set(selectedNodes.filter(n=>!isAnnotation(n)).map(n=>n.concept))];
  const frame=object&&entity(object),statement=frame?.details?.sequence?.statement;
  if(statement?.startsWith('expandable'))entries.push(contextAction(t(statement==='expandable+'?'sequence.expand':'sequence.collapse'),()=>{
    const data=frame.details.sequence,source=sequenceText(state.sheet);
    const lines=source.split(/\r\n|\r|\n/),at=Number(data.line);
    const next=statement==='expandable+'?'expandable-':'expandable+';
    lines[at]=lines[at].replace(/^([ \t]*)expandable[+-]?/i,'$1'+next);
    state.sheet=applySequence(state.sheet,lines.join(source.match(/\r\n|\r|\n/)?.[0]??'\n'));changed();render();
  },!edit));
  if(!object&&edit)entries.push(contextAction(t('note'),()=>addNode({kind:'Note',family:'annotation'},modelPoint(event))),contextAction(t('space.markdown'),()=>addNode({kind:'MarkdownDocument',family:'markdown'},modelPoint(event))));
  if (object) entries.push(contextAction(t('rename'), () => renameOnCanvas(object), !edit));
  if (nodes.length) {
    if(entries.length)entries.push(html('hr'));
    entries.push(contextAction(t('copy'), () => $('copy').click()),
      contextAction(t('place.another.occurrence'),()=>{copyNodes();pasteNodes(clipboard,true)},!edit),
      contextAction(t('duplicate.independently'), () => { copyNodes(); pasteNodes(clipboard,false); }, !edit),
      contextAction(t('paste.occurrence'), () => $('paste').click(), !edit),contextAction(t('paste.independent.clone'),()=>window.studioCommand('paste-clone'),!edit), html('hr'),
      contextAction(t('merge.duplicates'),()=>mergeSelection(state.sheet.modelId,selectedConcepts,selectedNodes[0].id),!edit || selectedConcepts.length<2),
      contextAction(t('create.relationship'), () => $('connect').click(), !edit),
      contextAction(t('fit.to.contents'),()=>applyArrangement('fit-content'),!edit),
      contextAction(t('group'), groupSelection, !edit || nodes.length < 2),
      contextAction(t('ungroup'), ungroupSelection, !edit || !nodes.some(node => node.kind === 'Grouping')),

      html('hr'),contextSubmenu(t('stacking.order'), [
        contextAction(t('bring.to.front'), () => changeStack('top'), !edit),
        contextAction(t('bring.forward'), () => changeStack('forward'), !edit),
        contextAction(t('send.backward'), () => changeStack('back'), !edit),
        contextAction(t('send.to.back'), () => changeStack('bottom'), !edit)
      ]),
      contextSubmenu(t('align'), [
        contextAction(t('left.edges'), () => applyArrangement('left'), !edit || nodes.length < 2),
        contextAction(t('top.edges'), () => applyArrangement('top'), !edit || nodes.length < 2),
        contextAction(t('distribute.evenly'), () => applyArrangement('horizontal'), !edit || nodes.length < 2)
      ]));
  }
  if(link && !nodes.length){
    const local=diagramOnlyIds(state.sheet);
    const keys=[...new Set([...selection].filter(id=>!local.has(id)).map(entity).filter(Boolean).map(linkKey))];
    entries.push(contextAction(t('merge.duplicates'),()=>mergeRelationships(state.sheet.modelId,keys),!edit || keys.length<2));
  }
  if (link) entries.push(html('hr'),contextAction(t('connect.to.object'), () => $('connect').click(), !edit),
    contextAction(t('clear.selected.connector.bends'), () => resetRoutes(), !edit));
  if(link && !nodes.length)entries.push(contextAction(t('copy'),()=>$('copy').click()),contextAction(t('duplicate.independently'),run(()=>{if(copyNodes())pasteNodes(clipboard,false)}),!edit));
  if(!nodes.length)entries.push(contextAction(t('paste'), () => $('paste').click(), !edit));
  if(link && !nodes.length && object)entries.push(html('hr'),contextAction(t('clear.bends.in.diagram'), () => resetRoutes(true), !edit));
  if(selection.size)entries.push(html('hr'),
    contextAction(selection.size===1 && object?t('delete.arg0', link?t('relationship').toLowerCase():t('element').toLowerCase()):t('delete.selection'), removeSelection, !edit));
  entries.push(html('hr'),contextAction(t('copy.view.png'),run(()=>copyViewPNG(state.sheet))),contextAction(t('sequence.edit'),editSequence,!edit),contextAction(t('fit.diagram.to.window'), fit));
  openTreeMenu(event,entries);
  renderSelection();
};
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('#context-menu')) $('context-menu').hidden = true;
});

// Preserve the platform's editing menu even inside a container with a custom menu.
document.addEventListener('contextmenu',event=>{
  const target=event.target;
  if(target instanceof Element && (target.isContentEditable || target.closest('textarea,input:not([type]),input:is([type=text],[type=search],[type=email],[type=url],[type=tel],[type=password],[type=number])'))){
    event.stopPropagation();
  }else event.preventDefault();
},true);

function editingText(target) { return target instanceof Element && !!target.closest('input,textarea,select,[contenteditable]'); }
function copyNodes(picks=treePicks) {
  const data=picks?.ids.length ? treeClipboard(modelViews(picks.model),picks) :
    state.sheet && copyGraph(state.sheet,selection);
  if(!data?.nodes.length)return null;
  clipboard=data;
  notice(t('selection.copied'));
  return JSON.stringify(data);
}
function copyTree(picks){
  const raw=copyNodes(picks);
  if(raw)navigator.clipboard?.writeText(raw).catch(()=>{});
}
function parseClipboard(raw) {
  try {
    const data = JSON.parse(raw);
    if (data.format !== 'archi-sirius-clipboard' || !Array.isArray(data.nodes) || !Array.isArray(data.links)
        || !data.nodes.length || data.nodes.length > 1000 || data.links.length > 4000) return null;
    if(!data.links.every(l=>l && typeof l.kind==='string' && typeof l.id==='string' && typeof l.source==='string' && typeof l.target==='string'))return null;
    if(new Set([...data.nodes,...data.links].map(item=>item?.id)).size!==data.nodes.length+data.links.length)return null;
    if(data.endpointNodes!=null&&!Array.isArray(data.endpointNodes))return null;
    if (!data.nodes.every(node => node && typeof node.name === 'string' && typeof node.id === 'string'
        && typeof node.kind === 'string' && typeof node.family === 'string'
        && [node.x, node.y, node.width, node.height].every(Number.isFinite))) return null;
    return data;
  } catch { return null; }
}
function pasteNodes(data,reference=true,model=inspectedTree?.kind==='model'?inspectedTree.model:null,point=null) {
  if (!data || state.busy || !model&&!canEdit()) return;
  const views=modelViews(model??state.sheet.modelId);
  if(!views.length || views.some(s=>s.readOnly))throw new Error(t('this.model.is.read.only'));
  const target=model?catalogFor(views[0],views):state.sheet;
  const profile=activeProfile(target);
  data={...data,nodes:data.nodes.map(node=>{
    const family=typeFamily(profile,node.kind,notation(node.family));
    if(!family)throw new Error(t('the.clipboard.contains.a.type.unavailable.in.this.model'));
    return family===node.family?node:{...node,family};
  })};
  const from=bounds(data.nodes),dims=dimensions(),sameSheet=data.sheet===target.id;
  const shift=model?{x:0,y:0}:point?{x:point.x-from.x,y:point.y-from.y}:sameSheet?{x:gridStep,y:gridStep}:
    {x:state.camera.x+(dims.width-from.width)/2-from.x,y:state.camera.y+(dims.height-from.height)/2-from.y};
  const result=preparePaste(data,target,views,{reference,inventory:!!model,shift,position:value=>snap(value,false),
    allowed:(kind,source,to,nodes)=>relationshipChoices(source,to,profile,nodes).some(([k])=>k===kind)});
  target.nodes.push(...result.nodes);target.links.push(...result.links);
  if(model){if(result.nodes.length||result.links.length)commitModelEdit(model,[target]);return}
  selection.clear();treePicks=null;inspectedTree=null;
  for(const id of result.added)selection.add(id);
  if (sameSheet) clipboard = { ...data, nodes: data.nodes.map(node => ({ ...node, x: node.x + shift.x, y: node.y + shift.y })),
    links: data.links.map(link => ({ ...link, route: link.route?.points
      ? { ...link.route, points: link.route.points.map(point => ({ x: point.x + shift.x, y: point.y + shift.y })) } : link.route })) };
  changed();
  renderBlank();
  renderSelection();
  canvas.focus({ preventScroll: true });
}
$('copy').onclick = () => {
  const data = copyNodes();
  if (data) navigator.clipboard?.writeText(data).catch(() => {});
  canvas.focus({ preventScroll: true });
};
$('paste').onclick = run(async () => {
  const data = clipboard ?? (navigator.clipboard ? parseClipboard(await navigator.clipboard.readText().catch(() => '')) : null);
  if (data) pasteNodes(data);
  else notice(t('copy.an.element.or.a.selection.on.the.canvas'));
});
document.addEventListener('copy', event => {
  if (editingText(event.target) || document.querySelector('dialog[open]')) return;
  const data = copyNodes();
  if (!data) return;
  event.clipboardData.setData('text/plain', data);
  event.preventDefault();
});
document.addEventListener('paste', event => {
  if (editingText(event.target) || document.querySelector('dialog[open]') || !canEdit() && inspectedTree?.kind!=='model') return;
  const data = parseClipboard(event.clipboardData.getData('text/plain')) ?? clipboard;
  if (!data) return;
  event.preventDefault();
  run(()=>pasteNodes(data))();
});

document.addEventListener('keyup', event => { if (event.code === 'Space') panCursor(false); });
window.addEventListener('blur', () => { panCursor(false);canvas.removeAttribute('data-panning'); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    $('context-menu').hidden = true;
    for(const menu of document.querySelectorAll('#arrange-menu[open],#layer-menu[open],#app-menus details[open]'))menu.open=false;
    cancelTool();
    updateToolbar();
  }
  if(document.querySelector('dialog[open]')){
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'&&draftEditors.size){event.preventDefault();window.studioCommand('save-changes')}
    return;
  }
  const command = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (command && key === ',') { event.preventDefault(); window.studioCommand('settings'); return; }
  if(!editingText(event.target)&&command){
    if(['+','=','-','0'].includes(key)){event.preventDefault();zoomBy(key==='0'?1/state.camera.zoom:key==='-'?1/1.2:1.2);return}
    if(event.shiftKey&&key==='v'){event.preventDefault();window.studioCommand('paste-clone');return}
    if(event.shiftKey&&key==='d'){event.preventDefault();if(copyNodes())pasteNodes(clipboard,false);return}
  }
  if(command && key==='f'){event.preventDefault();findElements();return}
  if (command && key === 's') { event.preventDefault(); if(event.shiftKey)window.studioCommand('save-project');else $('save-changes').click(); return; }
  if (editingText(event.target)) return;
  if (!command && key.startsWith('arrow') && focusedLabel && state.sheet && selection.has(focusedLabel) && canEdit() && (event.target===canvas || canvas.contains(event.target) || event.target===document.body)) {
    const item=entity(focusedLabel);
    const element=Array.from(canvas.querySelectorAll('[data-label-node],[data-label-link]')).find(el=>(el.dataset.labelNode??el.dataset.labelLink)===focusedLabel);
    if(item && element){
      const step=event.altKey?1:gridStep, x=key==='arrowleft'?-step:key==='arrowright'?step:0, y=key==='arrowup'?-step:key==='arrowdown'?step:0;
      const format=item.details?.text??{}, placement={...format.placement};
      let position=format.position;
      if(item.family){placement.side=element.dataset.side;placement.dx=(placement.dx??0)+x;placement.dy=(placement.dy??0)+y}
      else {
        const projected=projectLabel(state.layouts.get(item.id).points,{x:Number(element.getAttribute('x'))+x,y:Number(element.getAttribute('y'))+6+y});
        position=projected.position;Object.assign(placement,{dx:projected.dx,dy:projected.dy});
      }
      item.details={...item.details,text:{...format,position,placement}};
      event.preventDefault();changed();renderSelection();return;
    }
  }
  if (command && (key === 'z' || key === 'y')) {
    event.preventDefault();
    undoRedo(key === 'y' || event.shiftKey);
    return;
  }
  if (command && key === 'a' && state.sheet) {
    event.preventDefault();
    selection.clear();
    for (const node of state.sheet.nodes) selection.add(node.id);
    renderSelection();
    return;
  }
  if (event.code === 'Space' && (event.target===document.body || canvas.contains(event.target))) { event.preventDefault(); panCursor(true); }
  if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeSelection(); }
  if (event.key === 'F2' && selection.size === 1) { event.preventDefault(); renameOnCanvas(selection.values().next().value); }
});
function applyArrangement(command) {
  if(!canEdit())return;
  if(command==='relations'){
    const count=addModelRelationships(state.sheet,modelViews(state.sheet.modelId),selection);
    if(count){changed();renderSelection()}notice(t('relationships.added.arg0', count));return;
  }
  if(command==='appearance'){
    const [first,...others]=[...selection].map(entity).filter(Boolean);
    if(!first || !others.length){notice(t('select.a.source.and.at.least.one.target'));return}
    for(const item of others){
      if(item.family && first.family){item.style={...first.style,fill:first.style?.fill??tone(first.family,first.kind)[0]};item.presentation=first.presentation}
      const text=structuredClone(first.details?.text??{});
      for(const key of ['font','size','bold','ink'])if(text[key]==null && first.style?.[key]!=null)text[key]=first.style[key];
      delete text.position;
      item.details={...item.details,text:{...text,position:item.details?.text?.position}};
      if(Boolean(item.family)===Boolean(first.family))item.details.line=structuredClone(first.details?.line??null);
    }
    changed();renderSelection();return;
  }
  if (!canEdit()) return;
  if (arrange(state.sheet, selection, command, activeProfile().groups.map(group => group.key))) {
    if(['grid','flow','sequence','layers','layers-compact','layers-columns','layers-aligned','layers-connected'].includes(command)){
      state.sheet.appearance.layout=command;
      layoutSelections.set(state.sheet.id,new Set(selection));
    }
    changed();
    renderSelection();
  } else notice(t('select.at.least.two.elements'));
}
$('arrange-menu').onclick = event => {
  const command = event.target.dataset.arrange;
  if (!command) return;
  event.currentTarget.open=false;
  applyArrangement(command);
};
function viewSettings(sheet) {
  const appearance = sheet.appearance;
  const settings = html('fieldset', null, {class:'view-settings','aria-label':t('view.settings')});
  const spacing = input('spacing', appearance.spacing, 'number');
  Object.assign(spacing, { min: '16', max: '160', required: true });
  const interval=input('grid-step',appearance.gridStep??defaultGridStep,'number');
  Object.assign(interval,{min:'1',max:'64',step:'1',required:true});
  const grid = input('grid', appearance.grid, 'checkbox');
  const typeNames=input('archimate-type-names',!!appearance.typeNames,'checkbox');
  const routeMode = select([['straight', t('straight')], ['orthogonal', t('orthogonal')],
    ['smart', t('automatic.obstacle.avoidance')], ['smooth', t('rounded.corners.with.obstacle.avoidance')]], routing(appearance), 'routing');
  settings.oninput = ({target}) => {
    if (state.sheet !== sheet || !canEdit() || !target.checkValidity()) return;
    if (target === spacing) {
      appearance.spacing = spacing.valueAsNumber;
      if (appearance.layout) arrange(sheet, layoutSelections.get(sheet.id) ?? new Set(), appearance.layout, activeProfile().groups.map(g=>g.key));
    } else if (target === interval) {
      appearance.gridStep = interval.valueAsNumber;
      setGridStep(appearance.gridStep);
    } else if (target === grid) appearance.grid = grid.checked;
    else if (target === typeNames) appearance.typeNames=typeNames.checked;
    else if (target === routeMode) {
      appearance.routing = routeMode.value;
      appearance.orthogonal = routeMode.value !== 'straight';
    }
    changed(sheet.id + ':' + target.name);
    renderCanvas();
    renderNavigator();
  };
  const version=select(Object.keys(state.catalog.profiles).map(v=>[v,'ArchiMate '+v]),activeProfile(sheet).version,'archimate-version');
  version.onchange=run(()=>{
    const target=version.value;version.value=activeProfile(sheet).version;
    const candidate=profileFor(state.catalog,target);
    if(sheet.nodes.some(n=>!candidate.groups.some(g=>g.key===n.family&&g.types.includes(n.kind)))||
       sheet.links.some(l=>!relationshipChoices(entity(l.source),entity(l.target),candidate,sheet.nodes).some(([k])=>k===l.kind))){
      notice(t('space.profile.conflict'),true);return;
    }
    sheet.archimateVersion=target;cancelTool();changed();render();
  });
  settings.append(field(t('notation.version'),version),
    field(t('canvas.grid'), grid, 'check-field'),field(t('show.archimate.type.names'),typeNames,'check-field'),
    field(t('grid.step.px'), interval), field(t('connector.routing'), routeMode),
    
    field(t('layout.spacing.px'), spacing),button(t('arrange.on.grid'),()=>applyArrangement('grid'))
  );
  return settings;
}

function modelSheets() {
  return visibleSheets().filter(s=>s.modelId===state.sheet?.modelId).map(draftTarget);
}
function pick(title, options, initial, action) {
  if (!options.length) {notice(t('no.options.available'));return}
  const control=select(options,initial??options[0][0],'choice');
  showDialog(title,[field(t('selection'),control)],v=>action(v.get('choice')),t('choose'));
}
function editSequence(){
  if(!canEdit())return;
  const sheet=state.sheet;
  const area=html('textarea',sequenceText(sheet),{name:'sequence-source',rows:20,spellcheck:'false',class:'sequence-source',maxlength:3000000});
  const choices=select([['',t('sequence.syntax')],...snippets.map((s,i)=>[String(i),s.split('\n')[0]])],'','sequence-insert');
  choices.onchange=()=>{if(choices.value==='')return;area.setRangeText(snippets[+choices.value]+'\n',area.selectionStart,area.selectionEnd,'end');choices.value='';area.focus()};
  showDialog(t('sequence.source'),[field(t('sequence.syntax'),choices),area],()=>{
    if(state.sheet?.id!==sheet.id)return;
    state.sheet=applySequence(sheet,area.value);selection.clear();changed();render();
  },t('sequence.apply'));area.focus();
}
function reviewExchange(sheets,format){
  const omitted=new Set();
  for(const sheet of sheets){
    const nodes=sheet.nodes.filter(n=>notation(n.family)===format||format==='archimate'&&isAnnotation(n));
    const ids=new Set(nodes.map(n=>n.id));
    let previous;
    do{previous=ids.size;for(const l of sheet.links)if(ids.has(l.source)&&ids.has(l.target)&&(format!=='sequence'||message(l.kind)))ids.add(l.id)}while(ids.size!==previous);
    for(const item of [...sheet.nodes,...sheet.links])if(!ids.has(item.id))omitted.add(sheet.name+' / '+(item.name||title(item.kind))+' ('+title(item.kind)+')');
  }
  return !omitted.size||confirm(t('space.loss')+'\n\n'+[...omitted].join('\n'));
}
function exportView(format) {
  if(format==='archimate'||format==='archi'){
    const sheets=modelViews(inspectedTree?.model??state.sheet?.modelId??inspectedModel).map(draftTarget);
    if(!sheets.length)return notice(t('no.options.available'));
    const options=[['model',t('exchange.whole.model')],...sheets.filter(s=>!isCatalog(s)).map(s=>[s.id,s.name])];
    const write=(views,id)=>{
      if(!reviewExchange(views.filter(s=>id==='model'||s.id===id),'archimate'))return false;
      const native=format==='archi',xml=native?archiDocument(views):exchangeDocument(views,id==='model'?null:id);
      const name=id==='model'?views[0].modelName:views.find(s=>s.id===id).name;
      return saveFile(new Blob([xml],{type:'application/xml'}),filename(name)+(native?'.archimate':'.xml'));
    };
    const save=id=>{
      if(sheets.every(sheet=>activeProfile(sheet).version===state.catalog.defaultVersion))return write(sheets,id);
      setTimeout(run(()=>convertWithReview(sheets,state.catalog.defaultVersion,v=>write(v,id),true)),0);
    };
    return pick(t('export.archimate'),format==='archi'?options.slice(0,1):options,'model',save);
  }
  const exporters={sequence:[sequenceText,'txt'],drawio:[drawioXML,'drawio']};
  const sheets=modelSheets().filter(s=>!isCatalog(s)).filter(s=>format==='drawio'||s.nodes.some(n=>notation(n.family)===format || format==='archimate' && isAnnotation(n)));
  const preferred=sheets.find(s=>s.id===state.sheet?.id)??sheets[0];
  pick(t('export.view'),sheets.map(s=>[s.id,s.name]),preferred?.id,async id=>{
    const sheet=sheets.find(s=>s.id===id);
    const [convert,extension]=exporters[format];
    const write=view=>saveFile(new Blob([convert(view)],{type:format==='sequence'?'text/plain':'application/xml'}),filename(view.name)+'.'+extension);
    if(format!=='sequence'||reviewExchange([sheet],format))await write(sheet);
  });
}
$('sequence-file').onchange=run(async e=>{
  const file=e.target.files[0]; e.target.value=''; if(!file)return;
  if(file.size>3000000) throw new Error(t('text.diagram.exceeds.3.mb'));
  const model=readSequence(await file.text(),'Sequence diagram');
  await importModel(new File([JSON.stringify({format:'archi-sirius-model',version:1,models:packModels(model.sheets)})],file.name+'.archisirius'),'model');
  remember('path.'+state.sheet.id,window.studioPickedPath??file.name);
});
function cutSelection() {
  if (!canEdit() || !selection.size || !copyNodes(null)) return;
  const view=editableSheet(state.sheet),inventory=catalogFor(view,modelViews(view.modelId));
  const ids=removalSet(view,[...selection],true);
  preserveInInventory(view,inventory,ids);
  view.nodes=view.nodes.filter(n=>!ids.has(n.id));view.links=view.links.filter(l=>!ids.has(l.id));
  state.sheet=view;selection.clear();captureDrafts([view,inventory]);render();
}
document.addEventListener('cut',event=>{
  if(editingText(event.target)||document.querySelector('dialog[open]')||!canEdit()||!selection.size)return;
  cutSelection();
  if(clipboard){event.clipboardData.setData('text/plain',JSON.stringify(clipboard));event.preventDefault()}
});
window.studioCommand=run(async command=>{
  if(state.busy)return;
  if(['copy','cut','paste','all'].includes(command)&&editingText(document.activeElement)){
    document.execCommand(command==='all'?'selectAll':command);return;
  }
  if(command==='space-references'){
    if(refreshAnalysis?.())return;
    refreshAnalysis=analysisPanel(()=>({sheets:allProjectViews(),docs:documentsByProject.get(state.project?.id)??[],
      ids:inspectedTree?.id?[inspectedTree.id]:treePicks?[...treePicks.ids,...(treePicks.otherIds??[])]:[...selection].map(entity).filter(Boolean).map(n=>n.family?n.concept:linkKey(n)),
      goto:(sheet,item)=>{chooseSheet(sheet);selectId(item.id,false);renderSelection()},openDoc:doc=>openSpaceDocument(doc)}));
    return;
  }
  if(command==='sequence-source')return editSequence();
  if(command==='close-project')return closeProject();
  if(['save-changes','vault-save','file-save'].includes(command)&&draftEditors.size){
    if(command==='file-save')return saveFileProject();
    if(command==='vault-save')return synchronize(true);
    return saveChanges();
  }
  if(document.querySelector('dialog[open]') || state.busy)return;
  if(command==='save-changes')return saveChanges();
  if(command==='settings')return openSettings();
  if(command==='appearance' && state.sheet){
    selection.clear();treePicks=null;inspectedTree=null;
    renderSelection();showPanel('visual');
    $('visual-properties').querySelector('.view-settings input')?.focus();
    return;
  }
  if(command.startsWith('documents-'))return openDocuments(libraryApi,sections[Number(command.slice(10))]);
  if(command==='project-file')return pickProject();
  if(command==='save-project')return chooseProjectDestination();
  if(command==='file-save')return saveFileProject();
  if(command==='database-connection')return connectionDialog();
  if(command==='local-new'||command==='vault-new')return newProjectDialog(command==='local-new'?'local':'database');
  if(command==='upload-project')return uploadProject();
  if(command==='vault-save'||command==='reload-project')return synchronize(command==='vault-save');
  if(command==='export-project-zip')return saveProjectFile('zip',null,null,true);
  if(command==='open-project-zip')return $('project-file').click();
  if(command.startsWith('panel-')) return togglePanel(command.slice(6));
  if(command.endsWith('-export')) return exportView(command.split('-')[0]);
  switch(command) {
    case 'open-stored-project':return chooseStoredProject();
    case 'reset-layout':return resetPanels();
    case 'close-model':{const id=state.sheet?.modelId??inspectedModel;if(modelViews(id).length)closeModelViews(id);return}
    case 'new-view':return requestCanvas(inspectedTree?.kind==='model'?inspectedTree.model:state.sheet?.modelId??inspectedModel??spaceData().rootModel);
    case 'paste-clone':{const data=clipboard??parseClipboard(await navigator.clipboard?.readText().catch(()=>''));if(data)pasteNodes(data,false);return}
    case 'clone':if(copyNodes())pasteNodes(clipboard,false);return;
    case 'close-all':return closeModelViews(null);
    case 'find-element':return findElements();
    case 'delete-model':return deleteModel(inspectedModel??state.sheet?.modelId);
    case 'cut':cutSelection();if(clipboard)await navigator.clipboard?.writeText(JSON.stringify(clipboard)).catch(()=>{});return;
    case 'all':for(const n of state.sheet?.nodes??[])selection.add(n.id);renderSelection();return;
    default:$(command)?.click();
  }
});
function allProjectViews(){
  const map=new Map(state.sheets.map(s=>[s.id,s]));
  for(const {sheet} of projectDrafts())map.set(sheet.id,sheet);
  return [...map.values()].filter(s=>!s.deleted);
}
const libraryApi={
  documents:library,
  project:()=>state.project,allViews:allProjectViews,views:()=>allProjectViews().filter(s=>!isCatalog(s)),saveFile,filename,refreshTree:docs=>{documentsByProject.set(state.project.id,docs);renderDiagramList()},
};
function archive(operation,data){
  return operation==='pack'?packModels(data):unpackModels(data,state.catalog.profiles);
}
function saveFileProject(){
  if(!state.project)throw new Error(t('open.a.project.first'));
  const location=projectLocations.get(state.project.id);
  return location?saveProjectFile(location.mode,location.dir,location.token):chooseProjectDestination();
}
function chooseProjectDestination(){
  if(!state.project)throw new Error(t('open.a.project.first'));
  if(window.webkit?.messageHandlers?.projectDirectory)return saveProjectFile();
  if(!window.showDirectoryPicker)return saveProjectFile('zip');
  const panel=surface(t('save.project.file'));
  const destination=select([['folder',t('project.folder')],['zip',t('download.project.folder.as.zip')]],'folder','destination');
  return new Promise(resolve=>{
    panel.dialog.addEventListener('close',()=>resolve(false),{once:true});
    panel.body.append(field(t('destination'),destination),action(t('save'),async()=>{
      const mode=destination.value;
      let dir;
      try{if(mode==='folder')dir=await window.showDirectoryPicker({mode:'readwrite'})}
      catch(error){if(error.name==='AbortError')return;throw error}
      const saved=await saveProjectFile(mode,dir);
      resolve(saved);panel.dialog.close();
    }));
  });
}
function pickProject(){
  const native=window.webkit?.messageHandlers?.projectDirectory;
  if(native)return native.postMessage({action:'open'}).then(async result=>{
    if(!result)return;
    const manifest=JSON.parse(result.manifest);
    await restoreProject(await readDirectory(manifest,path=>result.files[path]),result.name,{mode:'native',token:result.token});
  });
  if(!window.showDirectoryPicker)return $('project-folder').click();
  return window.showDirectoryPicker({mode:'readwrite'}).then(async dir=>{
    const names=[];
    for await(const [name,item] of dir)if(item.kind==='file'&&name==='space.json')names.push(name);
    if(names.length!==1)throw new Error(t('choose.a.space.folder'));
    const name=names[0],manifest=JSON.parse(await readDirectoryFile(dir,name));
    await restoreProject(await readDirectory(manifest,(path,ref)=>readDirectoryFile(dir,path,ref)),name,{mode:'folder',dir});
  }).catch(error=>{if(error.name!=='AbortError')throw error});
}
async function saveProjectFile(mode,dir,token,exportOnly=false){
  if(dir?.requestPermission && await dir.requestPermission({mode:'readwrite'})!=='granted')throw new Error(t('grant.write.access.to.the.project.folder.or.use.project'));
  if(!state.project)throw new Error(t('open.a.project.first'));
  const owner=state.project;
  for(const editor of draftEditors.values())if(editor.dirty())await editor.save();
  if(state.project?.id!==owner.id)throw new Error(t('the.active.project.changed.during.save'));
  state.busy=true;render();
  const unlock=savingDialog();
  try {
    const session=sessions.get(owner.id),views=structuredClone(allProjectViews());
    const entry=await library('documents/'+owner.id);
    const transport=entry.data.transport,project=transport?.project??owner.id;
    const models=transport?.models??{};
    const documents=remapDocuments(entry.data,owner.id,project,models);
    const modelFiles=Object.fromEntries(views.map(s=>[models[s.modelId]??s.modelId,bundleFilename(owner.id,s.modelId)]));
    const sheets=views.map(s=>({...s,modelId:models[s.modelId]??s.modelId}));
    const source=session.source;
    if(source)source.pending=!equal(source.base,frame(owner,sheets,documents));
    const modified=isDirty()||!owner.modified?new Date().toISOString():owner.modified;
    const bundle=projectDirectory({project,name:owner.name,description:owner.description,modified,models:await archive('pack',sheets),documents:{revision:entry.revision,data:documents},source},transport?.missing,modelFiles);
    const name='space.json';
    if(mode==='folder'){await writeDirectory(dir,name,bundle.manifest,bundle.files);projectLocations.set(owner.id,{mode,dir})}
    else if(mode==='zip'){
      const {zipProject}=await import('./vendor/project-zip.js');
      if(await saveFile(new Blob([zipProject(name,bundle.manifest,bundle.files)],{type:'application/zip'}),name+'.zip')===false)return false;
    }else{
      const result=await window.webkit.messageHandlers.projectDirectory.postMessage({action:'save',name,token:token??'',
        manifest:JSON.stringify(bundle.manifest,null,2),files:JSON.stringify(Object.fromEntries(bundle.files))});
      if(!result)return false;
      remember(fileNameKey(owner.id),result.name);
      projectLocations.set(owner.id,{mode:'native',token:result.token});
    }
    if(!exportOnly){
      historyAfterSave(state.sheets,views,projectDrafts());
      state.sheets=session.sheets=views;
      for(const {sheet} of projectDrafts())drafts.delete(draftKey(sheet.id));
      owner.modified=modified;
      session.savedDocuments=structuredClone(entry.data);session.docsDirty=false;session.newFile=false;session.savedName=owner.name;session.savedDescription=owner.description;
    }
    notice(exportOnly?t('project.archive.exported'):t('working.copy.saved'));return true;
  }finally{unlock();state.busy=false;render()}
}
$('project-folder').onchange=run(async event=>{
  const files=new Map([...event.target.files].map(f=>[f.webkitRelativePath.split('/').slice(1).join('/'),f]));
  event.target.value='';
  const manifests=[...files.keys()].filter(path=>!path.includes('/') && path==='space.json');
  if(manifests.length!==1)throw new Error(t('choose.a.space.folder'));
  const name=manifests[0],manifest=JSON.parse(await files.get(name).text());
  await restoreProject(await readDirectory(manifest,(path,ref)=>readEntry(files.get(path),ref)),name);
});
$('project-file').onchange=run(async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  if(file.name.toLowerCase().endsWith('.zip')){
    const {openProjectZip}=await import('./vendor/project-zip.js');
    const zip=openProjectZip(new Uint8Array(await file.arrayBuffer()),t);
    validateManifest(zip.manifest);
    return restoreProject(await readDirectory(zip.manifest,zip.readFiles(zip.manifest.files)),zip.name);
  }
  throw new Error(t('choose.open.project.project.folder.to.grant.access.to.the'));

});
async function restoreProject(b,name,location){
  if(b.format!=='archi-sirius-space'||b.version!==1||!Array.isArray(b.models)||!b.documents?.data)throw new Error(t('choose.an.archi.sirius.project.file'));
  b.sheets=await archive('unpack',b.models);
  if(b.source&&(!b.source.base?.views||!b.source.id||!b.source.repository))throw new Error(t('invalid.project.database.source'));
  const open=sessions.get(b.project);
  if(open)throw new Error(t('this.project.is.already.open.close.it.before.opening.another'));
  const project={id:b.project||crypto.randomUUID(),name:b.name||'Imported project',description:b.description??'',modified:b.modified,file:true};
  const data=remapDocuments(b.documents.data,b.project,project.id,{});
  if(b.missing?.length)data.transport={project:project.id,missing:b.missing};
  const session=sessionFor(project,b.sheets,{revision:b.documents.revision??0,data});
  session.source=b.source;
  if(session.source)session.source.pending=!equal(session.source.base,frame(project,b.sheets,b.documents.data));
  state.projects.push(project);
  if(location)projectLocations.set(project.id,location);
  remember(fileNameKey(project.id),name);
  for(const [id,file] of Object.entries(b.modelFiles??{}))remember(fileNameKey(project.id,id),file);
  await openProject(project,true);
  if(b.missing?.length)showDialog(t('project.opened.with.missing.files'),[html('pre',b.missing.map(ref=>ref.path).join('\n'))],()=>{},t('ok'));
  else notice(t('project.file.opened'));
}
async function setupMenus(refresh=false){
  for(const el of document.querySelectorAll('button,input,select,textarea,summary')) {
    if(!el.title)el.title=el.getAttribute('aria-label')||el.placeholder||el.textContent.trim();
  }
  canvas.title=t('drag.empty.space.to.select.hold.space.and.drag.to');
  canvas.setAttribute('aria-description',canvas.title);
  const track=iconControl($('track-selection'),'track',t('track.canvas.selection.in.the.project.tree'));
  track.setAttribute('aria-pressed',String(trackSelection));
  track.onclick=()=>{
    if(trackSelection)treePicks={model:state.sheet?.modelId,ids:[...selection].map(id=>entity(id)?.concept).filter(Boolean)};
    else treePicks=null;
    trackSelection=!trackSelection;remember('track-selection',String(trackSelection));track.setAttribute('aria-pressed',String(trackSelection));renderDiagramList();
  };
  $('tree-search').oninput=renderDiagramList;
  for(const el of document.querySelectorAll('.toolbar > button, #arrange-menu > summary, #new-diagram')) {
    const icon=el.id==='new-diagram'?'add':el.id||'arrange';
    const key=el.getAttribute('data-i18n-title') || el.getAttribute('data-i18n-aria-label') || el.dataset.i18n || el.querySelector('[data-i18n]')?.dataset.i18n || el.dataset.iconLabel;
    if(key){el.dataset.iconLabel=key;delete el.dataset.i18n;}
    iconControl(el,icon,key?t(key):el.title);
  }
  if(!refresh)document.addEventListener('pointerdown',event=>{
    for(const menu of document.querySelectorAll('#arrange-menu[open],#layer-menu[open],#app-menus details[open]'))if(!menu.contains(event.target))menu.open=false;
  });
  if(window.webkit?.messageHandlers?.saveExport){if(!refresh)setupPanels();return}
  const groups=await request('/archistudio/menus.json');
  function menuGroup(name,entries,nested=false){
    const root=html('details'),menu=html('div',null,{class:'menu'});
    root.append(html('summary',name),menu);
    root.ontoggle=()=>{if(root.open)for(const other of root.parentNode?.children??[])if(other!==root&&other.tagName==='DETAILS')other.open=false};
    for(const [label,id] of entries){
      if(!id){menu.append(html('hr'));continue}
      if(id.startsWith('@')){menu.append(menuGroup(t(label),groups[id.slice(1)],true));continue}
      const item=button(t(label),()=>{for(const d of $('app-menus').querySelectorAll('details[open]'))d.open=false;window.studioCommand(id)});
      if(['file-save','export-project-zip','upload-project','close-project','vault-save','reload-project'].includes(id))
        item.dataset.projectCommand=id==='reload-project'?'vault-reload':id;
      menu.append(item);
    }
    if(nested)root.className='storage-submenu';
    return root;
  }
  $('app-menus').replaceChildren();
  for(const name of ['Archi Sirius','Project','Edit','Library','Analytics','Window'])$('app-menus').append(menuGroup(name==='Project'?t('space.space'):displayLabel(name),groups[name]));
  lastMenuSource=null;updateProjectMenus();if(!refresh)setupPanels();
}
function chooseTool(kind, family) {
  if (!canEdit() || !activeProfile().groups.some(g=>g.key===family && g.types.includes(kind))) return;
  state.tool = {kind, family};
  state.linkFrom = null;
  rememberTool(state.tool);
  updateToolbar();
}
function recentToolsKey() {
  return 'recent-tools.' + state.project.id + '.' + state.sheet.id;
}
function rememberTool(tool){
  const mode=tool.family==='annotation'?'annotation':notation(tool.family);
  const history=readTools();
  const recent=history.filter(x=>(x.family==='annotation'?'annotation':notation(x.family))===mode && x.kind!==tool.kind);
  recent.unshift({kind:tool.kind,family:tool.family});
  const entries=[...recent.slice(0,12),...history.filter(x=>(x.family==='annotation'?'annotation':notation(x.family))!==mode)];
  remember(recentToolsKey(),JSON.stringify(entries));
  renderTools();
  return entries;
}
function recentLinkKey() {
  return recentToolsKey()+'.relationships.'+activeProfile().version;
}
function recentLinks(){
  if(!state.sheet)return [];
  try{return JSON.parse(recall(recentLinkKey())) ?? []}catch{return []}
}
function readTools(){
  if (!state.sheet) return [];
  const valid=t=>activeProfile().groups.some(g=>g.key===t.family && g.types.includes(t.kind));
  const fallback = (state.sheet.details?.recentTypes ?? []).filter(valid);
  try {
    const entries = JSON.parse(recall(recentToolsKey()));
    if (Array.isArray(entries)) return entries.filter(valid).slice(0,84);
  } catch {}
  return fallback;
}
function renderTools(){
  const bar=$('recent-tools');
  const entries=readTools();
  const relationships=recentLinks();
  bar.hidden=!entries.length && !relationships.length;
  bar.replaceChildren();
  for(const mode of ['archimate','bpmn','sequence','free','markdown','annotation','erd']){
    const group=entries.filter(e=>(e.family==='annotation'?'annotation':notation(e.family))===mode);
    if(!group.length)continue;
    if(bar.children.length)bar.append(html('span',null,{class:'tool-separator'}));
    for(const {kind,family} of group)bar.append(paletteItem(kind,family,title(kind),()=>chooseTool(kind,family),'recent-kind'));
  }
  if(relationships.length && entries.length)bar.append(html('span',null,{class:'tool-separator'}));
  for(const kind of relationships){
    const b=button(null,()=>startConnection(kind),
      {class:'recent-kind',title:t('connect.using.arg0', title(kind)),'aria-label':t('connect.using.arg0', title(kind))});
    b.append(relationshipIcon(kind));bar.append(b);
  }
}

run(async () => {
  state.catalog=await request('/archistudio/catalog.json');
  render();
  await setupMenus();fit();
})();

document.addEventListener('sequenceicons',()=>{if(state.sheet){renderCanvas();renderNavigator()}});

function spaceData(){return sessions.get(state.project?.id)?.docs.data??{}}
function metadataChanged(){
  const session=sessions.get(state.project.id);
  session.docsDirty=true;session.docs.revision++;
  documentsByProject.set(state.project.id,session.docs.data.documents??[]);
  saveIndicator();
}
function nodeAssessment(id){
  const data=spaceData();
  return assessments(data.assessments?.[id],value=>{
    data.assessments={...data.assessments,[id]:value};metadataChanged();renderDiagramList();
  },navigateSpaceReference);
}
function editSemanticAttributes(item,patch){
  const views=[];
  for(const source of visibleSheets()){
    const sheet=draftTarget(source);
    const matches=item.family?sheet.nodes.filter(n=>n.concept===item.concept):sheet.links.filter(l=>linkKey(l)===linkKey(item));
    if(!matches.length)continue;
    for(const n of matches)n.details={...n.details,attributes:{...n.details?.attributes,...patch}};
    views.push(sheet);
  }
  if(views.length)captureDrafts(views);
  renderCanvas();
}
function createMarkdown(name,spaceId){
  const doc={id:crypto.randomUUID(),title:name,spaceId,section:'solutions',body:'',status:'Draft',views:[],revisions:[]};
  const data=spaceData();(data.documents??=[]).push(doc);metadataChanged();return doc;
}
function spaceMenu(parent){
  const entries=[contextAction(t('space.attach'),()=>attachFile(parent)),contextAction(t('space.new'),()=>namedDialog(t('space.new'),'',name=>createSpace(name,parent))),contextAction(t('space.new.markdown'),()=>namedDialog(t('space.new.markdown'),'',name=>{
    const doc=createMarkdown(name,parent);renderDiagramList();setTimeout(run(()=>openSpaceDocument(doc)),0);
  }))];
  const archived=Object.entries(spaceData().assessments??{}).filter(([,a])=>a.visibility==='Archived');
  if(archived.length)entries.push(contextAction(t('space.restore'),()=>{
    const names=new Map();
    for(const s of visibleSheets()){names.set(s.modelId,s.modelName);names.set(s.id,s.name);for(const i of [...s.nodes,...s.links])names.set(i.family?i.concept:linkKey(i),i.name||title(i.kind))}
    for(const d of spaceData().documents??[])names.set(d.id,d.title);
    pick(t('space.restore'),archived.map(([id])=>[id,names.get(id)||id]),archived[0][0],id=>{spaceData().assessments[id].visibility='Visible';metadataChanged();render()});
  }));
  if(!parent)entries.unshift(contextAction(t('new.view'),()=>requestCanvas(spaceData().rootModel)));
  if(parent){
    const parents=spaceData().parents??{};
    const target=new Map(visibleSheets().map(s=>[s.modelId,s.modelName]));
    for(const id of target.keys()){
      let cur=id;const seen=new Set();
      while(cur&&!seen.has(cur)){if(cur===parent){target.delete(id);break}seen.add(cur);cur=parents[cur]}
    }
    entries.push(contextAction(t('space.copy'),()=>cloneChildSpace(parent)));
    entries.push(contextAction(t('space.move'),()=>pick(t('space.move'),[['',state.project.name],...target],parents[parent]??'',id=>{
      spaceData().parents={...parents,[parent]:id||null};metadataChanged();renderDiagramList();
    })));
  }
  return entries;
}
function documentMenu(doc){
  return [referenceAction('document',doc.id,doc.title),contextAction(t('open.document'),run(()=>openSpaceDocument(doc))),contextAction(t('action.delete'),()=>confirmRemoval(new Set(),[doc.id],doc.spaceId)),
    contextAction(t('rename'),()=>namedDialog(t('rename'),doc.title,name=>setDocumentName(state.project.id,doc,name))),
    contextAction(t('clone.independently'),()=>{const copy=structuredClone(doc);copy.id=crypto.randomUUID();spaceData().documents.push(copy);metadataChanged();renderDiagramList()}),
    contextAction(t('space.move'),()=>pick(t('space.move'),[['',state.project.name],...new Map(visibleSheets().map(s=>[s.modelId,s.modelName]))],doc.spaceId??'',id=>{doc.spaceId=id||null;metadataChanged();renderDiagramList()})),
    contextAction(t('status.Archived'),()=>{const data=spaceData();data.assessments={...data.assessments,[doc.id]:{...data.assessments?.[doc.id],visibility:'Archived'}};metadataChanged();renderDiagramList()})];
}
async function openSpaceDocument(doc,node=null){
  const owner=state.project.id,key=owner+'/'+doc.id;
  if(documentPanels.has(key)){documentPanels.get(key).activate();return}
  const {exportDocument}=await import('./vendor/editor.js');
  if(state.project?.id!==owner)return;
  const box=html('section',null,{class:'inline-markdown'}),head=html('header'),host=html('div'),toolbar=html('div',null,{class:'library-actions'});
  const heading=html('strong',doc.title);
  function close(redraw=true){documentPanels.delete(key);editor.destroy();box.remove();if(redraw)renderOpenViews()}
  function activate(){inspectTree({kind:'document',id:doc.id});revealTreeRow($('diagrams').querySelector('[data-tree-key="document/'+CSS.escape(doc.id)+'"]'));document.body.append(box);editor.focus()}
  head.append(heading,button(t('close'),close));
  box.append(head,toolbar,host);document.body.append(box);
  box.addEventListener('click',e=>{const href=e.target.closest('a')?.getAttribute('href');if(href?.startsWith('archisirius://')){e.preventDefault();navigateSpaceReference(href)}});
  const rect=node?canvas.querySelector('[data-node="'+CSS.escape(node.id)+'"]')?.getBoundingClientRect():null;
  box.style.left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,rect?.left??innerWidth*.25))+'px';
  box.style.top=Math.max(8,Math.min(innerHeight-460,rect?.top??innerHeight*.12))+'px';
  const purpose=select(sections.map(k=>[k,t('documents.'+k)]),doc.section,'purpose');purpose.onchange=()=>{const current=spaceData().documents.find(d=>d.id===doc.id);if(current){current.section=purpose.value;metadataChanged()}};
  toolbar.append(field(t('space.purpose'),purpose));
  const editor=await mountMarkdown(host,doc.body??'',{insertCanvas:()=>insertCanvas()});
  documentPanels.set(key,{id:doc.id,owner,box,heading,close,activate});renderOpenViews();
  editor.on('change',()=>{
    if(state.project?.id!==owner)return;
    const current=spaceData().documents?.find(d=>d.id===doc.id);if(!current)return;
    current.body=editor.getMarkdown();metadataChanged();renderCanvas();
  });
  const canvases=visibleSheets().filter(s=>!isCatalog(s));
  function insertCanvas(){pick(t('space.insert.canvas'),canvases.map(s=>[s.id,s.name]),state.sheet?.id,id=>{
    const sheet=canvases.find(s=>s.id===id);editor.setMarkdown(editor.getMarkdown()+'\n\n!['+sheet.name+'](archisirius://canvas/'+id+')');
    const {scene,frame}=publicationScene(sheet,spaceData().documents);const preview=svg('svg',{width:'100%',viewBox:[frame.x,frame.y,frame.width,frame.height].join(' ')});preview.append(scene);box.append(preview);
  })}
  toolbar.append(button(t('documents.manage'),run(async()=>{
    close();const current=spaceData().documents.find(d=>d.id===doc.id);
    if(current)await openDocuments(libraryApi,current.section,current.id);
  })));
  for(const format of ['DOCX','PDF'])toolbar.append(button(format,run(async()=>{
    const source={...doc,body:editor.getMarkdown()},assets={...spaceData().assets};
    for(const sheet of canvases){
      const uri='archisirius://canvas/'+sheet.id;
      if(!source.body.includes(uri))continue;
      const image=await base64Image(await png(sheet,spaceData().documents));
      assets[sheet.id]={data:'data:image/png;base64,'+image,width:720,height:420};source.body=source.body.replaceAll(uri,'figures/'+sheet.id+'.png');
    }
    const blob=await exportDocument(format,source,assets);await saveFile(blob,filename(doc.title)+'.'+format.toLowerCase());
  })));
  for(const match of (doc.body??'').matchAll(/!\[[^\]]*\]\(archisirius:\/\/canvas\/([^\s)]+)\)/g)){
    const sheet=canvases.find(s=>s.id===match[1]);if(sheet){const preview=html('div');const frame=bounds(sheet.nodes);const fig=svg('svg',{width:'100%',viewBox:[frame.x-8,frame.y-8,frame.width+16,frame.height+16].join(' ')});fig.append(drawing(sheet));preview.append(fig);box.append(preview)}
  }
}

function attachFile(spaceId){
  const picker=html('input',null,{type:'file'}),owner=state.project.id;
  picker.onchange=run(async()=>{
    const file=picker.files[0];if(!file)return;
    if(file.size>30*1024*1024)throw new Error(t('space.attachment.size'));
    const content=encodeBytes(new Uint8Array(await file.arrayBuffer()));
    if(state.project?.id!==owner)return;
    (spaceData().attachments??=[]).push({id:crypto.randomUUID(),spaceId,title:file.name,filename:file.name,mime:file.type,content});
    metadataChanged();renderDiagramList();
  });
  picker.click();
}
function attachmentMenu(file){
  return [referenceAction('file',file.id,file.title),contextAction(t('open'),run(()=>openAttachment(file))),
    contextAction(t('rename'),()=>namedDialog(t('rename'),file.title,name=>{file.title=name;metadataChanged();render()})),
    contextAction(t('clone.independently'),()=>{spaceData().attachments.push({...file,id:crypto.randomUUID()});metadataChanged();render()}),
    contextAction(t('space.move'),()=>pick(t('space.move'),[['',state.project.name],...new Map(visibleSheets().map(s=>[s.modelId,s.modelName]))],file.spaceId??'',id=>{file.spaceId=id||null;metadataChanged();render()})),
    contextAction(t('action.delete'),()=>confirmRemoval(new Set(),[file.id],file.spaceId))];
}
async function openAttachment(file){
  if(window.webkit?.messageHandlers?.previewAttachment)return window.webkit.messageHandlers.previewAttachment.postMessage({name:file.filename,data:file.content});
  const bytes=decodeBytes(file.content);
  const url=URL.createObjectURL(new Blob([bytes],{type:file.mime||'application/octet-stream'}));
  const a=html('a',file.title,{href:url,download:file.filename});a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function moveCanvas(original,target){
  if(original.modelId===target)return;
  const current=draftTarget(original),sourceViews=modelViews(current.modelId),destination=modelViews(target);
  if(!destination.length||destination.some(s=>s.readOnly))throw new Error(t('this.model.is.read.only'));
  const inventory=catalogFor(current,sourceViews);
  preserveInInventory(current,inventory,[...current.nodes,...current.links].map(i=>i.id));
  const moved={...current,modelId:target,modelName:destination[0].modelName,details:{...current.details,folder:[]}};
  const owners=spaceData().owners??={};
  for(const n of current.nodes)if(!isAnnotation(n))owners[n.concept]??=current.modelId;
  for(const l of semanticItems(current).links)owners[linkKey(l)]??=current.modelId;
  captureDrafts([inventory,moved]);metadataChanged();chooseSheet(moved);
}
function transferDefinitions(model,target,concepts,relationships){
  if(target===model||state.busy)return;
  const source=modelViews(model);
  if(source.some(s=>s.readOnly))throw new Error(t('this.model.is.read.only'));
  const data=treeClipboard(source,{model,ids:concepts,links:false,otherIds:relationships});
  if(!data)return;
  pasteNodes(data,true,target);
  const owners=spaceData().owners??={};
  for(const id of [...concepts,...relationships])owners[id]=target;
  metadataChanged();renderDiagramList();
}
function moveDefinition(model,ids,links){
  const others=ids.some(id=>pickedIds(model,links).includes(id))?pickedIds(model,!links):[];
  return contextAction(t('space.move.definition'),()=>pickSpace(target=>
    transferDefinitions(model,target,links?others:ids,links?ids:others)));
}
function pickSpace(fn){
  const options=[...new Map(visibleSheets().map(s=>[s.modelId,s.modelName]))];
  pick(t('space.space'),options,state.sheet?.modelId,fn);
}
function navigateSpaceReference(uri){
  const m=/^archisirius:\/\/(node|canvas|document|file)\/([^#]+)(?:#(.*))?$/.exec(uri);
  if(!m)return;
  const [,type,id]=m,data=spaceData(),sheets=visibleSheets();
  if(type==='document'){const d=data.documents?.find(d=>d.id===id);if(d)return openSpaceDocument(d)}
  if(type==='file'){const f=data.attachments?.find(f=>f.id===id);if(f)return openAttachment(f)}
  if(type==='canvas'){const s=sheets.find(s=>s.id===id);if(s)return chooseSheet(s)}
  if(type==='node')for(const s of sheets.filter(s=>!isCatalog(s))){
    const n=s.nodes.find(n=>n.concept===id)??s.links.find(l=>linkKey(l)===id);
    if(n){chooseSheet(s);selectId(n.id,false);renderSelection();return}
  }
  const row=$('diagrams').querySelector('[data-concept="'+CSS.escape(id)+'"],[data-relationship="'+CSS.escape(id)+'"]');
  if(row){revealTreeRow(row);row.click();return}
  notice(t('space.missing.reference'));
}
function referenceAction(type,id,name){
  return contextAction(t('space.copy.link'),run(()=>navigator.clipboard.writeText('['+(name||id)+'](archisirius://'+type+'/'+id+')')));
}
function cloneChildSpace(id){
  const data=spaceData(),spaces=descendants(id,data.parents),sheets=visibleSheets().filter(s=>spaces.has(s.modelId));
  const mapping=new Map([...spaces].map(id=>[id,'draft:'+crypto.randomUUID()]));
  for(const doc of data.documents??[])if(spaces.has(doc.spaceId))mapping.set(doc.id,crypto.randomUUID());
  for(const sheet of sheets){
    mapping.set(sheet.id,crypto.randomUUID());
    for(const n of [...sheet.nodes,...sheet.links])for(const key of [n.id,n.concept,n.externalId])if(key&&!mapping.has(key))mapping.set(key,crypto.randomUUID());
  }
  function rewrite(value){
    if(Array.isArray(value))return value.map(rewrite);
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,v])=>[mapping.get(key)??key,rewrite(v)]));
    if(typeof value!=='string')return value;
    return mapping.get(value)??value.replace(/(archisirius:\/\/(?:node|canvas|document|file)\/)([^)#\s]+)/g,(all,base,key)=>base+(mapping.get(key)??key));
  }
  const copies=sheets.map(sheet=>({...rewrite(sheet),revision:'',readOnly:false,modelName:sheet.modelId===id?sheet.modelName+' (2)':sheet.modelName}));
  data.parents??={};for(const child of spaces)data.parents[mapping.get(child)]=mapping.get(data.parents[child])??data.parents[child]??null;
  data.documents=[...(data.documents??[]),...(data.documents??[]).filter(d=>spaces.has(d.spaceId)).map(rewrite)];
  if(data.attachments)data.attachments.push(...data.attachments.filter(f=>spaces.has(f.spaceId)).map(f=>({...f,id:crypto.randomUUID(),spaceId:mapping.get(f.spaceId)})));
  for(const [key,a] of Object.entries(data.assessments??{}))if(mapping.has(key))data.assessments[mapping.get(key)]=rewrite(a);
  metadataChanged();captureDrafts(copies);chooseSheet(copies.find(s=>!isCatalog(s)));render();
}
