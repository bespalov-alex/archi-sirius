// Shared by the web workbench and the native menu. Load the bundled catalogs
// before constructing controls, including when the desktop server is offline.
async function catalog(language) {
  const url = new URL('./locales/' + language + '.json', import.meta.url);
  if (url.protocol === 'file:') {
    const {readFile} = await import('node:fs/promises');
    return JSON.parse(await readFile(url, 'utf8'));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(response.statusText);
  return response.json();
}
const [en, ru] = await Promise.all([catalog('en'), catalog('ru')]);
const keys = new Map(Object.entries(en).filter(([key])=>!key.startsWith('kind.')).map(([key, value]) => [value, key]));
let messages = en;

export function setLanguage(code) {
  messages = code === 'ru' ? ru : en;
  if (typeof document !== 'undefined') document.documentElement.lang = messages === ru ? 'ru' : 'en';
}
try { setLanguage(JSON.parse(localStorage.getItem('archi-sirius.interface'))?.language); } catch { setLanguage('en'); }

export const english = key => en[key] ?? key;

export function t(key, ...values) {
  const pattern = messages[key] ?? en[key] ?? key;
  return values.length ? pattern.replace(/\{(\d+)\}/g, (_, i) => String(values[i])) : pattern;
}

// For controlled vocabularies and diagnostics returned by an English server.
// Call this only for application-owned labels, never for authored model data.
export function displayLabel(value) {
  return keys.has(value) ? t(keys.get(value)) : value;
}

export function localizeMarkup(root = document) {
  for (const node of root.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  for (const attr of ['title','aria-label','placeholder']) {
    const ref = 'data-i18n-' + attr;
    for (const node of root.querySelectorAll('[' + ref + ']')) node.setAttribute(attr, t(node.getAttribute(ref)));
  }
}
