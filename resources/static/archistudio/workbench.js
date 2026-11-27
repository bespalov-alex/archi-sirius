import { glyph, familyLabel, isBpmn, svg, title, tone } from './notation.js';
import { ancestry, arrange, bounds, canNest, drawing, expandContainers, measure, moveBranch, normalize, png } from './diagram.js';

const $ = id => document.getElementById(id);
const canvas = $('diagram');
const dialog = $('dialog');
const selection = new Set();
const state = {
  projects: [], project: null, sheet: null, sheets: [], catalog: null,
  palette: 'archimate', tool: null, linkFrom: null, hover: null, drag: null,
  camera: { x: 0, y: 0, zoom: 1 }, generation: 0, saved: 0, busy: false
};
let saveTimer, saving, toastTimer, submitDialog;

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
  try { localStorage.setItem('archi-sirius.' + name, value); } catch { /* storage can be disabled */ }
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
  await flushSave();
  state.busy = true;
  try {
    const result = await request('/api/archistudio/' + project.currentEditingContext.id + '/sheets');
    state.project = project;
    remember('project', project.id);
    state.sheets = result.sheets;
    const preferred = !focusFirst && recall('sheet.' + project.id);
    chooseSheet(state.sheets.find(sheet => sheet.id === preferred) ?? state.sheets[0]);
  } finally {
    state.busy = false;
    render();
  }
}
function chooseSheet(sheet) {
  state.sheet = sheet ? normalize(structuredClone(sheet)) : null;
  if (sheet) remember('sheet.' + state.project.id, sheet.id);
  state.generation = state.saved = 0;
  selection.clear();
  cancelTool();
  fit();
  render();
}
async function newDiagram(name) {
  await flushSave();
  if (!state.project) await createProject(name, false);
  const result = await request(endpoint(), { method: 'POST', body: JSON.stringify({ name }) });
  state.sheets = result.sheets;
  chooseSheet(state.sheets.find(sheet => sheet.id === result.active));
}
function isDirty() { return state.saved !== state.generation; }
function changed() {
  state.generation++;
  $('save-status').textContent = 'Сохранение…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(run(flushSave), 350);
}
function flushSave() {
  clearTimeout(saveTimer);
  saving ??= drainSave().finally(() => { saving = null; });
  return saving;
}
async function drainSave() {
  while (state.sheet && isDirty()) {
    const current = state.sheet;
    const generation = state.generation;
    const update = { revision: current.revision, sheet: current };
    try {
      const result = await request(endpoint('/sheets/' + encodeURIComponent(current.id)),
        { method: 'PUT', body: JSON.stringify(update) });
      const next = result.sheets.find(sheet => sheet.id === current.id);
      state.sheets = result.sheets;
      current.revision = next.revision;
      state.saved = generation;
      renderDiagramList();
      $('save-status').textContent = isDirty() ? 'Сохранение…' : 'Сохранено';
    } catch (error) {
      $('save-status').textContent = 'Ошибка сохранения';
      throw error;
    }
  }
}
window.addEventListener('beforeunload', event => {
  if (isDirty()) { event.preventDefault(); event.returnValue = ''; }
});

async function openFile(control, format) {
  const file = control.files[0];
  if (!file) return;
  control.value = '';
  await flushSave();
  if (!state.project) await createProject(file.name.replace(/\.[^.]+$/, '') || 'Импорт', false);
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
      notice('XML импортирован.' + (warnings.length ? '\n' + warnings.slice(0, 4).join('\n') : ''), warnings.length > 0);
    }
  } finally {
    state.busy = false;
    render();
  }
}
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
$('new-diagram').onclick = () => namedDialog('Новая диаграмма', '', newDiagram);
$('projects').onchange = run(event => openProject(state.projects.find(item => item.id === event.target.value)));
$('xml-file').onchange = run(() => openFile($('xml-file'), 'xml'));
$('model-file').onchange = run(() => openFile($('model-file'), 'model'));
$('save-model').onclick = run(async () => {
  await flushSave();
  const file = { format: 'archi-sirius', version: 1, sheets: state.sheets };
  const saved = await saveFile(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }), filename(state.project.name) + '.archisirius');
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
function renderDiagramList() {
  $('diagrams').replaceChildren(...state.sheets.map(sheet => button(sheet.name, run(async () => {
    if (state.busy || sheet.id === state.sheet?.id) return;
    await flushSave();
    chooseSheet(state.sheets.find(item => item.id === sheet.id));
  }), { 'aria-current': String(sheet.id === state.sheet?.id), title: sheet.name })));
}
function paletteItem(kind, family, label, handler, className) {
  const item = button(null, handler, { class: className, title: label });
  const [fill, border] = tone(family);
  item.style.setProperty('--item-fill', fill);
  item.style.setProperty('--item-border', border);
  item.append(glyph(kind, family), html('span', label));
  return item;
}
function renderPalette() {
  if (!state.catalog) return;
  const query = $('palette-search').value.toLowerCase().trim();
  const groups = state.catalog.groups.filter(group => isBpmn(group.key) === (state.palette === 'bpmn'));
  const visible = [];
  for (const group of groups) {
    const matches = group.types.filter(kind => title(kind).toLowerCase().includes(query) || kind.toLowerCase().includes(query));
    if (!matches.length) continue;
    const details = html('details', null, { open: '' });
    details.append(html('summary', familyLabel(group.key)));
    for (const kind of matches) {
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
      details.append(item);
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
  for (const [mode, bpmn] of [['ArchiMate', false], ['BPMN', true]]) {
    const section = html('details', null, { open: '' });
    section.append(html('summary', mode));
    const nodes = state.sheet.nodes.filter(node => isBpmn(node.family) === bpmn);
    const children = new Map();
    for (const node of nodes) {
      if (!children.has(node.parent)) children.set(node.parent, []);
      children.get(node.parent).push(node);
    }
    const append = (node, depth) => {
      if (seen.has(node.id)) return;
      seen.add(node.id);
      const name = node.name || title(node.kind);
      if (!query || (name + ' ' + title(node.kind)).toLowerCase().includes(query)) {
        const row = paletteItem(node.kind, node.family, name, () => jump(node), 'nav-row');
        row.style.paddingLeft = Math.min(50, 6 + depth * 13) + 'px';
        row.setAttribute('aria-current', String(selection.has(node.id)));
        section.append(row);
      }
      for (const child of children.get(node.id) ?? []) append(child, depth + 1);
    };
    const ids = new Set(nodes.map(node => node.id));
    for (const node of nodes) if (!ids.has(node.parent)) append(node, 0);
    if (section.children.length > 1) groups.push(section);
  }
  const byId = new Map(state.sheet.nodes.map(node => [node.id, node]));
  const links = html('details', null, { open: '' });
  links.append(html('summary', 'Связи'));
  for (const link of state.sheet.links) {
    const source = byId.get(link.source)?.name;
    const target = byId.get(link.target)?.name;
    const label = (link.name || title(link.kind)) + ' · ' + source + ' → ' + target;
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

function renderInspector() {
  const area = $('inspector');
  const node = state.sheet?.nodes.find(item => selection.has(item.id));
  const link = state.sheet?.links.find(item => selection.has(item.id));
  if (!state.sheet || selection.size > 1) {
    area.replaceChildren(html('p', selection.size > 1 ? 'Выбрано элементов: ' + selection.size : 'Откройте диаграмму.', { class: 'quiet' }));
    return;
  }
  const object = node ?? link ?? state.sheet;
  const form = html('form');
  const name = input('name', object.name);
  name.maxLength = 250;
  if (!link) name.required = true;
  if (link) name.placeholder = 'Пустая подпись скрыта';
  const notes = html('textarea', object.documentation, { name: 'documentation', maxlength: '100000' });
  form.append(field(link ? 'Подпись связи' : 'Название', name), field('Описание', notes));
  if (node || link) form.prepend(html('div', title(object.kind), { class: 'quiet' }));
  if (node && !isBpmn(node.family)) {
    const mode = select([['', 'Как на диаграмме'], ['classic', 'Карточка со значком'], ['symbol', 'Крупный символ']], node.presentation, 'presentation');
    form.append(field('Представление элемента', mode));
  }
  if (link) {
    const source = state.sheet.nodes.find(item => item.id === link.source);
    const target = state.sheet.nodes.find(item => item.id === link.target);
    form.append(html('div', [source?.name, target?.name].join(' → '), { class: 'quiet' }));
  }
  form.append(html('button', 'Применить', { type: 'submit' }));
  for (const control of form.elements) control.disabled = !canEdit();
  form.onsubmit = event => {
    event.preventDefault();
    if (!canEdit()) return;
    const values = new FormData(form);
    const label = String(values.get('name')).trim();
    if (object === state.sheet && !label) { notice('Введите название диаграммы.', true); return; }
    object.name = label;
    object.documentation = String(values.get('documentation'));
    if (values.has('presentation')) node.presentation = String(values.get('presentation'));
    changed();
    renderSelection();
    $('active-title').textContent = state.sheet.name;
  };
  area.replaceChildren(form);
}
function updateToolbar() {
  const edit = canEdit();
  const node = state.sheet?.nodes.find(item => selection.has(item.id));
  const selected = selection.size;
  for (const id of ['connect', 'appearance']) $(id).disabled = !edit;
  $('remove').disabled = !edit || !selected;
  $('detach').disabled = !edit || selected !== 1 || !node?.parent;
  $('fit').disabled = !state.sheet;
  $('export-png').disabled = !state.sheet?.nodes.length || state.busy;
  $('save-model').disabled = !state.sheets.length || state.busy;
  $('new-diagram').disabled = state.busy;
  $('projects').disabled = state.busy || !state.projects.length;
  $('new-project').disabled = state.busy;
  $('xml-file').disabled = $('model-file').disabled = state.busy;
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
  renderProjects(); renderDiagramList(); renderPalette(); renderSelection(); renderBlank();
  $('active-title').textContent = state.sheet?.name ?? 'Рабочая область';
  $('save-status').textContent = state.sheet?.readOnly ? 'Только чтение' : isDirty() ? 'Сохранение…' : '';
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
    const step = 22;
    const grid = svg('pattern', { id: 'canvas-grid', width: step, height: step, patternUnits: 'userSpaceOnUse' },
      svg('circle', { cx: 1, cy: 1, r: Math.min(1.1, 1.1 / zoom), fill: '#b0bfd3', opacity: '.58' }));
    layers.push(svg('defs', {}, grid), svg('rect', { x, y, width, height, fill: 'url(#canvas-grid)' }));
  }
  layers.push(drawing(state.sheet, selection, state.hover));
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
function addNode(tool, position) {
  const size = measure(tool.family, tool.kind);
  const node = { id: crypto.randomUUID(), name: title(tool.kind), documentation: '', externalId: '',
    ...tool, ...size, x: Math.round(position.x - size.width / 2), y: Math.round(position.y - size.height / 2),
    presentation: '', parent: null };
  state.sheet.nodes.push(node);
  selection.clear();
  selection.add(node.id);
  cancelTool();
  changed();
  renderBlank();
  renderSelection();
  $('inspector').querySelector('[name="name"]')?.select();
}
function selectId(id, multi) {
  if (!multi) selection.clear();
  if (multi && selection.has(id)) selection.delete(id);
  else selection.add(id);
}
function makeLink(source, target, kind, nested = false) {
  return { id: crypto.randomUUID(), name: '', documentation: '', externalId: '', kind, source, target, nested };
}
function relations(source, target) {
  if (isBpmn(source.family) !== isBpmn(target.family)) return ['CrossNotationLink'];
  return isBpmn(source.family) ? state.catalog.bpmnLinks : state.catalog.archimateLinks;
}
function connectNodes(source, target) {
  const types = relations(source, target);
  const kind = select(types.map(type => [type, title(type)]), types[0], 'kind');
  showDialog('Тип связи', [html('p', source.name + ' → ' + target.name, { class: 'quiet' }), field('Связь', kind)], values => {
    const link = makeLink(source.id, target.id, String(values.get('kind')));
    state.sheet.links.push(link);
    selection.clear();
    selection.add(link.id);
    changed();
    renderSelection();
  }, 'Создать связь');
}
function detach(node) {
  state.sheet.links = state.sheet.links.filter(link => !link.nested
    || !((link.source === node.id && link.target === node.parent) || (link.target === node.id && link.source === node.parent)));
  node.parent = null;
}
function nest(node, parent, dropped) {
  const choices = [...state.catalog.archimateLinks, ''].map(type => [type, type ? title(type) : 'Только визуальное вложение']);
  const kind = select(choices, 'Association', 'kind');
  const direction = select([['out', parent.name + ' → ' + node.name], ['in', node.name + ' → ' + parent.name]], 'out', 'direction');
  showDialog('Вложить элемент', [
    html('p', '«' + node.name + '» будет помещён внутрь «' + parent.name + '».', { class: 'quiet' }),
    field('Связь ArchiMate', kind), field('Направление связи', direction)
  ], values => {
    detach(node);
    node.parent = parent.id;
    const targetX = Math.max(parent.x + 14, Math.min(dropped.x, parent.x + parent.width - node.width - 14));
    const targetY = Math.max(parent.y + 30, Math.min(dropped.y, parent.y + parent.height - node.height - 25));
    moveBranch(state.sheet, node.id, targetX - node.x, targetY - node.y);
    expandContainers(state.sheet, node.id);
    const relationship = String(values.get('kind'));
    if (relationship) {
      const [from, to] = values.get('direction') === 'out' ? [parent, node] : [node, parent];
      if (!state.sheet.links.some(link => link.source === from.id && link.target === to.id && link.kind === relationship)) {
        state.sheet.links.push(makeLink(from.id, to.id, relationship, true));
      }
    }
    changed();
    renderSelection();
  }, 'Вложить');
}
function targetContainer(node, point, affected) {
  return [...state.sheet.nodes].reverse().find(target => !affected.has(target.id) && canNest(node, target)
    && point.x >= target.x && point.x <= target.x + target.width
    && point.y >= target.y && point.y <= target.y + target.height);
}
canvas.ondragover = event => {
  if (canEdit() && event.dataTransfer.types.includes('application/x-archisirius-element')) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }
};
canvas.ondrop = event => {
  if (!canEdit()) return;
  const data = event.dataTransfer.getData('application/x-archisirius-element');
  if (!data) return;
  event.preventDefault();
  const tool = JSON.parse(data);
  const group = state.catalog.groups.find(item => item.key === tool.family && item.types.includes(tool.kind));
  if (group) addNode({ kind: tool.kind, family: group.key }, modelPoint(event));
};
canvas.onpointerdown = event => {
  if (event.button !== 0 || !state.sheet) return;
  const nodeId = event.target.closest('[data-node]')?.dataset.node;
  const linkId = event.target.closest('[data-link]')?.dataset.link;
  const multi = event.shiftKey || event.metaKey;
  if (canEdit() && state.tool === 'link') {
    if (!nodeId) return;
    if (!state.linkFrom) state.linkFrom = state.sheet.nodes.find(item => item.id === nodeId);
    else {
      const from = state.linkFrom;
      const to = state.sheet.nodes.find(item => item.id === nodeId);
      cancelTool();
      connectNodes(from, to);
    }
    updateToolbar();
    return;
  }
  if (canEdit() && state.tool) { addNode(state.tool, modelPoint(event)); return; }
  if (nodeId || linkId) {
    selectId(nodeId || linkId, multi);
    renderSelection();
    if (!nodeId || multi || !canEdit()) return;
  } else if (!multi) {
    selection.clear();
    renderSelection();
  }
  canvas.setPointerCapture(event.pointerId);
  const affected = nodeId ? ancestry(state.sheet.nodes, nodeId) : new Set();
  state.drag = { id: nodeId, pointer: event.pointerId, affected, px: event.clientX, py: event.clientY,
    before: new Map(state.sheet.nodes.filter(node => affected.has(node.id)).map(node => [node.id, [node.x, node.y]])),
    camera: { ...state.camera }, moved: false };
};
canvas.onpointermove = event => {
  const drag = state.drag;
  if (!drag || drag.pointer !== event.pointerId) return;
  const dx = (event.clientX - drag.px) / state.camera.zoom;
  const dy = (event.clientY - drag.py) / state.camera.zoom;
  if (!drag.moved && Math.hypot(dx, dy) < 3) return;
  drag.moved = true;
  if (drag.id) {
    for (const node of state.sheet.nodes) {
      const before = drag.before.get(node.id);
      if (before) { node.x = Math.round(before[0] + dx); node.y = Math.round(before[1] + dy); }
    }
    const node = state.sheet.nodes.find(item => item.id === drag.id);
    state.hover = targetContainer(node, modelPoint(event), drag.affected)?.id;
  } else {
    state.camera.x = drag.camera.x - dx;
    state.camera.y = drag.camera.y - dy;
  }
  renderCanvas();
};
function finishPointer(event, cancelled) {
  const drag = state.drag;
  if (!drag || drag.pointer !== event.pointerId) return;
  state.drag = null;
  const parent = state.sheet.nodes.find(item => item.id === state.hover);
  state.hover = null;
  if (drag.moved && drag.id) {
    const node = state.sheet.nodes.find(item => item.id === drag.id);
    if (cancelled) {
      for (const member of state.sheet.nodes) {
        const before = drag.before.get(member.id);
        if (before) [member.x, member.y] = before;
      }
    } else if (parent && parent.id !== node.parent) {
      const x = node.x, y = node.y;
      for (const member of state.sheet.nodes) {
        const before = drag.before.get(member.id);
        if (before) [member.x, member.y] = before;
      }
      nest(node, parent, { x, y });
    } else {
      if (node.parent && !parent) detach(node);
      expandContainers(state.sheet, node.id);
      changed();
    }
    renderSelection();
  }
}
canvas.onpointerup = event => finishPointer(event, false);
canvas.onpointercancel = event => finishPointer(event, true);

$('connect').onclick = () => {
  if (!canEdit()) return;
  if (state.tool === 'link') cancelTool();
  else {
    state.tool = 'link';
    state.linkFrom = selection.size === 1 ? state.sheet.nodes.find(item => selection.has(item.id)) : null;
  }
  updateToolbar();
};
$('detach').onclick = () => {
  const node = state.sheet.nodes.find(item => selection.has(item.id));
  if (!canEdit() || !node?.parent) return;
  detach(node);
  changed();
  renderSelection();
};
function removeSelection() {
  if (!canEdit() || !selection.size) return;
  showDialog('Удалить выделенное', [html('p', 'Выбрано объектов: ' + selection.size + '. Вложенные элементы останутся на холсте.', { class: 'quiet' })], () => {
    state.sheet.nodes = state.sheet.nodes.filter(node => !selection.has(node.id));
    for (const node of state.sheet.nodes) if (selection.has(node.parent)) node.parent = null;
    state.sheet.links = state.sheet.links.filter(link => !selection.has(link.id) && !selection.has(link.source) && !selection.has(link.target));
    selection.clear();
    changed();
    renderBlank();
    renderSelection();
  }, 'Удалить');
}
$('remove').onclick = removeSelection;
document.addEventListener('keydown', event => {
  if (dialog.open || event.target.closest('input,textarea,select,button')) return;
  if (event.key === 'Escape') { cancelTool(); updateToolbar(); }
  if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeSelection(); }
  if (event.key === 'F2') { event.preventDefault(); $('inspector').querySelector('[name="name"]')?.select(); }
});
$('arrange-menu').onclick = event => {
  const command = event.target.dataset.arrange;
  if (!command) return;
  $('arrange-menu').open = false;
  if (!canEdit()) return;
  if (arrange(state.sheet, selection, command, state.catalog.groups.map(group => group.key))) {
    changed();
    renderSelection();
  } else notice('Выберите как минимум два элемента.');
};
$('appearance').onclick = () => {
  if (!canEdit()) return;
  const appearance = state.sheet.appearance;
  const spacing = input('spacing', appearance.spacing, 'number');
  Object.assign(spacing, { min: '16', max: '160', required: true });
  showDialog('Настройки представления', [
    field('Вид элементов ArchiMate', select([['classic', 'Карточка со значком'], ['symbol', 'Крупный символ']], appearance.mode, 'mode')),
    field('Подписи под элементами', input('captions', appearance.captions, 'checkbox'), 'check-field'),
    field('Сетка холста', input('grid', appearance.grid, 'checkbox'), 'check-field'),
    field('Прямоугольные линии связей', input('orthogonal', appearance.orthogonal, 'checkbox'), 'check-field'),
    field('Интервал при раскладке, px', spacing)
  ], values => {
    state.sheet.appearance = { mode: String(values.get('mode')), captions: values.has('captions'),
      grid: values.has('grid'), orthogonal: values.has('orthogonal'), spacing: Number(values.get('spacing')) };
    changed();
    renderCanvas();
  });
};

run(async () => {
  const [catalog] = await Promise.all([request('/api/archistudio/catalog'), refreshProjects()]);
  state.catalog = catalog;
  const preferred = state.projects.find(project => project.id === recall('project')) ?? state.projects[0];
  if (preferred) await openProject(preferred);
  else render();
})();
