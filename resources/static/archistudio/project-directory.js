import {readEntry,decodeBytes} from './file-bytes.js';
import {notation} from './notation.js';
import {t} from './i18n.js';
// Paths in the manifest are portable between APFS, NTFS and case-sensitive filesystems.
const fold=s=>s.normalize('NFC').toLowerCase();

function segment(value,fallback) {
  let name=String(value||fallback).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim().replace(/^\.+|[. ]+$/g,'').slice(0,90)||fallback;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) name='_'+name;
  return name;
}
const format='archi-sirius-space';
const roles=new Set(['space','element','relationship','canvas','inventory','markdown','asset','file']);
const identity=ref=>JSON.stringify([ref.space??'',ref.role,ref.id]);

export function validateManifest(m){
  if(m?.format!==format || m.version!==1 || !m.project || !Array.isArray(m.files))throw new Error(t('invalid.project.manifest'));
  const ids=new Set(),paths=new Set();
  for(const ref of m.files){
    const path=ref?.path;
    if(!roles.has(ref?.role)||typeof ref.id!=='string'||!ref.id||typeof path!=='string'||fold(path)==='space.json'||
      path.split('/').some(s=>!s||s==='.'||s==='..'||segment(s,'file')!==s)||
      ids.has(identity(ref))||paths.has(fold(path)))throw new Error(t('invalid.or.duplicate.project.entry.arg0',path));
    ids.add(identity(ref));paths.add(fold(path));
  }
}

export function projectDirectory({project,name,description='',modified,models,documents,source,base},missing=[]){
  const {documents:docs=[],attachments=[],assets={},...library}=documents.data;
  const manifest={format,version:1,project,name,description,modified,source,base,revision:documents.revision,
    library,libraryKeys:Object.keys(documents.data),files:[]};
  const files=new Map(),paths=new Set(missing.map(ref=>fold(ref.path))),dirs=new Map();
  function add(role,id,name,space,dir,stem,suffix,body,meta={}){
    let n=1,path;
    do {path=dir+segment(stem,'Item').slice(0,64)+(n===1?'':' ('+n+')')+suffix;n++}while(paths.has(fold(path)));
    paths.add(fold(path));
    manifest.files.push({role,id,name,space,path,...meta});
    files.set(path,role==='markdown'||role==='file'?body:JSON.stringify(body,null,2));
  }
  const byId=new Map(models.map(m=>[m.id,m])),used=new Set(['elements','assets']),visiting=new Set();
  function directory(model){
    if(model.id===library.rootModel){dirs.set(model.id,'');return ''}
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
  const declared=new Set();
  for(const model of models){
    const dir=directory(model);
    const {objects,views,inventories,...space}=model;
    const descriptor={...space,objectRefs:Object.keys(objects??{})};
    if(model.id===library.rootModel)manifest.rootSpace=descriptor;
    else add('space',model.id,model.name,null,dir,'space','.json',descriptor);
    for(const [key,node] of Object.entries(objects??{})){
      if(declared.has(key))continue;declared.add(key);
      const role=key.startsWith('relationship/')?'relationship':'element';
      const id=key.slice(key.indexOf('/')+1),owner=byId.get(library.owners?.[id])??model;
      const family=segment(node.family,'other'),group=notation(family);
      const folder=role==='relationship'?'relationships':group==='archimate'?'archimate/'+family:segment(group,'other');
      const record={id:key,...node};
      if(library.assessments?.[id])record.assessment=library.assessments[id];
      add(role,key,node.name,owner.id,directory(owner)+'elements/'+folder+'/',id,'.json',record);
    }
    for(const [role,items] of [['canvas',views],['inventory',inventories]])
      for(const item of items??[])add(role,item.id,item.name,model.id,dir,role==='canvas'?item.name:'inventory',role==='canvas'?'.canvas.json':'.json',item);
  }
  for(const {body='',...metadata} of docs)add('markdown',metadata.id,metadata.title,metadata.spaceId??null,dirs.get(metadata.spaceId)??'',metadata.title,'.md',body,{metadata});
  for(const [id,asset] of Object.entries(assets))add('asset',id,id,null,'assets/',id,'.json',{id,asset});
  for(const {content,...meta} of attachments){
    const suffix=meta.filename.includes('.')?'.'+segment(meta.filename.split('.').at(-1),'bin').slice(0,12):'';
    const dir=(dirs.get(meta.spaceId)??'')+'attachments/';
    add('file',meta.id,meta.title,meta.spaceId??null,dir,meta.id,suffix,content,{metadata:meta});
  }
  for(const entry of manifest.files.filter(f=>f.role==='space')){
    const space=JSON.parse(files.get(entry.path));
    space.children=manifest.files.filter(f=>f.space===entry.id||f.role==='space'&&library.parents?.[f.id]===entry.id).map(f=>({id:f.id,role:f.role,name:f.name,path:f.path.slice(entry.path.lastIndexOf('/')+1)}));
    files.set(entry.path,JSON.stringify(space,null,2));
  }
  const present=new Set(manifest.files.map(identity));
  manifest.files.push(...missing.filter(ref=>!present.has(identity(ref))));
  validateManifest(manifest);
  return {manifest,files};
}
export async function readDirectory(m,read){
  validateManifest(m);
  const models=new Map(),missing=[],data={...m.library},docs=[],assets=Object.create(null);
  if(m.rootSpace){
    if(!m.rootSpace.id||m.rootSpace.id!==m.library?.rootModel)throw new Error(t('invalid.project.manifest'));
    models.set(m.rootSpace.id,{...m.rootSpace,objects:Object.create(null),views:[],inventories:[]});
  }
  const records=[];
  for(const ref of m.files){
    const raw=await read(ref.path,ref);
    if(raw==null){missing.push(ref);continue}
    if(ref.role==='file'){(data.attachments??=[]).push({...ref.metadata,content:raw});continue}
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
    else {
      const {id,assessment,...object}=value;owner.objects[id]=object;
      if(assessment)(data.assessments??={})[id.slice(id.indexOf('/')+1)]=assessment;
    }
  }
  const definitions=new Map();
  for(const model of models.values())for(const [key,node] of Object.entries(model.objects))definitions.set(key,node);
  for(const model of models.values()){
    for(const key of model.objectRefs??[])if(definitions.has(key))model.objects[key]=structuredClone(definitions.get(key));
    delete model.objectRefs;delete model.children;
  }
  // Leave the whole affected canvas recoverable until its definition file returns.
  for(const model of models.values())for(const section of ['views','inventories']){
    model[section]=model[section].filter(view=>{
      if(![...(view.nodes??[]),...(view.links??[])].some(i=>i.object&&!Object.hasOwn(model.objects,i.object)))return true;
      missing.push(m.files.find(r=>r.space===model.id&&r.id===view.id));return false;
    });
  }
  if(m.libraryKeys?.includes('attachments'))data.attachments??=[];
  if(docs.length||m.libraryKeys?.includes('documents'))data.documents=docs;
  if(Object.keys(assets).length||m.libraryKeys?.includes('assets'))data.assets=assets;
  return {...m,models:[...models.values()],documents:{revision:m.revision,data},missing};
}
export async function directoryFile(directory,path,create=false){
  const parts=path.split('/');
  for(const part of parts.slice(0,-1))directory=await directory.getDirectoryHandle(part,{create});
  return directory.getFileHandle(parts.at(-1),{create});
}
export async function readDirectoryFile(dir,path,ref){
  try {return await readEntry(await (await directoryFile(dir,path)).getFile(),ref)}
  catch(error){if(error.name==='NotFoundError')return null;throw error}
}

async function parentDirectory(root,path) {
  const parts=path.split('/');
  const name=parts.pop();
  for(const part of parts)root=await root.getDirectoryHandle(part);
  return {root,name};
}

async function removeFile(root,path) {
  const parent=await parentDirectory(root,path);
  await parent.root.removeEntry(parent.name);
}

async function pruneEmptyParents(root,paths) {
  const parents=new Set();
  for(const path of paths){
    const parts=path.split('/');
    while(parts.length>1){parts.pop();parents.add(parts.join('/'))}
  }
  for(const path of [...parents].sort((a,b)=>b.length-a.length)){
    try{
      const parent=await parentDirectory(root,path);
      await parent.root.getDirectoryHandle(parent.name);
      await parent.root.removeEntry(parent.name);
    }
    catch(error){if(!['NotFoundError','InvalidModificationError'].includes(error.name))throw error}
  }
}

// Move only files identified in both manifests. Unlisted siblings belong to the user.
export async function writeDirectory(dir,name,manifest,files){
  validateManifest(manifest);
  const existing=await readDirectoryFile(dir,name);
  let previous=[];
  if(existing!==null){
    const stored=JSON.parse(existing);
    validateManifest(stored);
    if(stored.project!==manifest.project)throw new Error(t('choose.a.separate.folder.for.this.project'));
    previous=stored.files;
  }
  const owned=new Set(previous.map(f=>f.path));
  const next=new Map(manifest.files.map(f=>[identity(f),f]));
  const byPath=new Map(manifest.files.map(f=>[f.path,f]));
  const moved=previous.filter(f=>!byPath.has(f.path)&&files.has(next.get(identity(f))?.path));
  const removed=new Map(),replaced=new Map(),created=[];
  async function contents(path){
    try{return await (await (await directoryFile(dir,path)).getFile()).arrayBuffer()}
    catch(error){if(error.name==='NotFoundError')return null;throw error}
  }
  async function write(path,body){
    const handle=await directoryFile(dir,path,true),writer=await handle.createWritable();
    try{await writer.write(body);await writer.close()}catch(error){await writer.abort().catch(()=>{});throw error}
  }
  async function removeMoved(refs){
    for(const {path} of refs){
      const bytes=await contents(path);
      if(bytes===null)continue;
      await removeFile(dir,path);removed.set(path,bytes);
    }
    await pruneEmptyParents(dir,refs.map(ref=>ref.path));
  }
  const caseOnly=ref=>fold(ref.path)===fold(next.get(identity(ref)).path);
  try{
    await removeMoved(moved.filter(caseOnly));
    for(const [path,value] of files){
      if(!byPath.has(path))throw new Error(t('undeclared.project.file'));
      const bytes=await contents(path);
      if(bytes===null)created.push(path);
      else{
        if(!owned.has(path))throw new Error(t('a.file.outside.this.project.already.exists.at.arg0',path));
        replaced.set(path,bytes);
      }
      await write(path,byPath.get(path).role==='file'?decodeBytes(value):value);
    }
    await removeMoved(moved.filter(ref=>!caseOnly(ref)));
    await write(name,JSON.stringify(manifest,null,2));
  }catch(error){
    for(const path of created.reverse()){
      try{await removeFile(dir,path)}catch(e){if(e.name!=='NotFoundError')throw e}
    }
    await pruneEmptyParents(dir,created);
    for(const [path,bytes] of [...replaced,...removed])await write(path,bytes);
    throw error;
  }
}
