import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import test from 'node:test';
import {displayLabel,setLanguage,t} from '../resources/static/archistudio/i18n.js';
const base=new URL('../resources/static/archistudio/',import.meta.url);
const read=name=>readFile(new URL(name,base),'utf8');
test('bundled languages have identical keys and formatting arguments',async()=>{
  const en=JSON.parse(await read('locales/en.json')),ru=JSON.parse(await read('locales/ru.json'));
  assert.deepEqual(Object.keys(en).sort(),Object.keys(ru).sort());
  const argumentsOf=text=>[...text.matchAll(/\{\d+\}/g)].map(m=>m[0]).sort();
  for(const [key,english] of Object.entries(en)){
    assert(ru[key].trim(),key);
    assert.deepEqual(argumentsOf(english),argumentsOf(ru[key]),key);
  }
  for(const file of (await readdir(base)).filter(x=>x.endsWith('.js'))){
    for(const [,key] of (await read(file)).matchAll(/\bt\('([^']+)'(?=[,)])/g))assert(Object.hasOwn(en,key),file+' '+key);
  }
  for(const [,key] of (await read('workbench.html')).matchAll(/data-i18n(?:-[\w-]+)?="([^"]+)"/g))assert(Object.hasOwn(en,key),key);
  for(const entries of Object.values(JSON.parse(await read('menus.json'))))for(const [key] of entries)if(key)assert(Object.hasOwn(en,key),key);
  setLanguage('ru');assert.equal(t('settings'),'Настройки');assert.equal(displayLabel('Projects'),'Проекты');
  assert.equal(t('kind.EndEvent'),'Конечное событие');
  assert.equal(t('expand.or.collapse.arg0','$& {0}'),'Развернуть или свернуть «$& {0}»');
  setLanguage('unknown');assert.equal(t('settings'),'Settings');
});
