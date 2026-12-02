import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm, mkdir, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';

if (process.platform !== 'win32') throw new Error('Desktop integration checks require Windows.');
const root = fileURLToPath(new URL('../',import.meta.url));
const metadata = JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
const home = await mkdtemp(path.join(tmpdir(),'formula-clip-desktop-'));
const output = path.join(root,'output');
await mkdir(output,{recursive:true});
const fixture = path.join(home,'mock-api.mjs');
await writeFile(fixture, `import {readFile,writeFile} from 'node:fs/promises';import path from 'node:path';const home=process.env.FORMULA_CLIP_DATA_DIR;const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{if(url!=='https://api.deepseek.com/chat/completions')return original(url,options);const p=path.join(home,'requests.txt');let n=0;try{n=Number(await readFile(p,'utf8'));}catch{}await writeFile(p,String(n+1));await new Promise(r=>setTimeout(r,450));let mode='';try{mode=await readFile(path.join(home,'mock-mode.txt'),'utf8');}catch{}if(mode==='fail')return new Response('{}',{status:402});return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'x^2'}}]}));};`);
const env={...process.env,FORMULA_CLIP_HOME:home,FORMULA_CLIP_DATA_DIR:home,FORMULA_CLIP_PORT:'0',DEEPSEEK_API_KEY:'test-only-placeholder',NODE_OPTIONS:`--import="${pathToFileURL(fixture).href}"`};
let resident;
let server;
async function until(get, timeout=25000) { const start=Date.now();while(Date.now()-start<timeout){try{const value=await get();if(value)return value;}catch{}await new Promise(r=>setTimeout(r,120));}throw new Error('Desktop check timed out'); }
try {
  const exe=path.join(home,'FormulaClip.exe');
  await cp(path.join(output,`FormulaClip-v${metadata.version}-windows.exe`),exe);
  resident=spawn(exe,['--background'],{env,cwd:home,windowsHide:true,stdio:'ignore'});
  const desktop=await until(async()=>JSON.parse((await readFile(path.join(home,'.runtime','desktop.json'),'utf8')).replace(/^\uFEFF/,'')));
  server=JSON.parse(await readFile(path.join(home,'.runtime','server.json'),'utf8'));
  if(!desktop.paste||!desktop.snip)throw new Error('EXE did not register both hotkeys');
  await until(async()=>{const data=await(await fetch(server.url+'/api/desktop-state',{headers:{'X-Formula-Clip':'1'}})).json();return data.running;});
  const exited=once(resident,'exit');resident.kill();await exited;resident=undefined;
  const compiler=path.join(process.env.WINDIR||process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  const testExe=path.join(home,'TraySmoke.exe');
  execFileSync(compiler,['/nologo','/target:exe','/codepage:65001','/debug-','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/reference:System.Web.Extensions.dll',`/out:${testExe}`,path.join(root,'tests/windows/TraySmoke.cs'),path.join(root,'windows/FormulaClipTray.cs')],{cwd:root,windowsHide:true,stdio:'inherit'});
  const reportPath=path.join(home,'result.json');
  const test=spawn(testExe,[home,server.url,reportPath,path.join(output,'notice-preview.png')],{env,cwd:home,windowsHide:true,stdio:['ignore','pipe','pipe']});
  const [code]=await once(test,'exit');
  const report=JSON.parse(await readFile(reportPath,'utf8'));
  if(code!==0||!report.ok)throw new Error(JSON.stringify(report));
  await writeFile(path.join(output,'desktop-smoke.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({residentExe:true,...report}));
}catch(error){
  const diagnostics={error:error.message};
  for(const filename of ['launcher-error.log','desktop.json','server.json']){try{diagnostics[filename]=await readFile(path.join(home,'.runtime',filename),'utf8');}catch{}}
  await writeFile(path.join(output,'desktop-failure.json'),JSON.stringify(diagnostics,null,2));
  throw error;
}finally{
  if(resident)resident.kill();
  if(server?.pid)try{process.kill(server.pid);}catch{}
  await rm(home,{recursive:true,force:true,maxRetries:10,retryDelay:200});
}
