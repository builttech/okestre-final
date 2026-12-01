/* Shared tabbed right drawer. Non-modal: the workspace remains usable. */
(() => {
 let count=0;
 function mount(host,{onClose=()=>true}={}){
  const id='ok-right-drawer-'+(++count), root=document.createElement('aside');
  root.className='ok-right-drawer ok-context-panel ok-native-controls';root.hidden=true;
  root.setAttribute('role','region');root.setAttribute('aria-labelledby',id+'-title');
  root.innerHTML='<header class="ok-drawer-header ok-context-panel-header"><div><small data-drawer-kicker></small><h2 id="'+id+'-title"></h2></div><button type="button" class="ok-drawer-close ok-context-panel-close" aria-label="Fechar painel" title="Fechar painel"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div class="ok-drawer-content"></div>';
  host.append(root);
  const body=root.querySelector('.ok-drawer-content'), closeButton=root.querySelector('.ok-drawer-close');
  let opener=null;
  function hide(restore=true){root.hidden=true;if(restore&&opener?.isConnected)opener.focus({preventScroll:true});opener=null;}
  function requestClose(){if(onClose()!==false)hide();}
  closeButton.onclick=requestClose;
  root.addEventListener('keydown',event=>{if(event.key==='Escape'&&!event.defaultPrevented&&!event.target.closest('.tiptap')){event.preventDefault();event.stopPropagation();requestClose();}});
  function show(title,kicker){if(root.hidden)opener=document.activeElement;root.querySelector('h2').textContent=title;root.querySelector('[data-drawer-kicker]').textContent=kicker||'';root.hidden=false;closeButton.focus({preventScroll:true});}
  function tabs(container,items){
   const tabId=id+'-tabs-'+(++count), bar=document.createElement('div');
   bar.className='ok-drawer-tabs ok-tabs';bar.setAttribute('role','tablist');bar.setAttribute('aria-label','Seções do painel');
   const buttons=items.map((item,index)=>{
    const button=document.createElement('button');button.type='button';button.className='ok-tab';button.textContent=item.label;
    button.id=tabId+'-tab-'+index;button.setAttribute('role','tab');button.dataset.drawerTab=item.key;
    item.panel.id=tabId+'-panel-'+index;item.panel.setAttribute('role','tabpanel');item.panel.setAttribute('aria-labelledby',button.id);
    button.setAttribute('aria-controls',item.panel.id);button.onclick=()=>select(item.key);bar.append(button);return button;
   });
   container.prepend(bar);
   function select(key,focus=false){items.forEach((item,index)=>{const active=item.key===key;item.panel.hidden=!active;buttons[index].setAttribute('aria-selected',String(active));buttons[index].classList.toggle('active',active);buttons[index].tabIndex=active?0:-1;if(active&&focus)buttons[index].focus();});}
   bar.addEventListener('keydown',e=>{let index=buttons.indexOf(document.activeElement);if(index<0)return;const next=e.key==='ArrowRight'?(index+1)%buttons.length:e.key==='ArrowLeft'?(index+buttons.length-1)%buttons.length:e.key==='Home'?0:e.key==='End'?buttons.length-1:null;if(next!==null){e.preventDefault();select(items[next].key,true);}});
   select(items[0].key);return {select,reveal(node){const item=items.find(item=>item.panel.contains(node));if(item)select(item.key);}};
  }
  return {root,body,show,hide,tabs,setBusy(value){closeButton.disabled=!!value;}};
 }
 window.okestreRightDrawer={mount};
})();
