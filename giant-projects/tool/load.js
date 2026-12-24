// node helper: load a world's data, settled as worlds.js does
const fs=require('fs'),path=require('path'),vm=require('vm');
module.exports=function(name){const ctx={window:{},location:{search:''},URLSearchParams,console};ctx.globalThis=ctx;vm.createContext(ctx);
 const src=p=>fs.readFileSync(path.join(__dirname,'../proto/src',p),'utf8');
 vm.runInContext(src('worlds.js').replace(/^'use strict';/,'')+';this.WORLDS=WORLDS',ctx);vm.runInContext(src('world-'+name+'.js'),ctx);
 return ctx.WORLDS[name].data};
