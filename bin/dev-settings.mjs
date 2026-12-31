import { join } from 'node:path';
import { existsSync, readFileSync, writeFileSync, lstatSync } from 'node:fs';
import { home,root,privateDir,node,choose,invariant } from '../src/paths.mjs';

export function configureBrowser(){
  const cli=join(root,'node_modules/@playwright/mcp/cli.js');
  if(!existsSync(cli))return false;
  const file=join(privateDir(join(root,'.codex')),'config.toml');
  const settings={
    command:choose('/Applications/ChatGPT.app/Contents/Resources/node','/Applications/Codex.app/Contents/Resources/node',node),
    args:[cli,'--headless','--isolated','--browser','chrome','--block-service-workers','--allowed-origins',
      'http://127.0.0.1:49321;http://127.0.0.1:49323','--output-dir',privateDir(join(home,'playwright'))],
    cwd:root,
    enabled_tools:['browser_navigate','browser_snapshot','browser_take_screenshot','browser_click','browser_resize','browser_fill_form',
      'browser_press_key','browser_select_option','browser_console_messages','browser_wait_for','browser_close']
  };
  const source=['[mcp_servers.office_playwright]',...Object.entries(settings).map(([k,v])=>k+' = '+JSON.stringify(v)),''].join('\n');
  if(existsSync(file))return lstatSync(file).isFile()&&readFileSync(file,'utf8').trim()===source.trim();
  writeFileSync(file,source,{flag:'wx',mode:0o600});
  return true;
}
if(import.meta.main)invariant(configureBrowser(),'Install project dependencies and check your existing .codex/config.toml. It has been left unchanged.');
