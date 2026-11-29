// Generate the offline SVG lookup used by both the canvas and PNG renderer.
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const dir=new URL('../resources/static/archistudio/vendor/',import.meta.url);
const icons={materialdesignicons:{},names:{}};
for(const item of require('@mdi/svg/meta.json')){
  const xml=fs.readFileSync(require.resolve('@mdi/svg/svg/'+item.name+'.svg'),'utf8');
  const path=xml.match(/<path[^>]*\bd="([^"]+)"/)?.[1];
  if(path){
    icons.materialdesignicons[item.codepoint.toLowerCase()]=[24,24,path];
    // SequenceDiagram.org historically also accepts four-hex-digit MDI codes.
    icons.names[item.name]=item.codepoint.toLowerCase();
  }
}
for(const [key,pkg] of Object.entries({fontawesome6solid:'solid',fontawesome6regular:'regular',fontawesome6brands:'brands'})){
  icons[key]={};
  for(const icon of Object.values(require('@fortawesome/free-'+pkg+'-svg-icons'))){
    if(!Array.isArray(icon?.icon))continue;
    const [w,h,,code,path]=icon.icon;icons[key][code]=[w,h,path];
  }
}
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(new URL('sequence-icons.json',dir),JSON.stringify(icons));
fs.copyFileSync(require.resolve('@mdi/svg/LICENSE'),new URL('mdi-LICENSE.txt',dir));
fs.copyFileSync(require.resolve('@fortawesome/free-solid-svg-icons/package.json').replace('package.json','LICENSE.txt'),new URL('fontawesome-LICENSE.txt',dir));
