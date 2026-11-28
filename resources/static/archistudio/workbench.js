import {setupPanels,togglePanel,resetPanels} from './panels.js';
import {sequenceText,readSequence,drawioXML,archimateXML} from './interchange.js';
import { glyph, familyLabel, notation, svg, title, tone } from './notation.js';
import { ancestry, arrange, bounds, canNest, caption, depths, drawing, edgeLayouts, expandContainers, extendLifelines, measure, moveBranch, normalize, png, routing } from './diagram.js';
import { emptyRoute, gridStep, message, midpoint, nearestSegment, nearestSide, resizeNode, sidePoint, snap, timeBase } from './geometry.js';
import { controls } from './editor-controls.js';
import { compatibleType, relationshipChoices } from './relationship-rules.js';
import { simplify } from './routing.js';
import { eventSpec } from './bpmn.js';

const $ = id => document.getElementById(id);
const canvas = $('diagram');
const dialog = $('dialog');
const selection = new Set();
const state = {
  projects: [], project: null, sheet: null, sheets: [], catalog: null,
  palette: 'archimate', tool: null, linkFrom: null, hover: null, drag: null,
  camera: { x: 0, y: 0, zoom: 1 }, busy: false
};
let saving, toastTimer, submitDialog, clipboard;
const expandedModels = new Map();

function html(tag, content, attributes = {}) {
  const node = document.createElement(tag);
  if (content != null) node.textContent = content;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}
function button(text, handler, attributes = {}) {
  const element = html('button', text, { type: 'button', ...attributes });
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
  wrapper.append(html('span', label), control);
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
function showDialog(label, children, action, confirmation = 'Сохранить') {
  $('dialog-title').textContent = label;
  $('dialog-body').replaceChildren(...children);
  $('dialog-confirm').textContent = confirmation;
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
function namedDialog(label, defaultName, onSubmit) {
  const name = input('name', defaultName);
  name.maxLength = 250;
  name.required = true;
  showDialog(label, [field('Название', name)], values => onSubmit(String(values.get('name')).trim()), 'Создать');
  name.select();
}

async function request(path, options = {}) {
  const headers = options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {};
  const response = await fetch(path, { ...options, headers });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || result.message || 'Не удалось выполнить запрос (' + response.status + ').');
  return result;
}
async function graphql(query, variables = {}) {
  const result = await request('/api/graphql', { method: 'POST', body: JSON.stringify({ query, variables }) });
  if (result.errors?.length) throw new Error(result.errors[0].message);
  return result.data;
}
function endpoint(suffix = '/sheets') { return '/api/archistudio/' + state.project.currentEditingContext.id + suffix; }
function canEdit() { return !!state.sheet && !state.sheet.readOnly && !state.busy; }
function remember(name, value) {
  try { const key='archi-sirius.'+name;
    localStorage.setItem(key,value);
    if(name.startsWith('path.')||name.startsWith('closed.'))window.webkit?.messageHandlers?.preferences?.postMessage({key,value}).catch(()=>{});
  } catch { /* storage can be disabled */ }
}
function recall(name) {
  try { return localStorage.getItem('archi-sirius.' + name); } catch { return null; }
}
async function refreshProjects() {
  const data = await graphql('{ viewer { projects(first: 100) { edges { node { id name currentEditingContext { id } } } } } }');
  state.projects = data.viewer.projects.edges.map(edge => edge.node).filter(project => project.currentEditingContext);
  renderProjects();
}
async function createProject(name, withSheet = true) {
  const { createProject: result } = await graphql(
    'mutation New($input: CreateProjectInput!) { createProject(input:$input) { ... on CreateProjectSuccessPayload { project { id name currentEditingContext { id } } } ... on ErrorPayload { messages { body } } } }',
    { input: { id: crypto.randomUUID(), name, templateId: withSheet ? 'archi-sirius' : 'blank-project', libraryIds: [] } }
  );
  if (!result.project) throw new Error(result.messages?.[0]?.body ?? 'Не удалось создать проект.');
  await refreshProjects();
  await openProject(result.project, true);
}
async function openProject(project, focusFirst = false) {
  state.busy = true;
  try {
    const result = await request('/api/archistudio/' + project.currentEditingContext.id + '/sheets');
    state.project = project;
    if(!closedModels.has(project.id))closedModels.set(project.id,new Set(JSON.parse(recall('closed.'+project.id)??'[]')));
    remember('project', project.id);
    state.sheets = result.sheets;
    const preferred = !focusFirst && recall('sheet.' + project.id);
    chooseSheet(visibleSheets().find(sheet => sheet.id === preferred) ?? visibleSheets()[0]);
  } finally {
    state.busy = false;
    render();
  }
}
function chooseSheet(sheet) {
  state.sheet = sheet ? editableSheet(drafts.get(sheet.id)?.sheet ?? sheet) : null;
  if (sheet) remember('sheet.' + state.project.id, sheet.id);
  selection.clear();
  cancelTool();
  fit();
  render();
}
async function newDiagram(name, model = null, folder = []) {
  if (!name) return;
  if (!state.project) await createProject(name, false);
  const previous = state.sheet?.id ?? null;
  const reference = visibleSheets().find(sheet => sheet.modelId === model);
  const sheet = { id: crypto.randomUUID(), name, documentation: '', externalId: '', readOnly: false,
    modelId: model ?? 'draft:' + crypto.randomUUID(), modelName: reference?.modelName ?? name, revision: '',
    appearance: { mode: 'classic', captions: true, grid: true, orthogonal: true, spacing: 44, routing: 'smart' },
    details: { folder }, folders: [], nodes: [], links: [] };
  journal().active = previous;
  chooseSheet(sheet);
  changed();
  render();
}
const drafts = new Map();
const histories = new Map();
const closedModels = new Map();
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
  return [...result.values()].filter(sheet => !closedModels.get(state.project?.id)?.has(sheet.modelId));
}
function editableSheet(value) {
  const sheet = normalize(structuredClone(value));
  sheet.folders ??= [];
  return sheet;
}
function saveIndicator() {
  $('save-status').textContent = state.busy ? 'Загрузка…' : state.sheet?.readOnly ? 'Только чтение'
    : projectDrafts().length ? 'Есть несохранённые изменения' : state.sheet ? 'Сохранено' : '';
  $('save-changes').disabled = !projectDrafts().length || state.busy;
  const history = journal();
  $('undo').disabled = !history.past.length || state.busy;
  $('redo').disabled = !history.future.length || state.busy;
}
function captureDrafts(sheets, key = null) {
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
    const entry = { project: state.project.id, sheet: structuredClone(sheet) };
    drafts.set(sheet.id, entry);
    history.current.set(sheet.id, entry);
  }
  saveIndicator();
}
function isDirty() { return projectDrafts().length > 0; }
function changed(key = null) { if (state.sheet) captureDrafts([state.sheet], key); }
function undoRedo(redo) {
  if (state.busy || state.drag) return;
  const history = journal();
  const from = redo ? history.future : history.past;
  const to = redo ? history.past : history.future;
  const previous = from.pop();
  if (!previous) return;
  to.push({ frame: history.current, active: state.sheet?.id });
  for (const entry of projectDrafts()) drafts.delete(entry.sheet.id);
  for (const [id, entry] of previous.frame) drafts.set(id, entry);
  history.current = previous.frame;
  history.active = previous.active;
  history.key = null;
  const options = visibleSheets();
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
      if (!base || !snapshot) { frame.delete(id); continue; }
      const sheet = { ...snapshot, revision: base.revision, modelId: base.modelId, modelName: base.modelName };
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

async function flushSave() {
  if (saving || !isDirty() || state.drag) return saving;
  state.busy = true;
  saveIndicator();
  const pending = projectDrafts();
  const active = state.sheet?.id;
  saving = request(endpoint('/commit'), { method: 'POST', body: JSON.stringify({ active,
    updates: pending.map(({ sheet }) => ({ revision: sheet.revision, sheet })) }) });
  try {
    const result = await saving;
    historyAfterSave(state.sheets, result.sheets, pending);
    state.sheets = result.sheets;
    for (const { sheet } of pending) drafts.delete(sheet.id);
    const next = state.sheets.find(sheet => sheet.id === active);
    if (next) state.sheet = editableSheet(next);
    notice('Изменения сохранены.');
  } finally {
    saving = null;
    state.busy = false;
    render();
  }
}

function closeModel(modelId) {
  if (state.busy) return;
  const affected = projectDrafts().filter(entry => entry.sheet.modelId === modelId);
  const close = () => {
    if (!closedModels.has(state.project.id)) closedModels.set(state.project.id, new Set());
    closedModels.get(state.project.id).add(modelId);
    remember('closed.'+state.project.id,JSON.stringify([...closedModels.get(state.project.id)]));
    for (const { sheet } of affected) drafts.delete(sheet.id);
    const history = journal();
    const belongs = entry => entry.project !== state.project.id || entry.sheet.modelId !== modelId;
    const prune = frame => new Map([...frame].filter(([, entry]) => belongs(entry)));
    history.current = prune(history.current);
    for (const item of [...history.past, ...history.future]) item.frame = prune(item.frame);
    if (state.sheet?.modelId === modelId) chooseSheet(visibleSheets()[0]);
    else render();
  };
  if (!affected.length) { close(); return; }
  const save=button('Сохранить и закрыть',run(async()=>{await flushSave();closeModel(state.sheets.find(s=>s.id===affected[0].sheet.id)?.modelId??modelId);dialog.close()}));
  showDialog('Закрыть модель', [html('p','В модели есть несохранённые изменения.'),save],
    close, 'Закрыть без сохранения');
}

window.addEventListener('beforeunload', event => {
  if (drafts.size) { event.preventDefault(); event.returnValue = ''; }
});
window.archiSiriusHasUnsaved = () => drafts.size > 0;
window.archiSiriusUndo = redo => {
  if (editingText(document.activeElement)) document.execCommand(redo ? 'redo' : 'undo');
  else undoRedo(redo);
};
window.archiSiriusSave = async () => {
  // Other projects keep independent drafts while the user switches between them.
  const original = state.project;
  for (const project of state.projects) {
    if (![...drafts.values()].some(entry => entry.project === project.id)) continue;
    if (state.project?.id !== project.id) await openProject(project);
    await flushSave();
  }
  if (original && state.project?.id !== original.id) await openProject(original);
  return drafts.size === 0;
};
$('save-changes').onclick = run(flushSave);

async function openFile(control, format) {
  const file = control.files[0];
  if (!file) return;
  control.value = '';
  const path=window.studioPickedPath??file.name;
  if (/\.drawio$/i.test(file.name)) format = 'drawio';
  else if (/\.(archimate|xml)$/i.test(file.name)) format = 'xml';
  await importModel(file, format, file.name.replace(/\.[^.]+$/, '') || 'Импорт');
  for(const s of modelSheets())remember('path.'+s.id,path);
}

async function importModel(file, format, name) {
  if (!state.project) await createProject(name, false);
  state.busy = true;
  render();
  try {
    const body = new FormData();
    body.append('file', file);
    body.append('format', format);
    const result = await request(endpoint('/import'), { method: 'POST', body });
    state.sheets = result.sheets;
    chooseSheet(state.sheets.find(sheet => sheet.id === result.active));
    if (format === 'model') notice('Модель загружена в текущий проект.');
    else {
      const warnings = result.report.slice(1).filter(line => !line.startsWith('Sirius Web arranges'));
      const summary = result.report[0]?.startsWith('Draw.io:') ? 'Схема Draw.io импортирована.' : 'Модель ArchiMate импортирована.';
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
  const choice = select(examples.map(example => [example.id, example.name]), examples[0].id, 'example');
  const description = html('p', examples[0].description, { class: 'quiet' });
  const selectedExample = () => examples.find(example => example.id === choice.value);
  choice.onchange = () => { description.textContent = selectedExample().description; };
  showDialog('Примеры моделей', [field('Пример', choice), description], async () => {
    const example = selectedExample();
    const file = new File([JSON.stringify(example.model)], filename(example.name) + '.archisirius', { type: 'application/json' });
    await importModel(file, 'model', example.name);
  }, 'Открыть');
});

async function saveFile(blob, name) {
  const native = window.webkit?.messageHandlers?.saveExport;
  if (native) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    return native.postMessage({ name, data });
  }
  const url = URL.createObjectURL(blob);
  const link = html('a', null, { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function filename(label) { return (label || 'archi-sirius').replace(/[\\/:*?"<>|]/g, '_').slice(0, 100); }
$('new-project').onclick = () => namedDialog('Новый проект', '', createProject);
$('new-diagram').onclick = () => namedDialog('Новая модель', '', newDiagram);
$('projects').onchange = run(event => openProject(state.projects.find(item => item.id === event.target.value)));
$('xml-file').onchange = run(() => openFile($('xml-file'), 'xml'));
$('model-file').onchange = run(() => openFile($('model-file'), 'model'));
$('save-model').onclick = run(async () => {
  if(!state.sheet)return;
  const sheets=modelSheets();
  const file = { format: 'archi-sirius', version: 1, sheets };
  const saved = await saveFile(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }), filename(state.sheet.modelName) + '.archisirius');
  if(typeof saved==='string') for(const sheet of sheets)remember('path.'+sheet.id,saved);
  if (saved !== false) notice('Файл модели сохранён.');
});
$('export-png').onclick = run(async () => {
  if (!state.sheet) return;
  const saved = await saveFile(await png(state.sheet), filename(state.sheet.name) + '.png');
  if (saved !== false) notice('PNG экспортирован.');
});

function renderProjects() {
  const options = state.projects.map(project => html('option', project.name, { value: project.id }));
  if (!state.projects.length) options.push(html('option', 'Нет проекта', { value: '' }));
  $('projects').replaceChildren(...options);
  if (state.project) $('projects').value = state.project.id;
}
const sectionNames = { views: 'Views', archimate: 'ArchiMate', bpmn: 'BPMN', sequence: 'Sequence', free: 'Draw.io' };
const defaultArchimateFolders = {
  strategy: 'Strategy', business: 'Business', application: 'Application', technology: 'Technology',
  motivation: 'Motivation', migration: 'Implementation & Migration', other: 'Other'
};
const VIEW_DRAG = 'application/x-archisirius-view';

function pathOf(node) {
  if (node.details?.folder) return node.details.folder;
  return notation(node.family) === 'archimate' ? [defaultArchimateFolders[node.family] ?? 'Other'] : [familyLabel(node.family)];
}
function placement(node, modelId) {
  const same = modelId === state.sheet.modelId;
  return { kind: node.kind, family: node.family, name: node.name, documentation: node.documentation,
    externalId: same ? node.externalId : '', ...(same ? { concept: node.concept } : {}),
    presentation: node.presentation, style: structuredClone(node.style), details: { ...structuredClone(node.details), z: null } };
}
function draftTarget(sheet) {
  return state.sheet?.id === sheet.id ? state.sheet : editableSheet(sheet);
}
function storeViews(values) {
  if (values.length) captureDrafts(values);
  renderDiagramList();
  renderSelection();
}
function createFolder(modelId, section, path) {
  const owner = visibleSheets().find(sheet => sheet.modelId === modelId && !sheet.readOnly);
  if (!owner) return;
  namedDialog('Новая папка', '', name => {
    if (!name) return;
    const target = draftTarget(owner);
    const nested = [...path, name];
    if (!target.folders.some(item => item.section === section && JSON.stringify(item.path) === JSON.stringify(nested))) {
      target.folders.push({ section, path: nested });
      storeViews([target]);
    }
  });
}
function moveToFolder(model, section, path, data) {
  if (data.model !== model) return;
  const changedSheets = [];
  for (const source of visibleSheets().filter(sheet => sheet.modelId === model && !sheet.readOnly)) {
    const sheet = draftTarget(source);
    if (section === 'views' && data.id === sheet.id) {
      sheet.details = { ...sheet.details, folder: path };
      changedSheets.push(sheet);
    } else if (section !== 'views') {
      const nodes = sheet.nodes.filter(node => node.concept === data.concept && notation(node.family) === section);
      for (const node of nodes) node.details = { ...node.details, folder: path };
      if (nodes.length) changedSheets.push(sheet);
    }
  }
  storeViews(changedSheets);
}
function folderBranch(model, section, item, depth = 0) {
  const lookup = model + '/' + section + '/' + JSON.stringify(item.path);
  const details = html('details', null, { class: depth ? 'model-branch model-folder' : 'model-branch' });
  details.open = expandedModels.get(lookup) ?? (depth === 0 && section === 'views' || item.active);
  details.ontoggle = () => { if (details.isConnected) expandedModels.set(lookup, details.open); };
  const summary = html('summary', depth ? item.path.at(-1) : sectionNames[section]);
  details.append(summary);
  const actions = html('div', null, { class: 'folder-actions' });
  actions.append(button('＋ Папка', () => createFolder(model, section, item.path), { title: 'Создать вложенную папку' }));
  if (section === 'views' && depth) {
    summary.oncontextmenu=event=>treeMenu(event,model,item.path);
  }
  details.append(actions, ...item.items);
  for (const child of item.children.values()) details.append(folderBranch(model, section, child, depth + 1));
  const format = section === 'views' ? VIEW_DRAG : CONCEPT_DRAG;
  summary.ondragover = event => {
    if (!event.dataTransfer.types.includes(format)) return;
    event.preventDefault();
    event.stopPropagation();
    details.dataset.drop = '';
    event.dataTransfer.dropEffect = 'move';
  };
  summary.ondragleave = () => delete details.dataset.drop;
  summary.ondrop = event => {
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
  const groups = new Map();
  for (const sheet of visibleSheets()) {
    if (!groups.has(sheet.modelId)) groups.set(sheet.modelId, []);
    groups.get(sheet.modelId).push(sheet);
  }
  const list = [];
  for (const [modelId, sheets] of groups) {
    const active = state.sheet?.modelId === modelId;
    const first = sheets[0];
    const model = html('details', null, { 'data-model': modelId });
    model.open = expandedModels.get(modelId) ?? active;
    model.ontoggle = () => { if (model.isConnected) expandedModels.set(modelId, model.open); };
    const label = html('summary', null, { class: 'model-title' });
    label.append(html('span',first.modelName));
    label.onclick=()=>{if(!active) chooseSheet(first);selection.clear();modelInspector(modelId)};
    label.oncontextmenu=event=>treeMenu(event,modelId);
    model.append(label);
    const trees = Object.fromEntries(Object.keys(sectionNames).map(section => [section, folderTree()]));
    const concepts = new Map();
    for (const sheet of sheets) {
      for (const folder of sheet.folders ?? []) if (trees[folder.section]) insertFolder(trees[folder.section], folder.path);
      const view = button(sheet.name, () => {
        if (!state.busy && sheet.id !== state.sheet?.id) chooseSheet(sheet);
      }, { 'aria-current': String(sheet.id === state.sheet?.id), title: sheet.name, 'data-view': sheet.id, draggable: 'true' });
      view.ondragstart = event => {
        event.dataTransfer.setData(VIEW_DRAG, JSON.stringify({ model: modelId, id: sheet.id }));
        event.dataTransfer.effectAllowed = 'move';
      };
      insertFolder(trees.views, sheet.details?.folder, view, sheet.id === state.sheet?.id);
      for (const node of (sheet.id === state.sheet?.id ? state.sheet.nodes : sheet.nodes)) {
        if (!concepts.has(node.concept)) concepts.set(node.concept, node);
      }
    }
    for (const node of concepts.values()) {
      const row = paletteItem(node.kind, node.family, caption(node) || title(node.kind), () => {
        if (!canEdit()) return;
        const occurrence = state.sheet.modelId === modelId && state.sheet.nodes.find(item => item.concept === node.concept);
        if (occurrence) jump(occurrence);
        else {
          state.tool = placement(node, modelId);
          state.linkFrom = null;
          updateToolbar();
        }
      }, 'palette-item');
      row.draggable = true;
      row.ondragstart = event => {
        event.dataTransfer.setData(CONCEPT_DRAG, JSON.stringify({ concept: node.concept, model: modelId }));
        event.dataTransfer.effectAllowed = 'copyMove';
      };
      insertFolder(trees[notation(node.family)], pathOf(node), row);
    }
    for (const [section, tree] of Object.entries(trees)) model.append(folderBranch(modelId, section, tree));
    list.push(model);
  }
  container.replaceChildren(...list);
}

function treeMenu(event,id,path=[]){
  event.preventDefault();
  const menu=$('context-menu');
  menu.replaceChildren(contextAction('Новое представление…',()=>namedDialog('Новое представление','',name=>newDiagram(name,id,path))),
    contextAction('Свойства модели',()=>modelInspector(id)),contextAction('Закрыть модель',()=>closeModel(id)));
  menu.style.left=Math.min(event.clientX,innerWidth-220)+'px';menu.style.top=Math.min(event.clientY,innerHeight-120)+'px';menu.hidden=false;
}
function modelInspector(id){
  const sheets=visibleSheets().filter(s=>s.modelId===id);
  if(!sheets.length)return;
  const first=sheets[0],notes=html('textarea',first.details?.modelDescription??'',{maxlength:100000});
  notes.disabled=first.readOnly;
  notes.oninput=()=>{const views=sheets.map(s=>draftTarget(visibleSheets().find(v=>v.id===s.id)));
    for(const view of views)view.details={...view.details,modelDescription:notes.value};
    captureDrafts(views,'model-description:'+id)};
  $('inspector').replaceChildren(html('h3',first.modelName),html('p',sheets.map(s=>recall('path.'+s.id)).find(Boolean)??'Хранится в проекте Sirius'),field('Описание модели',notes));
}
function paletteItem(kind, family, label, handler, className) {
  const item = button(null, handler, { class: className, title: label });
  const [fill, border] = tone(family);
  item.style.setProperty('--item-fill', fill);
  item.style.setProperty('--item-border', border);
  item.append(glyph(kind, family), html('span', label));
  return item;
}
const expandedEventPhases = new Set(['StartEvent']);
const eventPhases = {
  StartEvent: 'Начало',
  IntermediateCatchEvent: 'Промежуточные принимающие',
  IntermediateThrowEvent: 'Промежуточные отправляющие',
  BoundaryEvent: 'Граничные',
  EndEvent: 'Завершение'
};

function renderPalette() {
  if (!state.catalog) return;
  const query = $('palette-search').value.toLowerCase().trim();
  const groups = state.catalog.groups.filter(group => notation(group.key) === state.palette);
  const visible = [];
  for (const group of groups) {
    const matches = group.types.filter(kind => title(kind).toLowerCase().includes(query) || kind.toLowerCase().includes(query));
    if (!matches.length) continue;
    const details = html('details', null, { open: '' });
    details.append(html('summary', familyLabel(group.key)));
    const phaseSections = new Map();
    for (const kind of matches) {
      let section = details;
      const phase = group.key === 'event' ? eventSpec(kind)?.phase : null;
      if (phase) {
        if (!phaseSections.has(phase)) {
          const wrapper = html('details', null, { class: 'event-phase' });
          wrapper.open = !!query || expandedEventPhases.has(phase);
          const heading = html('summary', eventPhases[phase]);
          heading.onclick = () => wrapper.open ? expandedEventPhases.delete(phase) : expandedEventPhases.add(phase);
          wrapper.append(heading);
          details.append(wrapper);
          phaseSections.set(phase, wrapper);
        }
        section = phaseSections.get(phase);
      }
      const item = paletteItem(kind, group.key, title(kind), () => {
        if (!canEdit()) return;
        state.tool = { kind, family: group.key };
        state.linkFrom = null;
        updateToolbar();
      }, 'palette-item');
      item.disabled = !canEdit();
      item.draggable = canEdit();
      item.ondragstart = event => {
        event.dataTransfer.setData('application/x-archisirius-element', JSON.stringify({ kind, family: group.key }));
        event.dataTransfer.effectAllowed = 'copy';
      };
      section.append(item);
    }
    visible.push(details);
  }
  $('palette-list').replaceChildren(...(visible.length ? visible : [html('p', 'Совпадений нет.', { class: 'quiet' })]));
}
$('palette-search').oninput = renderPalette;
$('palette-tabs').onclick = event => {
  if (!event.target.dataset.mode) return;
  state.palette = event.target.dataset.mode;
  for (const tab of $('palette-tabs').querySelectorAll('button')) tab.setAttribute('aria-pressed', tab.dataset.mode === state.palette);
  $('palette-list').scrollTop = 0;
  renderPalette();
};

function jump(node) {
  selection.clear();
  selection.add(node.id);
  state.camera.x = node.x + node.width / 2 - canvas.clientWidth / (2 * state.camera.zoom);
  state.camera.y = node.y + node.height / 2 - canvas.clientHeight / (2 * state.camera.zoom);
  renderSelection();
}
function renderNavigator() {
  const container = $('navigator-list');
  if (!state.sheet?.nodes.length) {
    container.replaceChildren(html('p', 'Элементы диаграммы появятся здесь.', { class: 'quiet' }));
    return;
  }
  const query = $('navigator-search').value.trim().toLowerCase();
  const seen = new Set();
  const groups = [];
  for (const [mode, family] of [['ArchiMate', 'archimate'], ['BPMN', 'bpmn'], ['Sequence', 'sequence'], ['Draw.io', 'free']]) {
    const section = html('details', null, { open: '' });
    section.append(html('summary', mode));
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
  links.append(html('summary', 'Связи'));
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
  container.replaceChildren(...(groups.length ? groups : [html('p', 'Совпадений нет.', { class: 'quiet' })]));
}
$('navigator-search').oninput = renderNavigator;

const colorPalette = ['#ffeb72', '#f9d28a', '#a9def4', '#9bd9dc', '#bce89e', '#82dec4', '#ded0fb', '#f8c5c8', '#dae5ef', '#ffffff', '#19324f', '#333333'];
function colorField(label, value, defaultColor, onColor) {
  const root = html('div', null, { class: 'form-field' });
  const ramp = html('div', null, { class: 'color-ramp' });
  const custom = input('custom-color', value ?? defaultColor, 'color');
  custom.setAttribute('aria-label', label + ' · свой цвет');
  const set = color => {
    onColor(color);
    custom.value = color ?? defaultColor;
    for (const item of ramp.children) item.setAttribute('aria-pressed', String(item.dataset.color === custom.value));
  };
  for (const color of colorPalette) {
    const swatch = button('', () => set(color), { 'aria-label': label + ' ' + color, 'aria-pressed': String(color === custom.value), 'data-color': color });
    swatch.style.setProperty('--swatch', color);
    ramp.append(swatch);
  }
  custom.oninput = () => set(custom.value);
  const row = html('div', null, { class: 'color-field' });
  row.append(custom, button('По умолчанию', () => set(null)));
  root.append(html('span', label), ramp, row);
  return root;
}
function propertiesEditor(object, update) {
  const root = html('div', null, { class: 'property-list' });
  root.append(html('h2', 'Пользовательские свойства'));
  const list = html('div', null, { class: 'property-list' });
  const add = button('＋ Свойство', () => {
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
    key.placeholder = 'Ключ';
    key.maxLength = 500;
    key.setAttribute('aria-label', 'Ключ свойства');
    const value = html('textarea', entry.value, { name: 'property-value', placeholder: 'Значение', 'aria-label': 'Значение свойства' });
    key.oninput = value.oninput = () => collect('properties:' + i);
    row.append(key, value, button('×', () => { row.remove(); collect(null); }, { 'aria-label': 'Удалить свойство' }));
    list.append(row);
  }
  for (const [i, property] of (object.details?.properties ?? []).entries()) addRow(property, i);
  root.append(list, add);
  return root;
}

function changeEntityType(node, kind) {
  const group = state.catalog.groups.find(item => notation(item.key) === notation(node.family) && item.types.includes(kind));
  if (!group || kind === node.kind) return;
  const changes = [];
  let converted = 0;
  for (const source of visibleSheets().filter(sheet => sheet.modelId === state.sheet.modelId && !sheet.readOnly)) {
    const sheet = draftTarget(source);
    const affected = new Set(sheet.nodes.filter(item => item.concept === node.concept).map(item => item.id));
    if (!affected.size) continue;
    for (const current of sheet.nodes.filter(item => affected.has(item.id))) {
      current.kind = kind;
      current.family = group.key;
    }
    const endpoints = new Map(sheet.nodes.map(item => [item.id, item]));
    for (const link of sheet.links.filter(link => affected.has(link.source) || affected.has(link.target))) {
      const compatible = compatibleType(link.kind, relationshipChoices(endpoints.get(link.source), endpoints.get(link.target), state.catalog, sheet.nodes));
      if (compatible && compatible !== link.kind) {
        link.kind = compatible;
        converted++;
      }
    }
    changes.push(sheet);
  }
  storeViews(changes);
  if (converted) notice('Преобразовано связей: ' + converted + '.');
}

function renderInspector() {
  const area = $('inspector');
  const node = state.sheet?.nodes.find(item => selection.has(item.id));
  const link = state.sheet?.links.find(item => selection.has(item.id));
  if (!state.sheet || selection.size > 1) {
    area.replaceChildren(html('p', selection.size > 1 ? 'Выбрано объектов: ' + selection.size : 'Откройте диаграмму.', { class: 'quiet' }));
    if (state.sheet && canEdit()) {
      const nodes = state.sheet.nodes.filter(item => selection.has(item.id));
      if (nodes.length) area.append(colorField('Заливка выделенных', null, '#ffffff', fill => {
        for (const node of nodes) node.style = { ...node.style, fill };
        changed();
        renderCanvas();
      }));
    }
    return;
  }
  const object = node ?? link ?? state.sheet;
  const form = html('form');
  form.onsubmit = event => event.preventDefault();
  const name = input('name', object.name);
  name.maxLength = 250;
  if (link) name.placeholder = 'Введите текст на линии';
  const notes = html('textarea', object.documentation, { name: 'documentation', maxlength: '100000' });
  const update = (key = null) => {
    changed(key ? object.id + ':' + key : null);
    renderCanvas();
    renderNavigator();
    $('active-title').textContent = state.sheet.name;
  };
  name.oninput = () => {
    if (!canEdit() || (object === state.sheet && !name.value.trim())) return;
    if (node) {
      for (const occurrence of state.sheet.nodes) if (occurrence.concept === node.concept) occurrence.name = name.value;
    } else object.name = name.value;
    update('name');
  };
  notes.oninput = () => {
    if (!canEdit()) return;
    if (node) {
      for (const occurrence of state.sheet.nodes) if (occurrence.concept === node.concept) occurrence.documentation = notes.value;
    } else object.documentation = notes.value;
    changed(object.id + ':documentation');
  };
  form.append(field(link ? 'Название связи' : 'Название', name));
  if (node || link) {
    const label = html('textarea', object.details?.label ?? '', { name: 'display-label', maxlength: '100000',
      placeholder: 'Текст на диаграмме, если заполнен' });
    label.oninput = () => {
      if (!canEdit()) return;
      object.details={...object.details,label:label.value};
      update('label');
    };
    form.append(field('Label', label));
  }
  form.append(field('Описание', notes));
  if (node || link) form.prepend(html('div', title(object.kind), { class: 'quiet' }));
  if (node) {
    const types = state.catalog.groups.filter(group => notation(group.key) === notation(node.family))
      .flatMap(group => group.types).map(kind => [kind, title(kind)]);
    if (!types.some(([kind]) => kind === node.kind)) types.unshift([node.kind, title(node.kind)]);
    const type = select(types, node.kind, 'element-kind');
    type.onchange = () => changeEntityType(node, type.value);
    form.append(field('Тип элемента', type));
    if (notation(node.family) === 'archimate') {
      const mode = select([['', 'Как на диаграмме'], ['classic', 'Карточка со значком'], ['symbol', 'Крупный символ']], node.presentation, 'presentation');
      mode.onchange = () => { node.presentation = mode.value; update(); };
      form.append(field('Значок', mode));
    }
  }
  if(node || link){
    const style={...node?.style,...Object.fromEntries(Object.entries(object.details?.text??{}).filter(([,v])=>v!=null))};
    const set = (key, value) => {
      if (!canEdit()) return;
      if(node && ['fill','horizontal','vertical'].includes(key))node.style={...node.style,[key]:value};
      else object.details={...object.details,text:{...object.details?.text,[key]:value}};
      update();
    };
    const font = select([['system', 'Системный'], ['sans', 'Arial'], ['serif', 'Georgia'], ['mono', 'Моноширинный']], style.font ?? 'system', 'font');
    font.onchange = () => set('font', font.value);
    const size = input('font-size', style.size ?? 13, 'number');
    Object.assign(size, { min: '8', max: '64', step: '1', required: true });
    size.oninput = () => { if (size.checkValidity()) set('size', size.valueAsNumber); };
    const bold = input('bold', !!style.bold, 'checkbox');
    bold.onchange = () => set('bold', bold.checked);
    const horizontal = select([['left', 'Слева'], ['center', 'По центру'], ['right', 'Справа']], style.horizontal ?? 'center', 'horizontal');
    horizontal.onchange = () => set('horizontal', horizontal.value);
    const defaultVertical = state.sheet.nodes.some(child => child.parent === node?.id) ? 'top' : 'middle';
    const vertical = select([['top', 'Сверху'], ['middle', 'По центру'], ['bottom', 'Снизу']], style.vertical ?? defaultVertical, 'vertical');
    vertical.onchange = () => set('vertical', vertical.value);
    const fontRow = html('div', null, { class: 'property-pair' });
    fontRow.append(field('Шрифт', font), field('Размер', size));
    const alignment = html('div', null, { class: 'property-pair' });
    alignment.append(field('По горизонтали', horizontal), field('По вертикали', vertical));
    if(node)form.append(colorField('Заливка', style.fill, tone(node.family)[0], value => set('fill', value)),alignment);
    const italic=input('italic',!!style.italic,'checkbox');italic.onchange=()=>set('italic',italic.checked);
    form.append(field('Курсив',italic),colorField('Фон текста',style.background,'#ffffff',value=>set('background',value)),button('Убрать фон текста',()=>set('background',null)),
      colorField('Цвет текста', style.ink, '#19324f', value => set('ink', value)),
      fontRow, field('Полужирный', bold, 'check-field'));
  }
  if (link) {
    const pos=input('position',Math.round((link.details?.text?.position??.5)*100),'range');
    pos.oninput=()=>{link.details={...link.details,text:{...link.details?.text,position:Number(pos.value)/100}};update('position')};
    form.append(field('Положение подписи вдоль связи',pos));
    const source = entity(link.source);
    const target = entity(link.target);
    const choices = relationshipChoices(source, target, state.catalog, state.sheet.nodes);
    if (!choices.some(([kind]) => kind === link.kind)) choices.unshift([link.kind, title(link.kind)]);
    const kind = select(choices, link.kind, 'relation-kind');
    kind.onchange = () => { link.kind = kind.value; update(); };
    form.prepend(field('Тип связи', kind));
    form.append(html('div', [caption(source) || title(source?.kind), caption(target) || title(target?.kind)].join(' → '), { class: 'quiet' }));
    if (link.route) form.append(button('Убрать все изгибы', () => resetRoutes()),
      button('Сбросить весь маршрут', () => { link.route = null; update(); renderInspector(); }));
  }
  if (node || link) form.append(propertiesEditor(object, key => {
    if (node) for (const occurrence of state.sheet.nodes) if (occurrence.concept === node.concept && occurrence !== node) {
      occurrence.details = { ...occurrence.details, properties: structuredClone(node.details.properties) };
    }
    update(key);
  }));
  for (const control of form.elements) control.disabled = !canEdit();
  area.replaceChildren(form);
}
function updateToolbar() {
  const edit = canEdit();
  const node = state.sheet?.nodes.find(item => selection.has(item.id));
  const selected = selection.size;
  for (const id of ['connect', 'appearance']) $(id).disabled = !edit;
  $('remove').disabled = !edit || !selected;
  $('copy').disabled = !node;
  $('paste').disabled = !edit;
  $('detach').disabled = !edit || !state.sheet.nodes.some(item => selection.has(item.id) && item.parent);
  $('fit').disabled = !state.sheet;
  $('export-png').disabled = !state.sheet?.nodes.length || state.busy;
  $('save-model').disabled = !visibleSheets().length || state.busy;
  $('group').disabled = !edit || state.sheet.nodes.filter(item => selection.has(item.id)).length < 2;
  $('new-diagram').disabled = state.busy;
  $('projects').disabled = state.busy || !state.projects.length;
  $('new-project').disabled = state.busy;
  $('examples').disabled = $('xml-file').disabled = $('model-file').disabled = state.busy;
  $('connect').setAttribute('aria-pressed', String(state.tool === 'link'));
  $('canvas-instruction').textContent = state.tool === 'link'
    ? state.linkFrom ? 'Выберите целевой элемент' : 'Выберите исходный элемент'
    : state.tool ? 'Щёлкните по холсту, чтобы поставить ' + title(state.tool.kind) : '';
  if (state.tool) canvas.dataset.tool = 'active';
  else delete canvas.dataset.tool;
}
function renderBlank() {
  const empty = $('empty-canvas');
  empty.hidden = !!state.sheet?.nodes.length;
  if (empty.hidden) return;
  if (!state.sheet) {
    empty.replaceChildren(html('h1', state.busy ? 'Открываем проект…' : 'Создайте диаграмму'),
      html('p', 'Импортируйте XML The Open Group или начните с пустого холста.'),
      button('Новая диаграмма', () => namedDialog('Новая диаграмма', '', newDiagram), { class: 'primary' }));
  } else {
    empty.replaceChildren(html('h1', 'Пустая диаграмма'), html('p', 'Выберите элемент в палитре слева и щёлкните по холсту либо перетащите его.'));
  }
}
function renderSelection() { renderNavigator(); renderInspector(); updateToolbar(); renderCanvas(); }
function render() {
  renderTools(); renderProjects(); renderDiagramList(); renderPalette(); renderSelection(); renderBlank();
  $('active-title').textContent = state.sheet?.name ?? 'Рабочая область';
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
    const grid = svg('pattern', { id: 'canvas-grid', width: step, height: step, patternUnits: 'userSpaceOnUse' },
      svg('circle', { cx: 1, cy: 1, r: Math.min(1.1, 1.1 / zoom), fill: '#b0bfd3', opacity: '.58' }));
    layers.push(svg('defs', {}, grid), svg('rect', { x, y, width, height, fill: 'url(#canvas-grid)' }));
  }
  state.layouts = state.sheet ? edgeLayouts(state.sheet) : new Map();
  const scene = drawing(state.sheet, selection, state.hover, state.layouts);
  layers.push(scene);
  if (canEdit()) layers.push(controls(state.sheet, selection, zoom, state.drag, state.layouts));
  canvas.replaceChildren(...layers);
}
function fit() {
  const frame = bounds(state.sheet?.nodes ?? []);
  const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
  const zoom = Math.min(1.2, width / (frame.width + 112), height / (frame.height + 100));
  state.camera = { zoom, x: frame.x + (frame.width - width / zoom) / 2, y: frame.y + (frame.height - height / zoom) / 2 };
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
$('fit').onclick = fit;
$('zoom-in').onclick = () => zoomBy(1.2);
$('zoom-out').onclick = () => zoomBy(1 / 1.2);
new ResizeObserver(renderCanvas).observe(canvas);
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  const rect = canvas.getBoundingClientRect();
  if (event.ctrlKey || event.metaKey) zoomBy(Math.exp(-event.deltaY * .008), event.clientX - rect.left, event.clientY - rect.top);
  else {
    state.camera.x += event.deltaX / state.camera.zoom;
    state.camera.y += event.deltaY / state.camera.zoom;
    renderCanvas();
  }
}, { passive: false });
function modelPoint(event) {
  const box = canvas.getBoundingClientRect();
  return { x: state.camera.x + (event.clientX - box.left) / state.camera.zoom,
    y: state.camera.y + (event.clientY - box.top) / state.camera.zoom };
}
function cancelTool() { state.tool = null; state.linkFrom = null; state.hover = null; }
function addNode(tool, position, free = false, target = null) {
  const size = measure(tool.family, tool.kind);
  const id = crypto.randomUUID();
  const node = { id, name: title(tool.kind), documentation: '', externalId: '',
    presentation: '', style: null, concept: id, ...tool, ...size, x: snap(position.x - size.width / 2, free), y: snap(position.y - size.height / 2, free),
    parent: null };
  state.sheet.nodes.push(node);
  rememberTool(tool);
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
function connectNodes(source, target, anchor = null, drop = null, free = false) {
  const types = relationshipChoices(source, target, state.catalog, state.sheet.nodes);
  if (!types.length) { notice('Для этих объектов нет допустимого типа связи.', true); return; }
  const kind = select(types, types[0][0], 'kind');
  showDialog('Тип связи', [html('p', (caption(source) || title(source.kind)) + ' → ' + (caption(target) || title(target.kind)), { class: 'quiet' }), field('Связь', kind)], values => {
    const link = makeLink(source.id, target.id, String(values.get('kind')));
    if (drop) {
      if (message(link.kind)) link.route = { ...emptyRoute(), free, messageOffset: Math.max(0, snap(drop.y, free) - timeBase(source, target)) };
      else if (anchor || target.family) link.route = { ...emptyRoute(), source: anchor, target: target.family ? nearestSide(target, drop, free) : null };
    }
    state.sheet.links.push(link);
    if (message(link.kind)) extendLifelines(state.sheet);
    selection.clear();
    selection.add(link.id);
    changed();
    renderSelection();
  }, 'Создать связь');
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

function nest(nodes, parent, dropped) {
  const direction = select([['out', 'Контейнер → элемент'], ['in', 'Элемент → контейнер']], 'out', 'direction');
  const kind = select([], '', 'kind');
  function options() {
    const all = nodes.map(node => direction.value === 'out'
      ? relationshipChoices(parent, node, state.catalog, state.sheet.nodes) : relationshipChoices(node, parent, state.catalog, state.sheet.nodes));
    const common = all[0].filter(([id]) => all.every(choices => choices.some(([value]) => id === value)));
    kind.replaceChildren(...[['', 'Только визуальное вложение'], ...common].map(([id, label]) => html('option', label, { value: id })));
  }
  direction.onchange = options;
  options();
  const related=new Set();
  for(const view of modelSheets()){
    const concepts=new Map(view.nodes.map(n=>[n.id,n.concept??n.id]));
    for(const l of view.links) if(['Aggregation','Composition'].includes(l.kind)&&concepts.get(l.source)===(parent.concept??parent.id)) related.add(concepts.get(l.target));
  }
  const known=node=>related.has(node.concept??node.id);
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
      if (relationship && !known(node)) {
        const [from, to] = values.get('direction') === 'out' ? [parent, node] : [node, parent];
        if (!state.sheet.links.some(link => link.source === from.id && link.target === to.id && link.kind === relationship)) {
          state.sheet.links.push(makeLink(from.id, to.id, relationship, true));
        }
      }
    }
    changed();
    renderSelection();
  };
  if(nodes.every(known)){apply(new Map([['kind','']]));return}
  showDialog('Вложить элемент', [
    html('p', 'В контейнер «' + parent.name + '» будет помещено объектов: ' + nodes.length + '.', { class: 'quiet' }),
    field('Направление связи', direction), field('Тип связи', kind)
  ], apply, 'Вложить');

}

const contains = (node, point) => point.x >= node.x && point.x <= node.x + node.width && point.y >= node.y && point.y <= node.y + node.height;
function hitNodes(point, filter) {
  const level = depths(state.sheet.nodes);
  return state.sheet.nodes.filter(node => contains(node, point) && filter(node))
    .sort((a, b) => level.get(b.id) - level.get(a.id) || (b.details?.z ?? 0) - (a.details?.z ?? 0)
      || a.width * a.height - b.width * b.height);
}
function targetContainer(nodes, point, affected) {
  return hitNodes(point, target => !affected.has(target.id) && nodes.every(node => canNest(node, target)))[0];
}
const ELEMENT_DRAG = 'application/x-archisirius-element';
const CONCEPT_DRAG = 'application/x-archisirius-concept';
canvas.ondragover = event => {
  if (canEdit() && event.dataTransfer.types.some(type => [ELEMENT_DRAG, CONCEPT_DRAG].includes(type))) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }
};
canvas.ondrop = event => {
  if (!canEdit()) return;
  const payload = event.dataTransfer.getData(CONCEPT_DRAG) || event.dataTransfer.getData(ELEMENT_DRAG);
  if (!payload) return;
  event.preventDefault();
  const data = JSON.parse(payload);
  const point = modelPoint(event);
  let tool;
  if (data.concept && data.model) {
    const source = visibleSheets().filter(sheet => sheet.modelId === data.model)
      .flatMap(sheet => sheet.nodes).find(node => node.concept === data.concept);
    if (!source) return;
    tool = placement(source, data.model);
  } else {
    const group = state.catalog.groups.find(item => item.key === data.family && item.types.includes(data.kind));
    if (!group) return;
    tool = { kind: data.kind, family: group.key };
  }
  addNode(tool, point, event.altKey, targetContainer([tool], point, new Set()));
};

function pointerEdit(event, type, options) {
  event.preventDefault();
  canvas.focus({ preventScroll: true });
  canvas.setPointerCapture(event.pointerId);
  state.drag = { type, pointer: event.pointerId, start: modelPoint(event), moved: false, ...options };
}
function startRoute(event, element, link) {
  const layout = state.layouts.get(link.id);
  if (!layout) return;
  const before = structuredClone(link.route);
  const data = element.dataset;
  const anchor = data.routeAnchor;
  const edit = data.bend != null ? Number(data.bend) : null;
  const explicit = link.route?.points ?? [];
  const path = explicit.length ? [layout.points[0], ...explicit, layout.points.at(-1)] : layout.points;
  const index = nearestSegment(path, modelPoint(event));
  const points = structuredClone(explicit.length ? explicit : path.slice(1, -1));
  pointerEdit(event, 'route', { link, source: layout.from, target: layout.to, before, anchor, edit, index, points, sequence: layout.sequence });
}

let spaceHeld = false;
let lastClick;
canvas.onpointerdown = event => {
  if (![0, 1].includes(event.button) || !state.sheet) return;
  if (event.button === 1 || spaceHeld) {
    pointerEdit(event, 'pan', { px: event.clientX, py: event.clientY, camera: { ...state.camera } });
    return;
  }
  const target = event.target;
  const handleNode = target.dataset.controlNode;
  const handleLink = target.dataset.controlLink;
  const nodeId = target.closest('[data-node]')?.dataset.node;
  const linkId = target.closest('[data-link]')?.dataset.link;
  const id = nodeId || linkId;
  const labelId=target.closest('[data-label-link]')?.dataset.labelLink;
  if(labelId && canEdit() && !state.tool){
    const link=entity(labelId);
    selection.clear();selection.add(labelId);renderInspector();
    pointerEdit(event,'label',{link,before:structuredClone(link.details),points:state.layouts.get(labelId).points});return;
  }
  const multi = event.shiftKey || event.metaKey;
  if (canEdit() && !state.tool && handleNode) {
    const node = entity(handleNode);
    if (target.dataset.resize) {
      const before = { x: node.x, y: node.y, width: node.width, height: node.height };
      pointerEdit(event, 'resize', { node, before, direction: target.dataset.resize,
        children: state.sheet.nodes.filter(item => item.parent === node.id) });
    } else if (target.dataset.connectSide) {
      const anchor = { side: target.dataset.connectSide, ratio: Number(target.dataset.connectRatio), free: event.altKey };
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
      cancelTool();
      connectNodes(from, entity(id));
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
    if (!multi && lastClick?.key === id && performance.now() - lastClick.at < 380 && canEdit()) {
      lastClick = null;
      event.preventDefault();
      requestAnimationFrame(() => renameOnCanvas(id));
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
      let distance=Infinity,offset=0,total=0;
      for(let i=1;i<drag.points.length;i++){
        const a=drag.points[i-1],b=drag.points[i],x=b.x-a.x,y=b.y-a.y,length=Math.hypot(x,y);
        if(!length)continue;
        const t=Math.max(0,Math.min(1,((point.x-a.x)*x+(point.y-a.y)*y)/(length*length)));
        const d=Math.hypot(point.x-a.x-t*x,point.y-a.y-t*y);
        if(d<distance){distance=d;offset=total+t*length} total+=length;
      }
      drag.link.details={...drag.link.details,text:{...drag.link.details?.text,position:total?offset/total:.5}};break;
    }
    case 'resize':
      resizeNode(drag.node, drag.before, drag.direction, point, event.altKey, drag.children);
      break;
    case 'connect':
      drag.pointerPosition = { x: snap(point.x, event.altKey), y: snap(point.y, event.altKey) };
      drag.free = event.altKey;
      state.hover = hitNodes(point, node => node.id !== drag.node.id)[0]?.id;
      break;
    case 'route': {
      const route = structuredClone(drag.before) ?? emptyRoute();
      if (drag.sequence) {
        route.free = event.altKey;
        route.messageOffset = Math.max(0, snap(point.y, event.altKey) - timeBase(drag.source, drag.target));
      }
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
      state.hover = targetContainer(drag.roots, point, drag.affected)?.id;
      break;
    }
    case 'pan':
      state.camera.x = drag.camera.x - (event.clientX - drag.px) / state.camera.zoom;
      state.camera.y = drag.camera.y - (event.clientY - drag.py) / state.camera.zoom;
      break;
  }
  renderCanvas();
};

function finishPointer(event, cancelled) {
  const drag = state.drag;
  if (!drag || drag.pointer !== event.pointerId) return;
  state.drag = null;
  const parent = entity(state.hover);
  state.hover = null;
  if(drag.type==='label'){if(cancelled)drag.link.details=drag.before;else if(drag.moved)changed();}
  else if (drag.type === 'connect') {
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const edgeId = hit?.closest('[data-link]')?.dataset.link;
    const target = edgeId && edgeId !== drag.node.id ? entity(edgeId) : hitNodes(modelPoint(event), () => true)[0];
    if (drag.moved && !cancelled && target) connectNodes(drag.node, target, drag.anchor, modelPoint(event), event.altKey);
  } else if (drag.type === 'resize') {
    if (cancelled) Object.assign(drag.node, drag.before);
    else if (drag.moved) { expandContainers(state.sheet, drag.node.id); changed(); }
  } else if (drag.type === 'route') {
    if (cancelled) drag.link.route = drag.before;
    else if (drag.moved) {
      if (drag.sequence) extendLifelines(state.sheet);
      else if (drag.link.route.points?.length) drag.link.route.points = simplify(drag.link.route.points);
      changed();
    }
  } else if (drag.type === 'move' && drag.moved) {
    if (cancelled || (parent && drag.roots.some(node => node.parent !== parent.id))) {
      const dropped = new Map(drag.roots.map(node => [node.id, { x: node.x, y: node.y }]));
      for (const member of state.sheet.nodes) {
        const before = drag.before.get(member.id);
        if (before) [member.x, member.y] = before;
      }
      for (const link of state.sheet.links) if (drag.routes.has(link.id)) link.route.points = drag.routes.get(link.id);
      if (!cancelled) nest(drag.roots, parent, dropped);
    } else {
      for (const node of drag.roots) {
        if (node.parent && !parent) detach(node);
        expandContainers(state.sheet, node.id);
      }
      changed();
    }
  } else if (drag.type === 'move' && !drag.moved && !cancelled && selection.size > 1) {
    selectId(drag.id, false);
  } else if (drag.type === 'marquee' && cancelled) {
    selection.clear();
    for (const id of drag.initial) selection.add(id);
  }
  renderSelection();
}
canvas.onpointerup = event => finishPointer(event, false);
canvas.onpointercancel = event => finishPointer(event, true);

$('connect').onclick = () => {
  if (!canEdit()) return;
  if (state.tool === 'link') cancelTool();
  else {
    state.tool = 'link';
    state.linkFrom = selection.size === 1 ? entity(selection.values().next().value) : null;
  }
  updateToolbar();
};
$('detach').onclick = () => {
  if (!canEdit()) return;
  const nodes = selectedRoots().filter(node => node.parent);
  if (!nodes.length) return;
  nodes.forEach(detach);
  changed();
  renderSelection();
};
function removeSelection() {
  if (!canEdit() || !selection.size) return;
  showDialog('Удалить выделенное', [html('p', 'Выбрано объектов: ' + selection.size + '. Вложенные элементы останутся на холсте.', { class: 'quiet' })], () => {
    state.sheet.nodes = state.sheet.nodes.filter(node => !selection.has(node.id));
    for (const node of state.sheet.nodes) if (selection.has(node.parent)) node.parent = null;
    deleteLinks(selection);
    selection.clear();
    changed();
    renderBlank();
    renderSelection();
  }, 'Удалить');
}
$('remove').onclick = removeSelection;
function groupSelection() {
  if (!canEdit()) return;
  const nodes = selectedRoots();
  if (nodes.length < 2) return;
  const frame = bounds(nodes);
  const id = crypto.randomUUID();
  const sameParent = nodes.every(node => node.parent === nodes[0].parent);
  const node = { id, name: 'Группа', documentation: '', externalId: '', concept: id, kind: 'Grouping', family: 'other',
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

function deleteLinks(ids) {
  const removed = new Set(ids);
  let count;
  do {
    count = removed.size;
    for (const link of state.sheet.links) if (removed.has(link.source) || removed.has(link.target)) removed.add(link.id);
  } while (removed.size !== count);
  state.sheet.links = state.sheet.links.filter(link => !removed.has(link.id));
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
  } else notice('У выбранных связей нет ручных изгибов.');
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
  event.preventDefault();
  if (!state.sheet) return;
  const id = event.target.closest('[data-node],[data-link]')?.dataset;
  const object = id?.node || id?.link;
  if (object && !selection.has(object)) selectId(object, false);
  const nodes = selectedRoots();
  const link = state.sheet.links.some(item => selection.has(item.id));
  const edit = canEdit();
  const menu = $('context-menu');
  const entries = [];
  if (object) entries.push(contextAction('Изменить название', () => renameOnCanvas(object), !edit));
  if (nodes.length) {
    entries.push(contextAction('Копировать', () => $('copy').click()),
      contextAction('Дублировать', () => { copyNodes(); pasteNodes(clipboard); }, !edit),
      contextAction('Создать связь', () => $('connect').click(), !edit),
      contextAction('Сгруппировать', groupSelection, !edit || nodes.length < 2),
      contextAction('Разгруппировать', ungroupSelection, !edit || !nodes.some(node => node.kind === 'Grouping')),
      contextAction('Извлечь из контейнера', () => $('detach').click(), !edit || !nodes.some(node => node.parent)),
      contextSubmenu('Порядок наложения', [
        contextAction('На передний план', () => changeStack('top'), !edit),
        contextAction('На шаг вперёд', () => changeStack('forward'), !edit),
        contextAction('На шаг назад', () => changeStack('back'), !edit),
        contextAction('На задний план', () => changeStack('bottom'), !edit)
      ]),
      contextSubmenu('Выровнять', [
        contextAction('По левому краю', () => applyArrangement('left'), !edit || nodes.length < 2),
        contextAction('По верхнему краю', () => applyArrangement('top'), !edit || nodes.length < 2),
        contextAction('Равные интервалы', () => applyArrangement('horizontal'), !edit || nodes.length < 2)
      ]));
  }
  if (link) entries.push(contextAction('Связать с объектом', () => $('connect').click(), !edit),
    contextAction('Убрать изгибы выбранных связей', () => resetRoutes(), !edit));
  entries.push(contextAction('Вставить', () => $('paste').click(), !edit),
    contextAction('Убрать все изгибы диаграммы', () => resetRoutes(true), !edit),
    contextAction('Удалить выделенное', removeSelection, !edit || !selection.size),
    contextAction('Показать всю диаграмму', fit));
  menu.replaceChildren(...entries);
  menu.style.left = Math.min(event.clientX, window.innerWidth - 240) + 'px';
  menu.style.top = Math.min(event.clientY, window.innerHeight - 300) + 'px';
  menu.hidden = false;
  renderSelection();
};
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('#context-menu')) $('context-menu').hidden = true;
});

function editingText(target) { return target instanceof Element && !!target.closest('input,textarea,select,[contenteditable]'); }
function copyNodes() {
  if (!state.sheet) return null;
  const branch=new Set();
  for(const id of selection) for(const child of ancestry(state.sheet.nodes,id))branch.add(child);
  const nodes=state.sheet.nodes.filter(n=>branch.has(n.id));
  if(!nodes.length)return null;
  const ids = new Set(nodes.map(node => node.id));
  clipboard = structuredClone({
    format: 'archi-sirius-clipboard', model: state.sheet.modelId, sheet: state.sheet.id, nodes,
    links: state.sheet.links.filter(link => ids.has(link.source) && ids.has(link.target))
  });
  notice(nodes.length === 1 ? 'Элемент скопирован.' : 'Элементы скопированы.');
  return JSON.stringify(clipboard);
}
function parseClipboard(raw) {
  try {
    const data = JSON.parse(raw);
    if (data.format !== 'archi-sirius-clipboard' || !Array.isArray(data.nodes) || !Array.isArray(data.links)
        || !data.nodes.length || data.nodes.length > 1000 || data.links.length > 4000) return null;
    if (!data.nodes.every(node => node && typeof node.name === 'string' && typeof node.id === 'string'
        && typeof node.kind === 'string' && typeof node.family === 'string'
        && [node.x, node.y, node.width, node.height].every(Number.isFinite))) return null;
    return data;
  } catch { return null; }
}
function pasteNodes(data) {
  if (!canEdit() || !data) return;
  const from = bounds(data.nodes);
  const sameSheet = data.sheet === state.sheet.id;

  const dims = dimensions();
  const shift = { x: sameSheet ? gridStep : state.camera.x + (dims.width - from.width) / 2 - from.x,
    y: sameSheet ? gridStep : state.camera.y + (dims.height - from.height) / 2 - from.y };
  const ids = new Map(data.nodes.map(node => [node.id, crypto.randomUUID()]));
  const concepts = new Map();
  selection.clear();
  for (const origin of data.nodes) {
    const node = structuredClone(origin);
    node.id = ids.get(origin.id);
    node.parent = ids.get(origin.parent) ?? null;
    {
      const original = origin.concept ?? origin.id;
      if (!concepts.has(original)) concepts.set(original, node.id);
      node.concept = concepts.get(original);
      node.externalId = '';
    }
    node.x = snap(node.x + shift.x, false);
    node.y = snap(node.y + shift.y, false);
    state.sheet.nodes.push(node);
    selection.add(node.id);
  }
  for (const origin of data.links) {
    if (!origin || !ids.has(origin.source) || !ids.has(origin.target)) continue;
    const link = structuredClone(origin);
    Object.assign(link, { id: crypto.randomUUID(), externalId:'', source: ids.get(origin.source), target: ids.get(origin.target) });
    const kind = compatibleType(link.kind, relationshipChoices(entity(link.source), entity(link.target), state.catalog, state.sheet.nodes));
    if (!kind) continue;
    link.kind = kind;
    for (const point of link.route?.points ?? []) { point.x += shift.x; point.y += shift.y; }
    state.sheet.links.push(link);
  }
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
  else notice('Скопируйте элемент или группу элементов на холсте.');
});
document.addEventListener('copy', event => {
  if (editingText(event.target) || dialog.open) return;
  const data = copyNodes();
  if (!data) return;
  event.clipboardData.setData('text/plain', data);
  event.preventDefault();
});
document.addEventListener('paste', event => {
  if (editingText(event.target) || dialog.open || !canEdit()) return;
  const data = parseClipboard(event.clipboardData.getData('text/plain')) ?? clipboard;
  if (!data) return;
  event.preventDefault();
  pasteNodes(data);
});

document.addEventListener('keyup', event => { if (event.code === 'Space') spaceHeld = false; });
window.addEventListener('blur', () => { spaceHeld = false; });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    $('context-menu').hidden = true;
    cancelTool();
    updateToolbar();
  }
  if (dialog.open) return;
  const command = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (command && key === 's') { event.preventDefault(); $(event.shiftKey?'save-model':'save-changes').click(); return; }
  if (editingText(event.target)) return;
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
  if (event.code === 'Space' && event.target === canvas) { event.preventDefault(); spaceHeld = true; }
  if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeSelection(); }
  if (event.key === 'F2' && selection.size === 1) { event.preventDefault(); renameOnCanvas(selection.values().next().value); }
});
function applyArrangement(command) {
  if (!canEdit()) return;
  if (arrange(state.sheet, selection, command, state.catalog.groups.map(group => group.key))) {
    changed();
    renderSelection();
  } else notice('Выберите как минимум два элемента.');
}
$('arrange-menu').onclick = event => {
  const command = event.target.dataset.arrange;
  if (!command) return;
  $('arrange-menu').open = false;
  applyArrangement(command);
};
$('appearance').onclick = () => {
  if (!canEdit()) return;
  const appearance = state.sheet.appearance;
  const spacing = input('spacing', appearance.spacing, 'number');
  Object.assign(spacing, { min: '16', max: '160', required: true });
  const mode = select([['classic', 'Карточка со значком'], ['symbol', 'Крупный символ']], appearance.mode, 'mode');
  const captions = input('captions', appearance.captions, 'checkbox');
  const grid = input('grid', appearance.grid, 'checkbox');
  const routeMode = select([['straight', 'Прямой'], ['orthogonal', 'Прямоугольный'],
    ['smart', 'Автоматический обход'], ['smooth', 'Автоматический со скруглением']], routing(appearance), 'routing');
  const update = () => {
    if (!spacing.checkValidity()) return;
    Object.assign(appearance, { mode: mode.value, captions: captions.checked, grid: grid.checked,
      orthogonal: routeMode.value !== 'straight', routing: routeMode.value, spacing: Number(spacing.value) });
    changed();
    renderCanvas();
  };
  for (const control of [mode, captions, grid, routeMode, spacing]) control.oninput = update;
  $('dialog-cancel').hidden = true;
  dialog.addEventListener('close', () => $('dialog-cancel').hidden = false, { once: true });
  showDialog('Настройки представления', [
    field('Вид элементов ArchiMate', mode),
    field('Названия внутри элементов', captions, 'check-field'),
    field('Сетка холста', grid, 'check-field'),
    field('Маршрутизация связей', routeMode),
    button('Убрать все ручные изгибы', () => resetRoutes(true)),
    field('Интервал при раскладке, px', spacing)
  ], () => {}, 'Готово');
};

function modelSheets() {
  return visibleSheets().filter(s=>s.modelId===state.sheet?.modelId).map(draftTarget);
}
function pick(title, options, initial, action) {
  if (!options.length) {notice('Нет доступных вариантов.');return}
  const control=select(options,initial??options[0][0],'choice');
  showDialog(title,[field('Выбор',control)],v=>action(v.get('choice')),'Выбрать');
}
function exportView(format) {
  const exporters={sequence:[sequenceText,'txt'],archimate:[archimateXML,'xml'],drawio:[drawioXML,'drawio']};
  const sheets=modelSheets().filter(s=>format==='drawio'||s.nodes.some(n=>notation(n.family)===format));
  const preferred=sheets.find(s=>s.id===state.sheet?.id)??sheets[0];
  pick('Экспорт представления',sheets.map(s=>[s.id,s.name]),preferred?.id,async id=>{
    const sheet=sheets.find(s=>s.id===id);
    const [convert,extension]=exporters[format];
    await saveFile(new Blob([convert(sheet)],{type:format==='sequence'?'text/plain':'application/xml'}),filename(sheet.name)+'.'+extension);
  });
}
$('sequence-file').onchange=run(async e=>{
  const file=e.target.files[0]; e.target.value=''; if(!file)return;
  if(file.size>3000000) throw new Error('Текстовая диаграмма превышает 3 МБ.');
  const model=readSequence(await file.text(),file.name);
  await importModel(new File([JSON.stringify(model)],file.name+'.archisirius'),'model',model.sheets[0].name);
  remember('path.'+state.sheet.id,window.studioPickedPath??file.name);
});
function recentModels() {
  const closed=closedModels.get(state.project?.id);
  const models=new Map(state.sheets.map(s=>[s.modelId,s]));
  const recent=[...(closed??[])].reverse().filter(id=>models.has(id));
  pick('Последние открытые модели',recent.map(id=>[id,models.get(id).modelName]),null,id=>{
    closed.delete(id);remember('closed.'+state.project.id,JSON.stringify([...closed]));chooseSheet(models.get(id));
  });
}
function cutSelection() {
  if (!canEdit() || !copyNodes()) return;
  const ids=new Set(clipboard.nodes.map(n=>n.id));
  state.sheet.nodes=state.sheet.nodes.filter(n=>!ids.has(n.id));
  deleteLinks(new Set(state.sheet.links.filter(l=>ids.has(l.source)||ids.has(l.target)).map(l=>l.id)));
  selection.clear();changed();render();
}
document.addEventListener('cut',event=>{
  if(editingText(event.target)||dialog.open||!canEdit()||!selection.size)return;
  cutSelection();
  if(clipboard){event.clipboardData.setData('text/plain',JSON.stringify(clipboard));event.preventDefault()}
});
window.studioCommand=run(async command=>{
  if(['copy','cut','paste','all'].includes(command)&&editingText(document.activeElement)){
    document.execCommand(command==='all'?'selectAll':command);return;
  }
  if(dialog.open || state.busy)return;
  if(command.startsWith('panel-')) return togglePanel(command.slice(6));
  if(command.endsWith('-export')) return exportView(command.split('-')[0]);
  switch(command) {
    case 'reset-layout':return resetPanels();
    case 'close-model':if(state.sheet)closeModel(state.sheet.modelId);return;
    case 'new-view':if(state.sheet)namedDialog('Новое представление','',name=>newDiagram(name,state.sheet.modelId));return;
    case 'recent':return recentModels();
    case 'choose-project':return pick('Выбрать проект',state.projects.map(p=>[p.id,p.name]),state.project?.id,id=>openProject(state.projects.find(p=>p.id===id)));
    case 'cut':cutSelection();if(clipboard)await navigator.clipboard?.writeText(JSON.stringify(clipboard)).catch(()=>{});return;
    case 'all':for(const n of state.sheet?.nodes??[])selection.add(n.id);renderSelection();return;
    case 'quit':notice('Для выхода из веб-редактора закройте вкладку.');return;
    default:$(command)?.click();
  }
});
async function setupMenus(){
  setupPanels();
  if(window.webkit?.messageHandlers?.saveExport)return;
  const groups=await request('/archistudio/menus.json');
  for(const [name,entries] of Object.entries(groups)){
    const root=html('details'), menu=html('div',null,{class:'menu'});
    root.append(html('summary',name),menu);
    root.ontoggle=()=>{if(root.open)for(const other of $('app-menus').children)if(other!==root)other.open=false};
    for(const [label,id] of entries)menu.append(button(label,()=>{root.open=false;window.studioCommand(id)}));
    $('app-menus').append(root);
  }
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#app-menus'))for(const root of $('app-menus').children)root.open=false});
}
function rememberTool(tool){
  const recent=readTools().filter(x=>x.kind!==tool.kind||x.family!==tool.family);
  recent.unshift({kind:tool.kind,family:tool.family});
  state.sheet.details={...state.sheet.details,recentTypes:recent.slice(0,10)};
  renderTools();
}
function readTools(){return state.sheet?.details?.recentTypes??[]}
function renderTools(){
  const bar=$('recent-tools');
  const entries=readTools();
  bar.hidden=!entries.length;
  bar.replaceChildren(...entries.map(({kind,family})=>{
    const b=button(null,()=>{if(canEdit()){state.tool={kind,family};state.linkFrom=null;updateToolbar()}},{title:title(kind),'aria-label':title(kind)});
    b.append(glyph(kind,family));return b;
  }));
}

run(async () => {
  const [catalog, matrix] = await Promise.all([
    request('/api/archistudio/catalog'), request('/archistudio/relationships.json'), refreshProjects()
  ]);
  state.catalog = { ...catalog, matrix };
  const preferred = state.projects.find(project => project.id === recall('project')) ?? state.projects[0];
  if (preferred) await openProject(preferred);
  else render();
  await setupMenus();fit();
})();
