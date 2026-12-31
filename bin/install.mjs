import { join, dirname } from 'node:path';
import { originalOffice } from './edition.mjs';
import { readdirSync, readFileSync, existsSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { home, root, privateDir, invariant } from '../src/paths.mjs';
import { digest } from '../src/ledger.mjs';
import { configureBrowser } from './dev-settings.mjs';
import { activate,launcher,register } from './activate.mjs';
process.umask(0o077);
const files=originalOffice();
for(const folder of ['src','bin','harness','web']){
  for(const f of readdirSync(join(root,folder)).sort()){
    if(!/^[a-zA-Z0-9_-]+\.(mjs|check\.mjs|js|html|css|woff2|png|svg|schema\.json)$/.test(f))continue;
    if(['activate.mjs','dev-settings.mjs','edition.mjs','workspace.mjs','windows.mjs','record-pilot.mjs','bundle.mjs','pair.mjs','host.mjs','install.mjs'].includes(f))continue;
    const path=join(folder,f);
    invariant(lstatSync(join(root,path)).isFile(),'Release source must be regular files.');
    files[path]=readFileSync(join(root,path));
  }
}
const hashes=Object.fromEntries(Object.entries(files).map(([k,v])=>[k,digest(v)]));
const version=digest(JSON.stringify(hashes)).slice(0,12);
const folder=privateDir(join(home,'builds',version));
for(const [name,buf] of Object.entries(files)){
  mkdirSync(join(folder,dirname(name)),{recursive:true,mode:0o700});
  const path=join(folder,name);
  if(!existsSync(path))writeFileSync(path,buf,{flag:'wx',mode:0o600});
  invariant(lstatSync(path).isFile()&&digest(readFileSync(path))===hashes[name],'Unrecognized local release file.');
}
activate(folder);
console.log('Local release',version,'·',Object.keys(files).length,'files');
console.log(configureBrowser()?'Project Playwright connection ready.':'Existing project settings left untouched.');
console.log(launcher()?'Applications shortcut ready.':'Use the original project shortcut.');
console.log(await register()?'ChatGPT connector registered.':'Check the ChatGPT connector.');
