import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { Script } from 'node:vm';
const path = file => new URL(file, import.meta.url);
const read = file => readFileSync(path(file),'utf8').replace(/\r\n?/g,'\n');

// Only the named local imports used by this dependency-free package are supported.
// A new module or unsupported syntax must fail the build instead of going missing.
const known = new Set();
function bundle(name, source) {
  const names = [];
  const code = source
    .replace(/^import \{([^}]+)\} from "(?:\.\/|\.\.\/src\/)([a-z]+)\.ts";/gm, (_,list,dep) => {
      if (!known.has(dep)) throw Error('Unknown dependency '+dep);
      return 'const {'+list+'} = modules.'+dep+';';
    })
    .replace(/^export (function|const|class) (\w+)/gm, (_,kind,fn) => {
      names.push(fn);
      return kind+' '+fn;
    })
    .split('\n').map(line => line.trimEnd()).join('\n');
  known.add(name);
  return 'modules.'+name+' = (()=>{\n'+code+'\nreturn {'+names.join(', ')+'};\n})();\n';
}
const source = ['models','privacy','dates','transcript','extract','ledger','summary']
  .map(name => bundle(name,stripTypeScriptTypes(read('../src/'+name+'.ts')))).join('');
const samples = JSON.stringify([
  read('review.txt'), read('../examples/ambiguous-owners.txt'), read('../examples/release-wrap.txt')
]).replaceAll('<','\\u003c');
const script = "(()=>{ 'use strict';\nconst modules = Object.create(null);\n"+source+
  bundle('review',read('review.mjs'))+'const samples = '+samples+';\n'+read('ui.js')+'\n})();';
new Script(script);
if (/<\/script/i.test(script)) throw Error('Unexpected script boundary');
const html = read('page.html').replace('/* STYLE */',()=>read('style.css')).replace('/* APP */',()=>script);
if (process.argv.includes('--check')) {
  if (html !== read('../docs/index.html')) throw Error('Rebuild with node desk/build.mjs');
} else {
  mkdirSync(path('../docs/'),{recursive:true});
  writeFileSync(path('../docs/index.html'),html);
}
