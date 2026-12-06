import {sectionType} from './document-sections.js';
import {t} from './i18n.js';
// Paths in the manifest are portable between APFS, NTFS and case-sensitive filesystems.
const fold=s=>s.normalize('NFC').toLowerCase();

function segment(value,fallback) {
  let name=String(value||fallback).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim().replace(/^\.+|[. ]+$/g,'').slice(0,90)||fallback;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) name='_'+name;
  return name;
}
const format='archi-sirius-space';
const roles=new Set(['space','element','relationship','canvas','inventory','markdown','asset']);
const identity=ref=>JSON.stringify([ref.space??'',ref.role,ref.id]);

export function validateManifest(m){
  if(m?.format!==format || m.version!==1 || !m.project || !Array.isArray(m.files))throw new Error(t('invalid.project.manifest'));
  const ids=new Set(),paths=new Set();
  for(const ref of m.files){
    const path=ref?.path;
    if(!roles.has(ref?.role)||typeof ref.id!=='string'||!ref.id||typeof path!=='string'||path==='space.json'||
      path.split('/').some(s=>!s||s==='.'||s==='..'||segment(s,'file')!==s)||
      ids.has(identity(ref))||paths.has(fold(path)))throw new Error(t('invalid.or.duplicate.project.entry.arg0',path));
    ids.add(identity(ref));paths.add(fold(path));
  }
}

export function projectDirectory({project,name,description='',modified,models,documents,source,base},missing=[]){
  const {documents:docs=[],assets={},...library}=documents.data;
  const manifest={format,version:1,project,name,description,modified,source,base,revision:documents.revision,
    library,libraryKeys:Object.keys(documents.data),files:[]};
  const files=new Map(),paths=new Set(missing.map(ref=>fold(ref.path))),dirs=new Map();
  function add(role,id,name,space,dir,stem,suffix,body,meta={}){
    let n=1,path;
    do {path=dir+segment(stem,'Item').slice(0,64)+(n===1?'':' ('+n+')')+suffix;n++}while(paths.has(fold(path)));
    paths.add(fold(path));
    manifest.files.push({role,id,name,space,path,...meta});
    files.set(path,role==='markdown'?body:JSON.stringify(body,null,2));
  }
  const byId=new Map(models.map(m=>[m.id,m])),used=new Set(['elements','assets']),visiting=new Set();
  function directory(model){
    if(dirs.has(model.id))return dirs.get(model.id);
    if(visiting.has(model.id))throw new Error(t('invalid.project.manifest'));
    visiting.add(model.id);
    const parent=byId.get(library.parents?.[model.id]);
    const prefix=parent?directory(parent):'';
    const stem=segment(model.name,'Space').slice(0,64);
    let dir=prefix+stem,n=2;
    while(used.has(fold(dir)))dir=prefix+stem+' ('+(n++)+')';
    used.add(fold(dir));dirs.set(model.id,dir+'/');visiting.delete(model.id);
    return dir+'/';
  }
  for(const model of models){
    const dir=directory(model);
    const {objects,views,inventories,...space}=model;
    add('space',model.id,model.name,null,dir,'space','.json',space);
    for(const [key,node] of Object.entries(objects??{})){
      const role=key.startsWith('relationship/')?'relationship':'element';
      const folder=role==='relationship'?'relationships':segment(node.family,'other');
      add(role,key,node.name,model.id,dir+'elements/'+folder+'/',key.slice(key.indexOf('/')+1),'.json',{id:key,...node});
    }
    for(const [role,items] of [['canvas',views],['inventory',inventories]])
      for(const item of items??[])add(role,item.id,item.name,model.id,dir,role==='canvas'?item.name:'inventory',role==='canvas'?'.canvas.json':'.json',item);
  }
  for(const {body='',...metadata} of docs)add('markdown',metadata.id,metadata.title,metadata.spaceId??null,dirs.get(metadata.spaceId)??'',metadata.title,'.md',body,{metadata});
  for(const [id,asset] of Object.entries(assets))add('asset',id,id,null,'assets/',id,'.json',{id,asset});
  const present=new Set(manifest.files.map(identity));
  manifest.files.push(...missing.filter(ref=>!present.has(identity(ref))));
  validateManifest(manifest);
  return {manifest,files};
}
export async function readDirectory(m,read){
  validateManifest(m);
  const models=new Map(),missing=[],data={...m.library},docs=[],assets=Object.create(null);
  const records=[];
  for(const ref of m.files){
    const raw=await read(ref.path);
    if(raw==null){missing.push(ref);continue}
    if(ref.role==='markdown'){docs.push({...ref.metadata,id:ref.id,body:raw});continue}
    const value=JSON.parse(raw);
    if(value.id!==ref.id)throw new Error(t('identity.mismatch.in.arg0',ref.path));
    if(ref.role==='space')models.set(ref.id,{...value,objects:Object.create(null),views:[],inventories:[]});
    else if(ref.role==='asset')assets[ref.id]=value.asset;
    else records.push([ref,value]);
  }
  for(const [ref,value] of records){
    const owner=models.get(ref.space);
    if(!owner){missing.push(ref);continue}
    if(ref.role==='canvas')owner.views.push(value);
    else if(ref.role==='inventory')owner.inventories.push(value);
    else {const {id,...object}=value;owner.objects[id]=object}
  }
  // Leave the whole affected canvas recoverable until its definition file returns.
  for(const model of models.values())for(const section of ['views','inventories']){
    model[section]=model[section].filter(view=>{
      if(![...(view.nodes??[]),...(view.links??[])].some(i=>i.object&&!Object.hasOwn(model.objects,i.object)))return true;
      missing.push(m.files.find(r=>r.space===model.id&&r.id===view.id));return false;
    });
  }
  if(docs.length||m.libraryKeys?.includes('documents'))data.documents=docs;
  if(Object.keys(assets).length||m.libraryKeys?.includes('assets'))data.assets=assets;
  return {...m,models:[...models.values()],documents:{revision:m.revision,data},missing};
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
    if(previous.format!==format||previous.project!==manifest.project)throw new Error(t('choose.a.separate.folder.for.this.project'));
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
