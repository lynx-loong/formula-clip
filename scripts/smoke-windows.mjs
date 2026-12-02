import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, access, writeFile, cp } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') throw new Error('Windows EXE verification requires Windows.');
const root = fileURLToPath(new URL('../', import.meta.url));
const metadata = JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
const exe = path.join(root, 'output', `FormulaClip-v${metadata.version}-windows.exe`);
await access(exe);
const home = await mkdtemp(path.join(tmpdir(), 'formula-clip-exe-'));
const isolatedExe = path.join(home, 'FormulaClip.exe');
await cp(exe, isolatedExe);
const env = {...process.env,FORMULA_CLIP_HOME:home,FORMULA_CLIP_PORT:'0'};
delete env.DEEPSEEK_API_KEY;
delete env.FORMULA_CLIP_DATA_DIR;
let info;
async function launch() {
  const child = spawn(isolatedExe, ['--no-open',...(process.argv.includes('--managed-runtime') ? ['--managed-runtime'] : [])], {env,cwd:tmpdir(),windowsHide:true,stdio:'ignore'});
  const [code] = await once(child,'exit');
  if(code !== 0) {
    let error=''; try{error=await readFile(path.join(home,'.runtime','launcher-error.log'),'utf8');}catch{}
    throw new Error(`EXE failed (${code}): ${error}`);
  }
  info=JSON.parse(await readFile(path.join(home,'.runtime','server.json'),'utf8'));
  return info;
}
const headers={'X-Formula-Clip':'1','Content-Type':'application/json'};
try {
  await launch();
  const health=await (await fetch(`${info.url}/api/health`)).json();
  if(health.version !== metadata.version) throw new Error('Incorrect EXE version');
  const state=await (await fetch(`${info.url}/api/state`,{headers})).json();
  if(state.configured) throw new Error('The EXE unexpectedly contains a configured Key');
  if((await fetch(`${info.url}/`)).status !== 200) throw new Error('Bundled UI is unavailable');
  const placeholder='sk-'+'smoke'.repeat(7);
  const response=await fetch(`${info.url}/api/settings`,{method:'POST',headers,body:JSON.stringify({apiKey:placeholder})});
  if(!response.ok) throw new Error('Local credential saving failed');
  const ciphertext=await readFile(path.join(home,'.local','key.dpapi'),'utf8');
  if(ciphertext.includes(placeholder)) throw new Error('Credential was saved without encryption');
  const formatResponse=await fetch(`${info.url}/api/output-format`,{method:'POST',headers,body:JSON.stringify({format:'boxed'})});
  if(!formatResponse.ok) throw new Error('Output format could not be saved');
  const pid=info.pid;
  await launch();
  if(info.pid !== pid) throw new Error('Second launch started a duplicate server');
  process.kill(info.pid);
  info=undefined;
  await launch();
  const restarted=await (await fetch(`${info.url}/api/state`,{headers})).json();
  if(!restarted.configured) throw new Error('Saved credential was not loaded after restart');
  if(restarted.outputFormat!=='boxed') throw new Error('Boxed format was not preserved after restart');
  const report={version:metadata.version,emptyInitialKey:true,executableWorksOutsideProject:true,encryptedLocalKey:true,secondLaunchReusesServer:true,keySurvivesRestart:true,boxedFormatSurvivesRestart:true,managedRuntime:process.argv.includes('--managed-runtime')};
  await writeFile(path.join(root,'output','windows-smoke.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
} finally {
  if(info?.pid) {try{process.kill(info.pid);}catch{}}
  // Files here were created only by this smoke check under the returned temporary directory.
  await rm(home,{recursive:true,force:true,maxRetries:10,retryDelay:200});
}
