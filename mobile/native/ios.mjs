import {openStore} from './store.mjs';
const bridge=window.webkit?.messageHandlers?.crewFiles;
const call=(action,text='')=>bridge.postMessage({action,text});
const $=id=>document.getElementById(id);
const warn=message=>{
  $('ios-warning').textContent=message;
  $('ios-warning').hidden=!message;
};
function run(task) {
  return async event=>{
    try { await task(event); }
    catch(error) { alert(error.message || String(error)); }
  };
}
function sendFiles(input,files) {
  if(!files.length) return;
  const batch=new DataTransfer();
  for(const {base64,name} of files) {
    const bytes=Uint8Array.from(atob(base64),char=>char.charCodeAt(0));
    batch.items.add(new File([bytes],name,{type:'application/pdf'}));
  }
  input.files=batch.files;
  input.dispatchEvent(new Event('change',{bubbles:true}));
}
async function share(blob) {
  const text=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
  await call('share',text);
}
function controls(store,recovery=false) {
  if(recovery) $('ios-backup').hidden=true;
  const dialog=$('ios-panel');
  $('ios-data').onclick=()=>dialog.showModal();
  $('ios-close').onclick=()=>dialog.close();
  $('ios-backup').onclick=run(()=>call('backup',store.backup()));
  $('ios-restore').onclick=run(async()=>{
    const [file]=await call('restore');
    if(file && await store.replace(file.text,()=>confirm('Replace all current rosters, training and settings with this backup?')))
      location.reload();
  });
  $('ios-erase').onclick=run(async()=>{
    if(await store.replace(null,()=>confirm('Permanently delete CrewView rosters, training, duty records and settings on this device? External backups will remain.'))) {
      sessionStorage.removeItem('crewview-brand-splash-v1');
      location.reload();
    }
  });
  $('ios-data').hidden=false;
}
function setupNative() {
  window.crewSharePDF=share;
  for(const id of ['pdfInput','cv-training-file']) {
    $(id).addEventListener('click',run(async event=>{
      event.preventDefault();
      sendFiles($(id),await call('pdf'));
    }));
  }
  if(window.crewDebugBuild===true) {
    const demo=document.createElement('button');
    demo.className='btn secondary';
    demo.id='ios-demo';
    demo.textContent='Load demo roster · Jan 2030';
    demo.onclick=run(async()=>{
      if(!confirm('Load a fictional January 2030 roster? This replaces any roster for that month.')) return;
      sendFiles($('pdfInput'),[{name:'Fictional-January-2030.pdf',base64:await call('demo')}]);
    });
    $('uploadCard').append(demo);
  }
  const resize=()=>{
    const viewport=window.visualViewport;
    document.documentElement.style.setProperty('--crew-height',viewport.height+'px');
    const focus=document.activeElement;
    if(focus?.matches('input,textarea,[contenteditable]') &&
      focus.getBoundingClientRect().bottom>viewport.height+viewport.offsetTop-16)
      focus.scrollIntoView({block:'center'});
  };
  window.visualViewport?.addEventListener('resize',resize);
  if(window.visualViewport) resize();
}
async function start() {
  if(location.protocol==='capacitor:' && !bridge) throw Error('Native services are unavailable.');
  if(bridge) {
    // Keep recovery controls reachable even when an old file cannot be read.
    const store=await openStore(call,localStorage,warn,store=>controls(store,true));
    window.crewStore=store;
    controls(store);
  } else window.crewStore=localStorage;
  for(const src of ['training-mode.js','quickcalc-native.js','smart-ftl.js']) {
    await new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.onload=resolve;
      script.onerror=()=>reject(Error('Could not load '+src));
      script.src=src;
      document.head.append(script);
    });
  }
  await import('./app.js');
  if(bridge) setupNative();
  $('ios-root').removeAttribute('inert');
  document.body.classList.add('fit-mode');
  window.dispatchEvent(new Event('resize'));
}
start().catch(error=>{
  warn('CrewView could not open your data. Your saved file was not reset. '+(error.message||error));
  $('ios-retry').hidden=false;
  $('ios-retry').onclick=()=>location.reload();
});
