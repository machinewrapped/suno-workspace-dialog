/* Firefox content script. Reuses Suno's authenticated project store and native move handlers. */
(() => {
  'use strict';
  if (globalThis.__sunoWorkspaceDialog) return;
  globalThis.__sunoWorkspaceDialog = true;
  const SORT = 'max_created_at_last_updated_clip';
  const states = new WeakMap();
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
    for (const fiber of fibers(dialog)) {
      if (typeof fiber.memoizedProps?.onProjectClick !== 'function' || typeof fiber.memoizedProps?.onClose !== 'function') continue;
      const hs = hooks(fiber);
      const index = hs.findIndex((h, i) => Array.isArray(h.memoizedState) && h.queue?.dispatch &&
        typeof hs[i-1]?.memoizedState === 'boolean' && typeof hs[i+1]?.memoizedState === 'string' &&
        typeof hs[i+2]?.memoizedState === 'number');
      if (index < 0) continue;
      let root;
      for (const ancestor of [fiber, ...fibers(dialog)]) {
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
  function installCreation(dialog, context, status) {
    const footer=dialog.querySelector('.swd-create');
    const field=footer?.querySelector('input');
    const button=footer?.querySelector('button');
    const project=context.root.project, menus=context.root.menus;
    if(!field || !button || !menus || typeof project.createProject!=='function' ||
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
  function mount(dialog) {
    if (states.has(dialog)) return;
    const titleId = dialog.getAttribute('aria-labelledby');
    const title = titleId && document.getElementById(titleId);
    const label = title?.textContent || dialog.getAttribute('aria-label') || '';
    if (!/^move to workspace$/i.test(label.trim()) || !dialog.querySelector('input[placeholder="Untitled Workspace"]')) return;
    const context = contextFor(dialog);
    if (!context) return;
    const list = dialog.querySelector('img[alt^="Project image for "]')?.closest('.overflow-y-auto');
    if (!list) return;
    const content = list.parentElement;
    content.classList.add('swd-content');
    content.parentElement.classList.add('swd-body');
    list.classList.add('swd-list');
    list.nextElementSibling?.classList.add('swd-create');
    const bar = document.createElement('div'); bar.className = 'swd-bar';
    const input = document.createElement('input'); input.type = 'search'; input.placeholder = 'Search workspaces'; input.setAttribute('aria-label','Search workspaces'); input.disabled = true;
    const status = document.createElement('div'); status.className = 'swd-status'; status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
    const retry = document.createElement('button'); retry.type='button'; retry.className='swd-retry'; retry.textContent='Retry loading'; retry.hidden=true;
    bar.append(input,status,retry); list.before(bar); dialog.dataset.swdMounted='true';
    installCreation(dialog,context,status);
    const state = {all:[], busy:false, context, input, status, retry}; states.set(dialog,state);
    const show = () => {
      if (!dialog.isConnected) return;
      const q=input.value.trim().toLocaleLowerCase();
      const shown=state.all.filter(p=>!q||p.name.toLocaleLowerCase().includes(q));
      dispatch(context.data,shown); dispatch(context.more,false);
      status.textContent = `${shown.length} shown · ${state.all.length} workspaces`;
    };
    const load = async () => {
      if(state.busy) return; state.busy=true; input.disabled=true; retry.hidden=true;
      status.textContent='Loading workspaces…';
      try {
        // Let the modal's initial native fetch settle, then disable its scroll pagination.
        for(let i=0;i<100;i++) {
          const current=contextFor(dialog);
          if(!dialog.isConnected) return;
          if(current && !current.loading?.memoizedState) { Object.assign(context,current); break; }
          await new Promise(resolve=>setTimeout(resolve,100));
          if(i===99) throw Error('Suno is still loading. Please retry.');
        }
        dispatch(context.more,false);
        const byId=new Map(); let finished=false;
        for(let page=1;page<=1000;page++) {
          if(!dialog.isConnected) return;
          let result;
          for(let attempt=0;attempt<3;attempt++) {
            try { result=await context.root.project.fetchProjectsList(pageValue({page,sort:SORT,showTrashed:false,excludeShared:false}));
              if(!result||!Array.isArray(result.projects)) throw Error('Unexpected workspace response');
              if(!result.projects.length && byId.size < Number(result.numTotalResults)) throw Error('Incomplete workspace response');
              break;
            } catch(error) {if(attempt===2)throw error;await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));}
          }
          const before=byId.size;
          for(const project of result.projects) {
            if(typeof project.id!=='string'||typeof project.name!=='string') throw Error('Unexpected workspace format');
            byId.set(project.id,project);
          }
          status.textContent=`Loading workspaces… ${byId.size}`;
          if(!result.projects.length || byId.size>=Number(result.numTotalResults)) {finished=true;break;}
          if(byId.size===before)throw Error('Suno repeated a workspace page. Please retry.');
        }
        if(!finished) throw Error('Workspace list exceeded the loading limit.');
        state.all=[...byId.values()].map(p=>({ ...p }));
        input.disabled=false; show(); input.focus();
      } catch(error) {status.textContent='Could not load the complete workspace list. Retry or close and reopen the dialog.';retry.hidden=false;console.warn('Suno Workspace Dialog:',error.message);}
      finally {state.busy=false;}
    };
    input.addEventListener('input',show); retry.addEventListener('click',load); load();
  }
  let scheduled=false;
  const scan=()=>{scheduled=false;for(const dialog of document.querySelectorAll('[role="dialog"]'))mount(dialog);};
  new MutationObserver(()=>{if(!scheduled){scheduled=true;requestAnimationFrame(scan);}}).observe(document.documentElement,{childList:true,subtree:true});
  scan();
})();
