const fs=require('fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
fs.mkdirSync(require('path').join(__dirname,'../artifacts'),{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});try{
const p=await browser.newPage();
await p.setContent(`<style>*{box-sizing:border-box}body{background:#101012;color:#eee;font:16px Arial}[role=dialog]{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:500px;max-width:calc(100vw - 2rem);max-height:90dvh;overflow-y:auto;border-radius:32px;background:#29292c}.body{height:100%;width:100%;padding:24px}.heading{padding:24px 0 16px;font-size:24px}.content{max-height:30rem;margin-bottom:16px}.list{max-height:25rem;overflow-y:auto;margin-bottom:16px}.row{height:44px;padding:10px}.footer{display:flex;width:100%;gap:16px;white-space:nowrap}.footer>div{width:100%}input{width:100%;padding:12px 8px;background:transparent;color:inherit;border:1px solid #666;border-radius:8px;font:inherit}.footer button{padding:12px 16px;background:#37373b;color:inherit;border:0;border-radius:8px;font:inherit}</style><div role="dialog" data-swd-mounted="true"><div class="body swd-body"><div class="heading">Move to Workspace</div><div class="content swd-content"><div class="swd-bar"><input aria-label="Search workspaces" placeholder="Search workspaces"><div class="swd-feedback"><div class="swd-status">Loading workspaces…</div><button class="swd-retry" hidden>Failed to load full list. Click to retry.</button></div></div><div class="list swd-list">${Array.from({length:80},(_,i)=>`<div class="row">Workspace ${i+1}</div>`).join('')}</div><div class="footer swd-create"><div><input placeholder="Untitled Workspace"></div><button>Create Workspace</button></div></div></div></div>`);
await p.addStyleTag({content:fs.readFileSync(__dirname+'/../extension/workspace-dialog.css','utf8')});
for(const [width,height] of [[991,884],[600,500],[375,640],[991,400]]){
await p.setViewportSize({width,height});const r=await p.evaluate(()=>{const bounds=s=>{const r=document.querySelector(s).getBoundingClientRect();return{top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height}};const l=document.querySelector('.swd-list');return{dialog:bounds('[role=dialog]'),button:bounds('.swd-create button'),input:bounds('.swd-create input'),list:bounds('.swd-list'),scrolls:l.scrollHeight>l.clientHeight}});
assert(r.dialog.top>=0&&r.dialog.bottom<=height,JSON.stringify(r));for(const item of [r.button,r.input])assert(item.bottom<=r.dialog.bottom-15&&item.top>=r.dialog.top&&item.right<=r.dialog.right&&item.left>=r.dialog.left,JSON.stringify(r));assert(r.list.height>0&&r.scrolls,JSON.stringify(r));
}
for (const [width, height] of [[991, 500], [320, 640]]) {
  await p.setViewportSize({ width, height });
  const retry = p.getByRole('button', { name: 'Failed to load full list. Click to retry.' });
  const measure = () => p.locator('.swd-list').evaluate(list => ({
    top: list.getBoundingClientRect().top,
    height: list.getBoundingClientRect().height,
    rowTop: list.children[3].getBoundingClientRect().top,
    scrollTop: list.scrollTop
  }));
  const setFailed = failed => p.evaluate(failed => {
    document.querySelector('.swd-retry').hidden = !failed;
    document.querySelector('.swd-status').textContent = failed ? '' : 'Loading workspaces…';
  }, failed);
  await p.locator('.swd-list').evaluate(list => { list.scrollTop = 90; });
  assert.equal(await retry.count(), 0);
  const loading = await measure();
  await setFailed(true);
  assert.equal(await retry.isVisible(), true);
  assert.deepEqual(await measure(), loading, 'Showing the retry message moved the workspace rows');
  await p.locator('.swd-status').evaluate(status => { status.textContent = '80 matches in loaded workspaces'; });
  assert.deepEqual(await measure(), loading, 'Showing the retry message with a match count moved the workspace rows');
  await setFailed(false);
  assert.equal(await retry.count(), 0);
  assert.deepEqual(await measure(), loading, 'Hiding the retry message moved the workspace rows');
}
console.log('PASS: retry appears and disappears without moving workspace rows at desktop and narrow widths');
await p.setViewportSize({width:991,height:500});await p.screenshot({path:__dirname+'/../artifacts/layout-preview.png'});console.log('PASS: create controls fully visible; list scrolls at desktop, short and narrow sizes');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
