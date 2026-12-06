import {encodeBytes,decodeBytes} from '../resources/static/archistudio/file-bytes.js';
/*!
MIT License

Copyright (c) 2026 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import en from '../resources/static/archistudio/locales/en.json' with {type:'json'};
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';

export function zipProject(name,manifest,files){
  const entries=Object.create(null);
  const binary=new Set(manifest.files.filter(f=>f.role==='file').map(f=>f.path));
  for(const [path,text] of [[name,JSON.stringify(manifest,null,2)],...files])entries[path]=binary.has(path)?decodeBytes(text):strToU8(text);
  return zipSync(entries,{level:3});
}
export function openProjectZip(bytes, translate=key=>en[key]){
  const maximum=128*1024*1024;
  const decode=(path,total)=>unzipSync(bytes,{filter(entry){
    if(!path(entry.name))return false;
    total.size+=entry.originalSize;
    if(total.size>maximum)throw new Error(translate('project.folder.exceeds.128.mb'));
    return true;
  }});
  const root=decode(name=>name==='space.json',{size:0});
  const names=Object.keys(root);
  if(names.length!==1)throw new Error(translate('the.zip.must.contain.one.project.manifest.either.at.the'));
  const manifest=JSON.parse(strFromU8(root[names[0]]));
  const prefix=names[0].slice(0,names[0].lastIndexOf('/')+1);
  return {name:names[0].slice(prefix.length),manifest,readFiles(refs){
    const selected=new Set(refs.map(f=>prefix+f.path)),data=decode(path=>selected.has(path),{size:0});
    const binary=new Set(refs.filter(f=>f.role==='file').map(f=>f.path));
    return path=>data[prefix+path]?(binary.has(path)?encodeBytes(data[prefix+path]):strFromU8(data[prefix+path])):null;
  }};
}
