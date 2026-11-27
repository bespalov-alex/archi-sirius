import { glyph, familyLabel, notation, svg, title, tone } from './notation.js';
import { ancestry, arrange, bounds, canNest, drawing, expandContainers, extendLifelines, measure, moveBranch, normalize, png } from './diagram.js';
import { emptyRoute, gridStep, linkGeometry, message, nearestSegment, nearestSide, participant, resizeNode, sidePoint, snap, timeBase } from './geometry.js';
import { controls } from './editor-controls.js';

const $ = id => document.getElementById(id);
const canvas = $('diagram');
const dialog = $('dialog');
const selection = new Set();
const state = {
  projects: [], project: null, sheet: null, sheets: [], catalog: null,
  palette: 'archimate', tool: null, linkFrom: null, hover: null, drag: null,
  camera: { x: 0, y: 0, zoom: 1 }, generation: 0, saved: 0, busy: false
};
let saveTimer, saving, toastTimer, submitDialog, clipboard;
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
async function newDiagram(name, model = null) {
  await flushSave();
  if (!state.project) await createProject(name, false);
  const result = await request(endpoint(), { method: 'POST', body: JSON.stringify({ name, model }) });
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
  while (state.sheet && isDirty() && !state.drag) {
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
  if (/\.(archimate|xml)$/i.test(file.name)) format = 'xml';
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
      notice('Модель ArchiMate импортирована.' + (warnings.length ? '\n' + warnings.slice(0, 4).join('\n') : ''), warnings.length > 0);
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
$('new-diagram').onclick = () => namedDialog('Новая модель', '', newDiagram);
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
  const container = $('diagrams');
  const groups = new Map();
  for (const sheet of state.sheets) {
    if (!groups.has(sheet.modelId)) groups.set(sheet.modelId, []);
    groups.get(sheet.modelId).push(sheet);
  }
  const list = [];
  for (const [modelId, sheets] of groups) {
    const active = state.sheet?.modelId === modelId;
    const first = sheets[0];
    const model = html('details', null, { 'data-model': modelId });
    model.open = expandedModels.get(modelId) ?? active;
    model.ontoggle = () => {
      if (model.isConnected) expandedModels.set(modelId, model.open);
    };
    const add = button('＋ Вид', event => {
      event.preventDefault();
      namedDialog('Новое представление', '', name => newDiagram(name, modelId));
    }, { class: 'add-view', title: 'Добавить представление', 'aria-label': 'Добавить представление в ' + first.modelName });
    add.disabled = first.readOnly || state.busy;
    const titleRow = html('summary', null, { class: 'model-title' });
    titleRow.append(html('span', first.modelName, { title: first.modelName }), add);
    model.append(titleRow);
    const viewList = html('details', null, { class: 'model-branch', open: '' });
    viewList.append(html('summary', 'Представления'));
    for (const sheet of sheets) {
      viewList.append(button(sheet.name, run(async () => {
        if (state.busy || sheet.id === state.sheet?.id) return;
        await flushSave();
        chooseSheet(state.sheets.find(item => item.id === sheet.id));
      }), { 'aria-current': String(sheet.id === state.sheet?.id), title: sheet.name, 'data-view': sheet.id }));
    }
    const elements = html('details', null, { class: 'model-branch' });
    elements.open = expandedModels.get(modelId + ':elements') ?? false;
    elements.ontoggle = () => {
      if (elements.isConnected) expandedModels.set(modelId + ':elements', elements.open);
    };
    elements.append(html('summary', 'Элементы'));
    const concepts = new Map();
    for (const sheet of sheets) {
      for (const node of (sheet.id === state.sheet?.id ? state.sheet.nodes : sheet.nodes)) {
        if (!concepts.has(node.concept)) concepts.set(node.concept, node);
      }
    }
    for (const [kind, caption] of [['archimate', 'ArchiMate'], ['bpmn', 'BPMN'], ['sequence', 'Sequence']]) {
      const matches = [...concepts.values()].filter(node => notation(node.family) === kind);
      if (!matches.length) continue;
      const branch = html('details', null, { class: 'model-branch', open: '' });
      branch.append(html('summary', caption));
      for (const node of matches) {
        const row = paletteItem(node.kind, node.family, node.name || title(node.kind), () => {
          if (!canEdit() || state.sheet.modelId !== modelId) return;
          const occurrence = state.sheet.nodes.find(item => item.concept === node.concept);
          if (occurrence) jump(occurrence);
          else {
            state.tool = { kind: node.kind, family: node.family, name: node.name, documentation: node.documentation,
              externalId: node.externalId, concept: node.concept, presentation: node.presentation, style: node.style };
            state.linkFrom = null;
            updateToolbar();
          }
        }, 'palette-item');
        branch.append(row);
      }
      elements.append(branch);
    }
    model.append(viewList, elements);
    list.push(model);
  }
  container.replaceChildren(...list);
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
  const groups = state.catalog.groups.filter(group => notation(group.key) === state.palette);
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
  for (const [mode, family] of [['ArchiMate', 'archimate'], ['BPMN', 'bpmn'], ['Sequence', 'sequence']]) {
    const section = html('details', null, { open: '' });
    section.append(html('summary', mode));
    const nodes = state.sheet.nodes.filter(node => notation(node.family) === family);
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
  form.onsubmit = event => event.preventDefault();
  const name = input('name', object.name);
  name.maxLength = 250;
  if (link) name.placeholder = 'Введите текст на линии';
  const notes = html('textarea', object.documentation, { name: 'documentation', maxlength: '100000' });
  const update = () => {
    changed();
    renderCanvas();
    renderNavigator();
    $('active-title').textContent = state.sheet.name;
  };
  name.oninput = () => {
    if (!canEdit() || (object === state.sheet && !name.value.trim())) return;
    if (node) {
      for (const occurrence of state.sheet.nodes) if (occurrence.concept === node.concept) occurrence.name = name.value;
    } else object.name = name.value;
    update();
  };
  notes.oninput = () => {
    if (!canEdit()) return;
    if (node) {
      for (const occurrence of state.sheet.nodes) if (occurrence.concept === node.concept) occurrence.documentation = notes.value;
    } else object.documentation = notes.value;
    changed();
  };
  form.append(field(link ? 'Название связи' : 'Название', name), field('Описание', notes));
  if (node || link) form.prepend(html('div', title(object.kind), { class: 'quiet' }));
  if (node) {
    if (notation(node.family) === 'archimate') {
      const mode = select([['', 'Как на диаграмме'], ['classic', 'Карточка со значком'], ['symbol', 'Крупный символ']], node.presentation, 'presentation');
      mode.onchange = () => { node.presentation = mode.value; update(); };
      form.append(field('Значок', mode));
    }
    const style = node.style ?? {};
    const set = (key, value) => {
      if (!canEdit()) return;
      node.style = { ...node.style, [key]: value };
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
    const defaultVertical = state.sheet.nodes.some(child => child.parent === node.id) ? 'top' : 'middle';
    const vertical = select([['top', 'Сверху'], ['middle', 'По центру'], ['bottom', 'Снизу']], style.vertical ?? defaultVertical, 'vertical');
    vertical.onchange = () => set('vertical', vertical.value);
    const fontRow = html('div', null, { class: 'property-pair' });
    fontRow.append(field('Шрифт', font), field('Размер', size));
    const alignment = html('div', null, { class: 'property-pair' });
    alignment.append(field('По горизонтали', horizontal), field('По вертикали', vertical));
    form.append(colorField('Заливка', style.fill, tone(node.family)[0], value => set('fill', value)),
      colorField('Цвет текста', style.ink, '#19324f', value => set('ink', value)),
      fontRow, alignment, field('Полужирный', bold, 'check-field'));
  }
  if (link) {
    const source = state.sheet.nodes.find(item => item.id === link.source);
    const target = state.sheet.nodes.find(item => item.id === link.target);
    form.append(html('div', [source?.name, target?.name].join(' → '), { class: 'quiet' }));
    if (link.route) form.append(button('Сбросить маршрут', () => { link.route = null; update(); renderInspector(); }));
  }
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
    const step = gridStep;
    const grid = svg('pattern', { id: 'canvas-grid', width: step, height: step, patternUnits: 'userSpaceOnUse' },
      svg('circle', { cx: 1, cy: 1, r: Math.min(1.1, 1.1 / zoom), fill: '#b0bfd3', opacity: '.58' }));
    layers.push(svg('defs', {}, grid), svg('rect', { x, y, width, height, fill: 'url(#canvas-grid)' }));
  }
  const scene = drawing(state.sheet, selection, state.hover);
  layers.push(scene);
  if (canEdit()) layers.push(controls(state.sheet, selection, zoom, state.drag, scene));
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
  const id = crypto.randomUUID();
  const node = { id, name: title(tool.kind), documentation: '', externalId: '',
    presentation: '', style: null, concept: id, ...tool, ...size, x: Math.round(position.x - size.width / 2), y: Math.round(position.y - size.height / 2),
    parent: null };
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
  return { id: crypto.randomUUID(), name: '', documentation: '', externalId: '', kind, source, target, nested, route: null };
}
const crossLinks = [
  ['Trace', 'Трассирует'], ['Implements', 'Реализует'], ['Supports', 'Поддерживает'],
  ['CrossTrigger', 'Инициирует'], ['CrossNotationLink', 'Общая связь между нотациями']
];
function relations(source, target) {
  const from = notation(source.family), to = notation(target.family);
  if (from !== to) return crossLinks;
  if (from === 'sequence' && (!participant(source) || !participant(target))) return [['Association', 'Ассоциация']];
  const types = state.catalog[from + 'Links'];
  return types.map(type => [type, title(type)]);
}
function connectNodes(source, target, anchor = null, drop = null) {
  const types = relations(source, target);
  const kind = select(types, types[0][0], 'kind');
  showDialog('Тип связи', [html('p', source.name + ' → ' + target.name, { class: 'quiet' }), field('Связь', kind)], values => {
    const link = makeLink(source.id, target.id, String(values.get('kind')));
    if (anchor && drop) {
      link.route = message(link.kind) ? { ...emptyRoute(), messageOffset: Math.max(0, Math.round(drop.y - timeBase(source, target))) }
        : { ...emptyRoute(), source: anchor, target: nearestSide(target, drop) };
    }
    state.sheet.links.push(link);
    if (message(link.kind)) extendLifelines(state.sheet);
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
function nodeAt(point, exclude = null) {
  const nodes = state.sheet.nodes.filter(node => node.id !== exclude && point.x >= node.x && point.x <= node.x + node.width
    && point.y >= node.y && point.y <= node.y + node.height);
  return nodes.sort((a, b) => a.width * a.height - b.width * b.height)[0];
}

function pointerEdit(event, type, options) {
  event.preventDefault();
  canvas.focus({ preventScroll: true });
  canvas.setPointerCapture(event.pointerId);
  state.drag = { type, pointer: event.pointerId, start: modelPoint(event), moved: false, ...options };
}

function startRoute(event, element, link) {
  const source = state.sheet.nodes.find(node => node.id === link.source);
  const target = state.sheet.nodes.find(node => node.id === link.target);
  if (!source || !target) return;
  const before = structuredClone(link.route);
  const group = [...canvas.querySelectorAll('[data-link]')].find(item => item.dataset.link === link.id);
  const { points, sequence } = linkGeometry(link, source, target, state.sheet.appearance.orthogonal,
    Number(group?.dataset.offset ?? 0), Number(group?.dataset.sequenceIndex ?? 0));
  const data = element.dataset;
  const anchor = data.routeAnchor;
  const edit = data.bend != null ? Number(data.bend) : null;
  const index = link.route?.points?.length ? nearestSegment(points, modelPoint(event)) : 0;
  pointerEdit(event, 'route', { link, source, target, before, anchor, edit, index, sequence });
}

canvas.onpointerdown = event => {
  if (event.button !== 0 || !state.sheet) return;
  const target = event.target;
  const handleNode = target.dataset.controlNode;
  const handleLink = target.dataset.controlLink;
  const nodeId = target.closest('[data-node]')?.dataset.node;
  const linkId = target.closest('[data-link]')?.dataset.link;
  const multi = event.shiftKey || event.metaKey;
  if (canEdit() && !state.tool && handleNode) {
    const node = state.sheet.nodes.find(item => item.id === handleNode);
    if (target.dataset.resize) {
      const before = { x: node.x, y: node.y, width: node.width, height: node.height };
      pointerEdit(event, 'resize', { node, before, direction: target.dataset.resize,
        children: state.sheet.nodes.filter(item => item.parent === node.id) });
    } else if (target.dataset.connectSide) {
      const anchor = { side: target.dataset.connectSide, ratio: Number(target.dataset.connectRatio) };
      const origin = sidePoint(node, anchor);
      pointerEdit(event, 'connect', { node, anchor, origin, pointerPosition: origin });
      renderCanvas();
    }
    return;
  }
  if (canEdit() && !state.tool && handleLink) {
    const link = state.sheet.links.find(item => item.id === handleLink);
    startRoute(event, target, link);
    return;
  }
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
  if (canEdit() && state.tool) { addNode(state.tool, modelPoint(event)); canvas.focus(); return; }
  if (nodeId || linkId) {
    selectId(nodeId || linkId, multi);
    renderSelection();
    if (multi || !canEdit()) return;
    if (linkId) {
      startRoute(event, target, state.sheet.links.find(item => item.id === linkId));
      return;
    }
  } else if (!multi) {
    selection.clear();
    renderSelection();
  }
  const affected = nodeId ? ancestry(state.sheet.nodes, nodeId) : new Set();
  pointerEdit(event, 'move', { id: nodeId, affected, px: event.clientX, py: event.clientY,
    before: new Map(state.sheet.nodes.filter(node => affected.has(node.id)).map(node => [node.id, [node.x, node.y]])),
    camera: { ...state.camera } });
};

canvas.onpointermove = event => {
  const drag = state.drag;
  if (!drag || drag.pointer !== event.pointerId) return;
  const point = modelPoint(event);
  const dx = point.x - drag.start.x;
  const dy = point.y - drag.start.y;
  if (!drag.moved && Math.hypot(dx, dy) * state.camera.zoom < 3) return;
  drag.moved = true;
  if (drag.type === 'resize') {
    resizeNode(drag.node, drag.before, drag.direction, point, event.altKey, drag.children);
  } else if (drag.type === 'connect') {
    drag.pointerPosition = point;
    state.hover = nodeAt(point, drag.node.id)?.id;
  } else if (drag.type === 'route') {
    const route = structuredClone(drag.before) ?? emptyRoute();
    if (drag.sequence) {
      route.messageOffset = Math.max(0, snap(point.y - timeBase(drag.source, drag.target), true));
    } else if (drag.anchor) {
      route[drag.anchor] = nearestSide(drag[drag.anchor], point);
    } else {
      const position = { x: snap(point.x, true), y: snap(point.y, true) };
      route.points ??= [];
      if (drag.edit != null) route.points[drag.edit] = position;
      else route.points.splice(drag.index, 0, position);
    }
    drag.link.route = route;
  } else if (drag.id) {
    for (const node of state.sheet.nodes) {
      const before = drag.before.get(node.id);
      if (before) { node.x = Math.round(before[0] + dx); node.y = Math.round(before[1] + dy); }
    }
    const node = state.sheet.nodes.find(item => item.id === drag.id);
    state.hover = targetContainer(node, point, drag.affected)?.id;
  } else {
    state.camera.x = drag.camera.x - (event.clientX - drag.px) / state.camera.zoom;
    state.camera.y = drag.camera.y - (event.clientY - drag.py) / state.camera.zoom;
  }
  renderCanvas();
};

function finishPointer(event, cancelled) {
  const drag = state.drag;
  if (!drag || drag.pointer !== event.pointerId) return;
  state.drag = null;
  const parent = state.sheet.nodes.find(item => item.id === state.hover);
  state.hover = null;
  if (drag.type === 'connect') {
    const point = modelPoint(event);
    const target = nodeAt(point);
    if (drag.moved && !cancelled && target) connectNodes(drag.node, target, drag.anchor, point);
  } else if (drag.type === 'resize') {
    if (cancelled) Object.assign(drag.node, drag.before);
    else if (drag.moved) {
      expandContainers(state.sheet, drag.node.id);
      changed();
    }
  } else if (drag.type === 'route') {
    if (cancelled) drag.link.route = drag.before;
    else if (drag.moved) {
      if (drag.sequence) extendLifelines(state.sheet);
      changed();
    }
  } else if (drag.moved && drag.id) {
    const node = state.sheet.nodes.find(item => item.id === drag.id);
    if (cancelled || (parent && parent.id !== node.parent)) {
      const dropped = { x: node.x, y: node.y };
      for (const member of state.sheet.nodes) {
        const before = drag.before.get(member.id);
        if (before) [member.x, member.y] = before;
      }
      if (!cancelled) nest(node, parent, dropped);
    } else {
      if (node.parent && !parent) detach(node);
      expandContainers(state.sheet, node.id);
      changed();
    }
  }
  if (isDirty()) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(run(flushSave), 350);
  }
  renderSelection();
}

canvas.onpointerup = event => finishPointer(event, false);
canvas.onpointercancel = event => finishPointer(event, true);
canvas.ondblclick = event => {
  const handle = event.target;
  if (!canEdit() || handle.dataset.bend == null) return;
  const link = state.sheet.links.find(item => item.id === handle.dataset.controlLink);
  if (!link?.route?.points) return;
  link.route.points.splice(Number(handle.dataset.bend), 1);
  changed();
  renderSelection();
};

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
function editingText(target) { return target instanceof Element && !!target.closest('input,textarea,select,[contenteditable]'); }
function copyNodes() {
  if (!state.sheet) return null;
  const nodes = state.sheet.nodes.filter(node => selection.has(node.id));
  if (!nodes.length) return null;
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
  const sameModel = data.model === state.sheet.modelId;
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
    if (!sameModel) {
      const original = origin.concept ?? origin.id;
      if (!concepts.has(original)) concepts.set(original, node.id);
      node.concept = concepts.get(original);
      node.externalId = '';
    }
    node.x = Math.round(node.x + shift.x);
    node.y = Math.round(node.y + shift.y);
    state.sheet.nodes.push(node);
    selection.add(node.id);
  }
  for (const origin of data.links) {
    if (!origin || !ids.has(origin.source) || !ids.has(origin.target)) continue;
    const link = structuredClone(origin);
    Object.assign(link, { id: crypto.randomUUID(), source: ids.get(origin.source), target: ids.get(origin.target) });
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
  const mode = select([['classic', 'Карточка со значком'], ['symbol', 'Крупный символ']], appearance.mode, 'mode');
  const captions = input('captions', appearance.captions, 'checkbox');
  const grid = input('grid', appearance.grid, 'checkbox');
  const orthogonal = input('orthogonal', appearance.orthogonal, 'checkbox');
  const update = () => {
    if (!spacing.checkValidity()) return;
    Object.assign(appearance, { mode: mode.value, captions: captions.checked, grid: grid.checked,
      orthogonal: orthogonal.checked, spacing: Number(spacing.value) });
    changed();
    renderCanvas();
  };
  for (const control of [mode, captions, grid, orthogonal, spacing]) control.oninput = update;
  $('dialog-cancel').hidden = true;
  dialog.addEventListener('close', () => $('dialog-cancel').hidden = false, { once: true });
  showDialog('Настройки представления', [
    field('Вид элементов ArchiMate', mode),
    field('Названия внутри элементов', captions, 'check-field'),
    field('Сетка холста', grid, 'check-field'),
    field('Прямоугольные линии связей', orthogonal, 'check-field'),
    field('Интервал при раскладке, px', spacing)
  ], () => {}, 'Готово');
};

run(async () => {
  const [catalog] = await Promise.all([request('/api/archistudio/catalog'), refreshProjects()]);
  state.catalog = catalog;
  const preferred = state.projects.find(project => project.id === recall('project')) ?? state.projects[0];
  if (preferred) await openProject(preferred);
  else render();
})();
