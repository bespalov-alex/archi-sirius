import {sectionType} from './document-sections.js';
import {t} from './i18n.js';
// Paths in the manifest are portable between APFS, NTFS and case-sensitive filesystems.
const roles={model:'models/',document:'documents/',asset:'documents/assets/'};
const fold=s=>s.normalize('NFC').toLowerCase();

function segment(value,fallback) {
  let name=String(value||fallback).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim().replace(/^\.+|[. ]+$/g,'').slice(0,90)||fallback;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) name='_'+name;
  return name;
}
function validPath(path,role) {
  return typeof path==='string' && path.startsWith(roles[role]) && path.split('/').length>=3 && path.split('/').every(s=>s && s!=='.' && s!=='..' && !/[\\:\u0000-\u001f]/.test(s)) &&
    (role==='model'?path.endsWith('.archisirius'):path.endsWith('.json'));
}
export function projectDirectory({project,name,description="",modified,models,documents,base,source},missing=[],modelFiles={}) {
  const manifest={format:'archi-sirius-project',version:3,project,name,description,modified,base,source,revision:documents.revision,files:[]};
  const {documents:docs=[],assets={},...metadata}=documents.data;
  manifest.library=metadata;
  manifest.libraryKeys=Object.keys(documents.data);
  manifest.hasAssets=Object.hasOwn(documents.data,'assets');
  const files=new Map(),used=new Set(missing.map(ref=>fold(ref.path)));
  function add(role,id,name,makePath,data){
    let path=makePath(''),n=2;
    while(used.has(fold(path))){path=makePath(' ('+n+')');n++}
    used.add(fold(path));manifest.files.push({role,id,name,path});files.set(path,JSON.stringify(data,null,2));
  }
  const modelDirs=new Set(missing.filter(f=>f.role==='model').map(f=>fold(f.path.split('/')[1])));
  for(const model of models){
    const baseName=segment(model.name,'Model');
    let dir=baseName,count=2;
    while(modelDirs.has(fold(dir))){dir=baseName+' ('+count+')';count++}
    modelDirs.add(fold(dir));
    const stem=segment(modelFiles[model.id]?.replace(/\.archisirius$/i,''),'Model');
    add('model',model.id,model.name,suffix=>'models/'+dir+'/'+stem+suffix+'.archisirius',
      {format:'archi-sirius',version:2,models:[model]});
  }
  for(const doc of docs)add('document',doc.id,doc.title,suffix=>'documents/'+segment(sectionType(doc.section),'Documents')+'/'+segment(doc.title,'Document')+suffix+'.json',{...doc,section:sectionType(doc.section)});
  for(const [id,asset] of Object.entries(assets))add('asset',id,id,suffix=>'documents/assets/'+segment(id,'Figure')+suffix+'.json',{id,asset});
  manifest.files.push(...missing.filter(ref=>!manifest.files.some(f=>f.role===ref.role&&f.id===ref.id)));
  validateManifest(manifest);
  return {manifest,files};
}
export function validateManifest(m){
  if (m?.format!=='archi-sirius-project'||m.version!==3||!m.project||!Array.isArray(m.files))throw new Error(t('invalid.project.manifest'));
  const ids=new Set(),paths=new Set();
  for(const f of m.files){
    if(!f||!Object.hasOwn(roles,f.role)||typeof f.id!=='string'||!f.id||!validPath(f.path,f.role)||ids.has(f.role+'/'+f.id)||paths.has(fold(f.path)))throw new Error(t('invalid.or.duplicate.project.entry.arg0', f?.path??'unknown'));
    ids.add(f.role+'/'+f.id);paths.add(fold(f.path));
  }
}
export async function readDirectory(m,read){
  validateManifest(m);
  const models=[],documents=[],assets=Object.create(null),missing=[];
  for(const ref of m.files){
    const text=await read(ref.path);
    if(text==null){missing.push(ref);continue}
    let item;
    try {item=JSON.parse(text)} catch {throw new Error(t('invalid.json.in.arg0', ref.path))}
    if(ref.role==='model'){
      if(item.format!=='archi-sirius'||item.version!==2||item.models?.length!==1||item.models[0].id!==ref.id)throw new Error(t('model.identity.mismatch.in.arg0', ref.path));
      models.push(item.models[0]);
    }else{
      if(item.id!==ref.id)throw new Error(t('identity.mismatch.in.arg0', ref.path));
      if(ref.role==='asset')assets[ref.id]=item.asset;else documents.push(item);
    }
  }
  const data={...m.library};
  delete data.transport;delete data.assets;delete data.documents;
  if(documents.length||!m.libraryKeys||m.libraryKeys.includes('documents'))data.documents=documents;
  if(Object.keys(assets).length||m.hasAssets)data.assets=assets;
  const order=new Set([...(m.libraryKeys??[]),...Object.keys(data)]);
  const ordered=Object.fromEntries([...order].filter(key=>Object.hasOwn(data,key)).map(key=>[key,data[key]]));
  return {format:m.format,version:2,name:m.name,description:m.description??"",modified:m.modified,project:m.project,models,base:m.base,source:m.source,missing,modelFiles:Object.fromEntries(m.files.filter(f=>f.role==='model').map(f=>[f.id,f.path.split('/').at(-1)])),documents:{revision:m.revision,data:ordered}};
}
export async function directoryFile(directory,path,create=false){
  const parts=path.split('/');
  for(const part of parts.slice(0,-1))directory=await directory.getDirectoryHandle(part,{create});
  return directory.getFileHandle(parts.at(-1),{create});
}
export async function readDirectoryFile(dir,path){
  try {return await (await (await directoryFile(dir,path)).getFile()).text()}
  catch(error){if(error.name==='NotFoundError')return null;throw error}
}

// Only files declared by the previous manifest may be replaced.
export async function writeDirectory(dir,name,manifest,files){
  const existing=await readDirectoryFile(dir,name);
  let owned=new Set();
  if(existing!==null){
    const previous=JSON.parse(existing);
    if(previous.format!=='archi-sirius-project'||previous.project!==manifest.project)throw new Error(t('choose.a.separate.folder.for.this.project'));
    owned=new Set(previous.files?.map(f=>f.path));
  }
  const before=new Map();
  for(const path of files.keys()){
    const text=await readDirectoryFile(dir,path);
    if(text!==null&&!owned.has(path))throw new Error(t('a.file.outside.this.project.already.exists.at.arg0', path));
    before.set(path,text);
  }
  const write=async(path,text)=>{
    const handle=await directoryFile(dir,path,true),writer=await handle.createWritable();
    try{await writer.write(text);await writer.close()}catch(error){await writer.abort().catch(()=>{});throw error}
  };
  const changed=[];
  try{
    for(const [path,text] of files){changed.push(path);await write(path,text)}
    await write(name,JSON.stringify(manifest,null,2));
  }catch(error){
    for(const path of changed.reverse()){
      const text=before.get(path);
      if(text!==null){await write(path,text);continue}
      const parts=path.split('/');let parent=dir;
      for(const part of parts.slice(0,-1))parent=await parent.getDirectoryHandle(part,{create:true});
      await parent.removeEntry(parts.at(-1)).catch(()=>{});
    }
    throw error;
  }
}
