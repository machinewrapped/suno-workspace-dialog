const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const source = fs.readFileSync(path.join(__dirname, '../extension/workspace-dialog.js'), 'utf8');
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

async function openPicker(browser, { title, nativeState = false, failLoad = false }) {
  const page = await browser.newPage();
  await page.setContent(`
    <div role="dialog" aria-labelledby="title">
      <span id="title"></span>
      <div class="body">
        <section>
          <div id="projects" style="overflow-y:auto"><button>Native Alpha</button></div>
          <div><label><input maxlength="100" placeholder="Name"></label><button>Create Workspace</button></div>
        </section>
      </div>
    </div>`);
  await page.evaluate(({ title, nativeState, failLoad }) => {
    document.getElementById('title').textContent = title;
    window.operation = { calls: [], moves: [], pagination: true, failLoad };
    const list = document.getElementById('projects');
    list.firstElementChild.onclick = () => window.operation.moves.push('native-a');
    if (!nativeState) return;

    const root = { project: { async fetchProjectsList(options) {
      window.operation.calls.push(options);
      if (window.operation.failLoad) throw Error('offline');
      const project = options.page === 1 ? { id: 'b', name: 'Beta' } : { id: 'a', name: 'Alpha' };
      return { projects: [project], numTotalResults: 2 };
    } } };
    const hooks = [null, false, false, 1, true, [], '', -1].map(memoizedState => ({ memoizedState, queue: {} }));
    hooks.forEach((hook, index) => { hook.next = hooks[index + 1]; });
    hooks[4].queue.dispatch = value => { window.operation.pagination = value; };
    hooks[5].queue.dispatch = projects => {
      list.replaceChildren(...projects.map(project => {
        const row = document.createElement('button');
        row.textContent = project.name;
        row.onclick = () => window.operation.moves.push(project.id);
        return row;
      }));
    };
    document.querySelector('[role=dialog]').__reactFiber$test = {
      memoizedProps: { onProjectClick() {}, onClose() {} },
      memoizedState: hooks[0],
      dependencies: { firstContext: { memoizedValue: root } }
    };
  }, { title, nativeState, failLoad });
  await page.addScriptTag({ content: source });
  return page;
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(chrome ? { executablePath: chrome } : {}) });
  try {
    const page = await openPicker(browser, { title: 'In Arbeitsbereich verschieben', nativeState: true });
    await page.waitForFunction(() => document.querySelector('.swd-status')?.textContent === '2 shown · 2 workspaces');
    const rows = page.locator('#projects button');
    assert.deepEqual(await rows.allTextContents(), ['Beta', 'Alpha']);
    const calls = await page.evaluate(() => window.operation.calls);
    assert.deepEqual(calls.map(call => call.page), [1, 2]);
    assert(calls.every(call => call.sort === 'max_created_at_last_updated_clip' && !call.excludeShared));
    await page.getByRole('searchbox').fill('alpha');
    assert.deepEqual(await rows.allTextContents(), ['Alpha']);
    await rows.click();
    assert.deepEqual(await page.evaluate(() => window.operation.moves), ['a']);
    await page.addScriptTag({ content: source });
    assert.equal(await page.locator('.swd-bar').count(), 1);
    await page.close();

    const fallback = await openPicker(browser, { title: 'Move tracks to a workspace', nativeState: true, failLoad: true });
    await fallback.getByRole('button', { name: 'Failed to load full list. Click to retry.' }).waitFor();
    assert.equal(await fallback.locator('.swd-status').textContent(), '');
    assert.equal(await fallback.evaluate(() => window.operation.pagination), true);
    await fallback.getByRole('searchbox').fill('native');
    await fallback.evaluate(() => {
      const row = document.createElement('button');
      row.textContent = 'Native Beta';
      document.getElementById('projects').append(row);
    });
    await fallback.waitForFunction(() => document.querySelectorAll('#projects .swd-match').length === 2);
    await fallback.getByRole('searchbox').press('Enter');
    assert.deepEqual(await fallback.evaluate(() => window.operation.moves), []);
    await fallback.getByRole('button', { name: 'Native Alpha' }).click();
    assert.deepEqual(await fallback.evaluate(() => window.operation.moves), ['native-a']);
    await fallback.getByRole('searchbox').fill('');
    await fallback.evaluate(() => { window.operation.failLoad = false; });
    await fallback.getByRole('button', { name: 'Failed to load full list. Click to retry.' }).click();
    await fallback.waitForFunction(() => document.querySelector('.swd-status').textContent === '2 shown · 2 workspaces');
    assert.equal(await fallback.evaluate(() => window.operation.pagination), false);
    await fallback.close();

    const nativeOnly = await openPicker(browser, { title: 'Move to workspace' });
    await nativeOnly.getByRole('searchbox').fill('alpha');
    assert.equal(await nativeOnly.locator('#projects .swd-match').count(), 1);
    await nativeOnly.close();

    const unrelated = await openPicker(browser, { title: 'Create a playlist' });
    assert.equal(await unrelated.getByRole('searchbox').count(), 0);
    await unrelated.close();
    console.log('PASS: structural picker detection, paged search, native moves, and recoverable loading failure');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
