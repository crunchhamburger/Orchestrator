import { atlasFiles } from '../src/atlas.mjs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, lstatSync, existsSync } from 'node:fs';
import { circuitFiles } from '../src/circuit.mjs';
import { invariant } from '../src/paths.mjs';

// The owner's original Office is the source, including its reader, camera and controls.
// Both installers package the same files. Logs, user settings and workspaces stay on their Mac.
export const officeSource=process.env.OFFICE_SOURCE||fileURLToPath(new URL('../agent-office/',import.meta.url));
export const spaceFiles=[
  'server.mjs',
  ...['daily','judge','next','readers','rules','scan','shared'].map(n=>'lib/'+n+'.mjs'),
  ...['index.html','model.js','sample.js','layout.js','draw.js','space.js','overlay.js','records.js','list.js','panel.js','live.js'].map(n=>'public/'+n),
  ...['desk.css','desk.js','assignments.js',...circuitFiles,...atlasFiles].map(n=>'connected/'+n)
];
export function originalOffice(folder=officeSource) {
  invariant(existsSync(join(folder,'connected/desk.js')),'The connected edition of the original Office source is missing.');
  const items={};
  for(const name of spaceFiles){
    const file=join(folder,name);
    invariant(lstatSync(file).isFile(),'Only source files can be packaged.');
    items['space/'+name]=readFileSync(file);
  }
  return items;
}
