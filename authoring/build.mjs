import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

await build({
  entryPoints:['editor.js','markdown.js','project-zip.js'],
  bundle:true,target:['safari17','chrome119','firefox120'],format:'esm',
  outdir:'../resources/static/archistudio/vendor',minify:true,legalComments:'linked',
  loader:{'.png':'dataurl'},
  plugins:[{
    name:'toast-toolbar-lifecycle',
    setup(build){
      build.onLoad({filter:/[\\/]@toast-ui[\\/]editor[\\/]dist[\\/]esm[\\/]index\.js$/},async({path})=>{
        const source=await readFile(path,'utf8');
        // Toast UI 3.2.2 disconnects its observer but may have a throttled resize
        // pending. The pending callback must not update the destroyed toolbar.
        const callback='this.handleResize = throttle_1(function () {';
        if(!source.includes(callback))throw new Error('Review toolbar cleanup for the installed Toast UI version.');
        return {contents:source.replace(callback,callback+'\n            if (!_this.refs.el || !_this.refs.el.isConnected) return;')};
      });
    }
  }]
});
