import {t} from './i18n.js';
// The portable v2 model format is also consumed by the Sirius HTTP interchange endpoints.
import {equal} from './project-sync.js';
const semantic=['kind','family','name','documentation','externalId'];
const details=['properties','folder','legacyKind'];
const objects=()=>Object.create(null);
function take(record,fields){
  const picked={};
  for(const field of fields)if(Object.hasOwn(record,field)){picked[field]=record[field];delete record[field]}
  return picked;
}
export function packModels(sheets){
  const models=new Map();
  for(const sheet of sheets){
    const {modelId,modelName,archimateVersion,...view}=structuredClone(sheet);
    if(!models.has(modelId))models.set(modelId,{id:modelId,name:modelName,notations:{archimate:archimateVersion},objects:objects(),views:[],inventories:[]});
    const model=models.get(modelId),refs=new Map();
    if(model.notations.archimate!==archimateVersion)throw new Error(t('inconsistent.model.version'));
    for(const n of view.nodes)if(!['Note','VisualGroup'].includes(n.kind))refs.set(n.id,'element/'+(n.concept||n.externalId||n.id));
    let count;
    do{
      count=refs.size;
      for(const l of view.links)if(!l.details?.exchange?.graphicalLine&&refs.has(l.source)&&refs.has(l.target))refs.set(l.id,'relationship/'+(l.externalId||l.id));
    }while(count!==refs.size);
    for(const item of [...view.nodes,...view.links]){
      const key=refs.get(item.id);
      if(!key)continue;
      const values=take(item,semantic);
      if(item.details)values.details=take(item.details,details);
      if(key.startsWith('relationship/'))Object.assign(values,{sourceObject:refs.get(item.source),targetObject:refs.get(item.target)});
      item.object=key;
      if(!model.objects[key])model.objects[key]=values;
      else{
        const overrides=Object.fromEntries(Object.entries(values).filter(([k,v])=>!equal(v,model.objects[key][k])));
        if(Object.keys(overrides).length)item.overrides=overrides;
      }
    }
    (view.externalId==='archi-sirius:inventory'?model.inventories:model.views).push(view);
  }
  return [...models.values()];
}
export function unpackModels(models,profiles){
  const ids=new Set(),views=new Set(),sheets=[];
  for(const model of models){
    if(!model.id||ids.has(model.id)||!model.objects||!Array.isArray(model.views)||!Object.hasOwn(profiles,model.notations?.archimate))throw new Error(t('invalid.model.identity.or.notation.version'));
    ids.add(model.id);
    for(const raw of [...model.views,...(model.inventories??[])]){
      if(!raw.id||views.has(raw.id))throw new Error(t('duplicate.or.missing.view.identity'));
      views.add(raw.id);
      const view=structuredClone(raw),items=[...view.nodes,...view.links],refs=new Map(items.map(i=>[i.id,i.object]));
      for(const item of items){
        if(!Object.hasOwn(item,'object'))continue;
        if(!Object.hasOwn(model.objects,item.object))throw new Error(t('unknown.model.object.arg0', item.object));
        const values={...model.objects[item.object],...item.overrides};
        if(Object.hasOwn(item,'source')&&(refs.get(item.source)!==values.sourceObject||refs.get(item.target)!==values.targetObject))throw new Error(t('invalid.connector.endpoint'));
        delete item.object;delete item.overrides;
        for(const field of semantic)if(Object.hasOwn(values,field))item[field]=structuredClone(values[field]);
        if(values.details)item.details={...item.details,...structuredClone(values.details)};
      }
      sheets.push({...view,modelId:model.id,modelName:model.name,archimateVersion:model.notations.archimate});
    }
  }
  return sheets;
}
