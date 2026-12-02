import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesktopWorkflow } from '../lib/desktop-workflow.mjs';
import { AppError } from '../lib/formula.mjs';

test('desktop recognition preserves the image for preview and copies a single inline formula', async () => {
  let copied;
  const workflow = createDesktopWorkflow({ recognize: async image => { assert.equal(image,'image-data'); return {latex:'x^2'}; }, copy: async (text,sequence,image) => { copied={text,sequence,image}; return true; } });
  assert.deepEqual(workflow.snapshot(),{revision:0,update:null});
  const result = await workflow.run('image-data', 123);
  assert.deepEqual(copied,{text:'$x^2$',sequence:123,image:'image-data'});
  assert.equal(result.copied,true);
  assert.equal(result.image,'image-data');
  assert.equal(workflow.snapshot().revision,2);
  assert.equal(workflow.snapshot(2).update,null);
});

test('clipboard changes and clipboard failures keep the recognized result available for manual copy', async () => {
  for (const behavior of ['changed','failed']) {
    const workflow = createDesktopWorkflow({ recognize: async () => ({latex:'a+b'}), copy: async () => { if(behavior==='failed')throw new Error('locked');return false; } });
    const result = await workflow.run('image',42);
    assert.equal(result.status,'done');
    assert.equal(result.latex,'a+b');
    assert.equal(result.copied,false);
    assert.equal(result.copyFailed,behavior==='failed');
  }
});

test('a second desktop request cannot create duplicate API calls or copy an incomplete result', async () => {
  let finish;
  let copies=0;
  const workflow = createDesktopWorkflow({recognize:()=>new Promise(resolve=>{finish=resolve;}),copy:async()=>{copies++;return true;}});
  const first=workflow.run('image',1);
  assert.equal(workflow.snapshot().update.status,'working');
  await assert.rejects(workflow.run('other',2),error=>error.status===429);
  assert.equal(copies,0);
  finish({latex:'x'});
  await first;
  assert.equal(copies,1);
});

test('failed recognition publishes a useful error and allows the next request', async () => {
  let fail=true;
  const workflow=createDesktopWorkflow({recognize:async()=>{if(fail)throw new AppError('请设置 API Key。',401);return {latex:'y'};},copy:async()=>true});
  await assert.rejects(workflow.run('image',1),/API Key/);
  assert.equal(workflow.snapshot().update.status,'error');
  assert.match(workflow.snapshot().update.error,/API Key/);
  fail=false;
  assert.equal((await workflow.run('new-image',2)).copied,true);
});

test('a desktop job uses the selected output format and retains raw editable LaTeX', async () => {
  const copied = [];
  const workflow = createDesktopWorkflow({ recognize: async () => ({latex:'\\frac{1}{2}'}), copy: async text => { copied.push(text); return true; } });
  const boxed = await workflow.run('image',1,undefined,'boxed');
  assert.equal(copied[0], '$\\boxed{\\frac{1}{2}}$');
  assert.equal(boxed.latex,'\\frac{1}{2}');
  assert.equal(boxed.format,'boxed');
  await workflow.run('image',2,undefined,'display');
  await workflow.run('image',3,undefined,'raw');
  assert.deepEqual(copied.slice(1),['$$\n\\frac{1}{2}\n$$','\\frac{1}{2}']);
});
