/* Firefox content script. Reuses Suno's authenticated project store and native move handlers. */
(() => {
  'use strict';
  if (globalThis.__sunoWorkspaceDialog) return;
  globalThis.__sunoWorkspaceDialog = true;
  const SORT = 'max_created_at_last_updated_clip';
  const mountedDialogs = new WeakSet();
  function fibers(node) {
    const raw = node.wrappedJSObject || node;
    const key = Object.keys(raw).find(k => k.startsWith('__reactFiber$'));
    const result = []; let fiber = key && raw[key];
    if (fiber?.alternate) {
      let top=fiber; while(top.return) top=top.return;
      if(top.stateNode?.current && top.stateNode.current!==top) fiber=fiber.alternate;
    }
    for (let i = 0; fiber && i < 100; i++, fiber = fiber.return) result.push(fiber);
    return result;
  }
  function hooks(fiber) {
    const result = []; let hook = fiber.memoizedState;
    for (let i = 0; hook && i < 100; i++, hook = hook.next) result.push(hook);
    return result;
  }
  function contextFor(dialog) {
    // Identify by the native move callback and state shapes, rather than minified component names.
    const ancestors = fibers(dialog);
    for (const fiber of ancestors) {
      if (typeof fiber.memoizedProps?.onProjectClick !== 'function' || typeof fiber.memoizedProps?.onClose !== 'function') continue;
      const hs = hooks(fiber);
      const matches = hs.map((hook, index) => ({ hook, index })).filter(({ hook, index }) =>
        Array.isArray(hook.memoizedState) && typeof hook.queue?.dispatch === 'function' &&
        hook.memoizedState.every(project => typeof project?.id === 'string') &&
        typeof hs[index - 3]?.memoizedState === 'boolean' &&
        Number.isInteger(hs[index - 2]?.memoizedState) &&
        typeof hs[index - 1]?.memoizedState === 'boolean' &&
        typeof hs[index - 1]?.queue?.dispatch === 'function' &&
        typeof hs[index + 1]?.memoizedState === 'string' &&
        typeof hs[index + 2]?.memoizedState === 'number');
      if (matches.length !== 1) continue;
      const { index } = matches[0];
      let root;
      for (const ancestor of [fiber, ...ancestors]) {
        for (let dep = ancestor.dependencies?.firstContext; dep; dep = dep.next) {
          const value = dep.memoizedValue;
          if (typeof value?.project?.fetchProjectsList === 'function') { root = value; break; }
        }
        if (root) break;
      }
      if (!root) continue;
      return {fiber, root, data:hs[index], more:hs[index-1], loading:hs[index-3]};
    }
    return null;
  }
  const pageValue = value => typeof cloneInto === 'function' ? cloneInto(value, window.wrappedJSObject) : value;
  function dispatch(hook, value) { hook.queue.dispatch(pageValue(value)); }
  function installCreation({ footer, field, button }, context, status) {
    const project=context.root.project, menus=context.root.menus;
    if(typeof menus?.setSelected!=='function' || typeof project.createProject!=='function' ||
      typeof project.moveClipsToProject!=='function' || typeof project.apiClient?.GET!=='function') return;
    let busy=false, pending=null;
    const confirmMove=async task=>{
      for(let attempt=0;attempt<3;attempt++) {
        const found=new Set(); let previous='';
        for(let page=1;page<=1000;page++) {
          const result=await project.apiClient.GET('/api/project/{project_id}',pageValue({params:{path:{project_id:task.workspace.id},query:{page}}}));
          if(!result?.data || result.error) throw Error('Could not check the destination workspace.');
          const entries=result.data.project_clips;
          if(!Array.isArray(entries)) throw Error('Unexpected destination workspace response.');
          for(const entry of entries) if(entry.clip?.id) found.add(entry.clip.id);
          if(task.ids.every(id=>found.has(id))) return true;
          const signature=entries.map(entry=>entry.clip?.id).join(',');
          if(!entries.length || signature===previous || found.size>=Number(result.data.clip_count)) break;
          previous=signature;
        }
        if(attempt<2) await new Promise(resolve=>setTimeout(resolve,500));
      }
      return false;
    };
    const createAndMove=async()=>{
      if(busy) return;
      const ids=pending?.ids || Array.from(menus.selectedClipIds || []);
      const name=field.value.trim();
      if(!pending && !name) {field.focus();return;}
      if(!ids.length) {status.textContent='No tracks are selected. Close this dialog and select the tracks again.';return;}
      busy=true;button.disabled=true;field.disabled=true;
      try {
        if(!pending) {
          const inCreate=location.pathname.startsWith('/create');
          pending={ids:[...ids],source:inCreate?project.currentProjectId:'default',inCreate,name,workspace:null};
        }
        if(!pending.workspace) {
          status.textContent='Creating workspace…';
          const workspace=await project.createProject(pending.name,'');
          if(!workspace?.id) throw Error('Workspace creation failed.');
          pending.workspace={id:workspace.id,name:workspace.name || pending.name};
        }
        status.textContent='Moving tracks…';
        // Retain the IDs captured before creation, even if Suno clears the menu selection while awaiting it.
        await project.moveClipsToProject(pageValue(pending.ids.map(id=>({id}))),pending.workspace.id,pending.source,pending.inCreate);
        if(!await confirmMove(pending)) throw Error('The tracks were not found in the new workspace.');
        menus.setSelected(pageValue(new Set()));
        context.fiber.memoizedProps.onClose();
      } catch(error) {
        status.textContent=pending?.workspace ? 'Workspace created, but the move could not be confirmed. Click Create Workspace to retry the move.' : 'Could not create the workspace. Click Create Workspace to retry.';
        console.warn('Suno Workspace Dialog: create and move:',error.message);
      } finally {busy=false;button.disabled=false;field.disabled=false;}
    };
    footer.addEventListener('click',event=>{
      if(!button.contains(event.target)) return;
      event.preventDefault();event.stopImmediatePropagation();createAndMove();
    },true);
    field.addEventListener('keydown',event=>{
      if(event.key!=='Enter' || event.isComposing) return;
      event.preventDefault();event.stopImmediatePropagation();createAndMove();
    },true);
  }
  function findControls(dialog) {
    // The creation footer follows the list. Use its controls and the list's scroll behavior.
    for (const field of dialog.querySelectorAll('input:not([type]), input[type="text"]')) {
      if (field.maxLength !== 100 && field.placeholder !== 'Untitled Workspace') continue;
      for (let footer = field.parentElement; footer && footer !== dialog; footer = footer.parentElement) {
        const list = footer.previousElementSibling;
        if (!list || !/^(auto|scroll)$/.test(getComputedStyle(list).overflowY)) continue;
        const buttons = footer.querySelectorAll('button');
        if (buttons.length !== 1 || list.parentElement === dialog) continue;
        return { list, footer, field, button: buttons[0] };
      }
    }
    return null;
  }
  function isWorkspaceDialog(dialog, controls) {
    // With no recognizable React state, require the dialog title and its creation controls.
    const title = dialog.getAttribute('aria-labelledby')?.trim().split(/\s+/)
      .map(id => document.getElementById(id)?.textContent || '').join(' ');
    const label = title?.trim() || dialog.getAttribute('aria-label')?.trim() || '';
    return /^move\s+(?:(?:tracks?|songs?)\s+)?to\s+(?:a\s+)?workspace$/i.test(label) &&
      /^(?:create|creating)\b/i.test(controls.button.textContent.trim());
  }
  function mount(dialog) {
    if (mountedDialogs.has(dialog)) return;
    const controls = findControls(dialog);
    if (!controls) return;
    const context = contextFor(dialog);
    if (!context && !isWorkspaceDialog(dialog, controls)) return;
    const { list, footer } = controls;
    const content = list.parentElement;
    content.classList.add('swd-content');
    if (content.parentElement !== dialog) content.parentElement.classList.add('swd-body');
    list.classList.add('swd-list');
    footer.classList.add('swd-create');
    const bar = document.createElement('div'); bar.className = 'swd-bar';
    const input = document.createElement('input'); input.type = 'search'; input.placeholder = 'Search workspaces'; input.setAttribute('aria-label','Search workspaces'); input.disabled = true;
    const status = document.createElement('div'); status.className = 'swd-status'; status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
    const retry = document.createElement('button'); retry.type='button'; retry.className='swd-retry'; retry.textContent='Failed to load full list. Click to retry.'; retry.hidden=true;
    const feedback = document.createElement('div');
    feedback.className = 'swd-feedback';
    feedback.append(status, retry);
    bar.append(input, feedback);
    list.before(bar);
    dialog.dataset.swdMounted = 'true';
    mountedDialogs.add(dialog);
    if (context) installCreation(controls, context, status);
    let all = null;
    let busy = false;
    let matches = [];
    let matchIndex = -1;
    const query = () => input.value.trim().toLocaleLowerCase();
    const show = () => {
      if (busy || !dialog.isConnected) return;
      const term = query();
      if (all) {
        const current = contextFor(dialog);
        if (current) {
          const shown = all.filter(project => !term || project.name.toLocaleLowerCase().includes(term));
          dispatch(current.data, shown);
          status.textContent = `${shown.length} shown · ${all.length} workspaces`;
          return;
        }
        all = null;
      }
      for (const row of matches) row.classList.remove('swd-match');
      const rows = [...list.children].filter(row => row.matches('button, [role="button"]') || row.querySelector('.truncate, img'));
      matches = term ? rows.filter(row => row.textContent.toLocaleLowerCase().includes(term)) : [];
      matchIndex = -1;
      for (const row of matches) row.classList.add('swd-match');
      status.textContent = term ? `${matches.length} matches in loaded workspaces` : retry.hidden ? 'Search loaded workspaces' : '';
    };
    new MutationObserver(() => { if (!all) show(); }).observe(list, { childList: true, subtree: true, characterData: true });
    input.addEventListener('keydown', event => {
      if (all || event.key !== 'Enter' || event.isComposing || !matches.length) return;
      event.preventDefault();
      const next = matchIndex < 0 ? (event.shiftKey ? matches.length - 1 : 0) :
        (matchIndex + (event.shiftKey ? -1 : 1) + matches.length) % matches.length;
      matchIndex = next;
      matches[next].scrollIntoView({ block: 'center' });
    });
    const load = async () => {
      if (busy) return;
      const initial = contextFor(dialog);
      if (!initial) { input.disabled = false; show(); return; }
      busy = true;
      input.disabled = true;
      retry.hidden = true;
      status.textContent = 'Loading workspaces…';
      try {
        const byId = new Map();
        let finished = false;
        for (let page = 1; page <= 1000 && dialog.isConnected; page++) {
          let result;
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              result = await initial.root.project.fetchProjectsList(pageValue({ page, sort: SORT, showTrashed: false, excludeShared: false }));
              if (!result || !Array.isArray(result.projects) || !Number.isInteger(result.numTotalResults) ||
                  (!result.projects.length && byId.size < result.numTotalResults)) throw Error('Incomplete workspace response');
              break;
            } catch (error) {
              if (attempt === 2 || !dialog.isConnected) throw error;
              await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
            }
          }
          const before = byId.size;
          for (const project of result.projects) {
            if (typeof project.id !== 'string' || typeof project.name !== 'string') throw Error('Unexpected workspace format');
            byId.set(project.id, project);
          }
          status.textContent = `Loading workspaces… ${byId.size}`;
          if (byId.size >= result.numTotalResults) { finished = true; break; }
          if (byId.size === before) throw Error('Suno repeated a workspace page. Please retry.');
        }
        if (!dialog.isConnected) return;
        if (!finished) throw Error('Workspace list exceeded the loading limit.');
        // Keep native pagination available unless the complete list is ready to replace it.
        for (let i = 0; i < 100 && dialog.isConnected; i++) {
          const current = contextFor(dialog);
          if (current && !current.loading.memoizedState) {
            const projects = [...byId.values()].map(project => ({ ...project }));
            dispatch(current.more, false);
            all = projects;
            break;
          }
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (!all && dialog.isConnected) throw Error('Suno is still loading. Please retry.');
      } catch (error) {
        retry.hidden = false;
        console.warn('Suno Workspace Dialog:', error.message);
      } finally {
        busy = false;
        if (dialog.isConnected) {
          input.disabled = false;
          show();
          if (document.activeElement === dialog) input.focus();
        }
      }
    };
    input.addEventListener('input', show);
    retry.addEventListener('click', load);
    load();
  }
  let scheduled=false;
  const scan=()=>{scheduled=false;for(const dialog of document.querySelectorAll('[role="dialog"]'))mount(dialog);};
  new MutationObserver(()=>{if(!scheduled){scheduled=true;requestAnimationFrame(scan);}}).observe(document.documentElement,{childList:true,subtree:true});
  scan();
})();
