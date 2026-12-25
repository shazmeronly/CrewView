(() => {
  const authKey='cv-auth-v2'
  const identity=()=>JSON.parse(localStorage.getItem(authKey)||sessionStorage.getItem(authKey)||'null')?.user?.id
  const owner=identity()
  const prefix='cv3:'+(owner||'guest')+':'
  const library='crewview-roster-library-v2', legacy='crewview-roster-cache-v1'
  const names={
    'crewview-theme':'theme','crewview-calendar-options':'calendar','crewview-training-v1':'training',
    'crewview-operational-times-v2-utc':'times','crewview-operational-display-mode-v1':'display',
    'crewview-cabin-mc-days-v1':'mc'
  }
  const month=k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k)
  const keys=()=>Object.keys(localStorage).filter(k=>k.startsWith(prefix+'item:')).map(k=>k.slice(prefix.length+5))
  const read=k=>JSON.parse(localStorage.getItem(prefix+'item:'+k)||'null')
  const status=document.createElement('div')
  status.id='cvCloud'
  status.setAttribute('aria-live','polite')
  const label=document.createElement('span')
  const action=(name,fn)=>{
    const button=document.createElement('button')
    button.type='button'
    button.textContent=name
    button.onclick=fn
    status.append(button)
    return button
  }
  let retries=0
  let api,working=false,again=false,storageError=false,refresh=false,timer
  const report=text=>label.textContent=storageError?'Storage full or unavailable. Keep this tab open.':text
  function write(k,item){
    try{localStorage.setItem(prefix+'item:'+k,JSON.stringify(item))}
    catch(e){storageError=true;report('');throw e}
  }
  function queue(k,payload){
    if(identity()!==owner){reload();throw Error('Account changed')}
    const old=read(k)
    if((old?.payload??null)===payload)return
    write(k,{revision:old?.revision||0,payload,pending:crypto.randomUUID()})
    if(owner){
      report('Saved on device · Backup pending')
      clearTimeout(timer)
      timer=setTimeout(sync,400)
    }
  }
  function current(){
    const rosters={}
    for(const k of keys().filter(month)){
      const raw=read(k)?.payload
      if(raw)rosters[k]=JSON.parse(raw)
    }
    return {version:2,activeKey:localStorage.getItem(prefix+'active')||'',rosters}
  }
  // Only explicit import and removal may change a month. Switching months never pushes a stale library.
  window.cvStore={
    getItem(key){
      if(key===legacy)return null
      if(key===library)return JSON.stringify(current())
      return names[key]?read(names[key])?.payload??null:localStorage.getItem(prefix+key)
    },
    setItem(key,value){
      if(key===legacy)return
      if(key===library){
        const next=JSON.parse(value)
        localStorage.setItem(prefix+'active',next.activeKey||'')
      }else if(names[key])queue(names[key],value)
      else localStorage.setItem(prefix+key,value)
    },
    removeItem(key){
      if(key===legacy)return
      if(names[key])queue(names[key],null)
      else localStorage.removeItem(prefix+key)
    },
    save(k,snapshot){
      if(!month(k)||!snapshot.rows?.length){alert('Could not save an empty or undated roster. Your previous months are unchanged.');return false}
      if(read(k)?.payload&&!confirm('Replace the roster for '+k+'?'))return false
      queue(k,JSON.stringify(snapshot))
      return true
    },
    clear(k){
      if(!month(k)||!read(k)?.payload)return true
      if(!confirm('Remove '+k+(owner?' from all synced devices? Previous cloud versions remain in history.':' from this browser?')))return false
      queue(k,null)
      return true
    }
  }
  function reload(){
    document.documentElement.style.visibility='hidden'
    location.reload()
  }
  function check(){if(identity()!==owner)reload()}
  addEventListener('storage',e=>{
    check()
    if(e.key?.startsWith(prefix+'item:'))changed()
  })
  addEventListener('pageshow',check)
  function changed(){
    refresh=true
    if(!status.querySelector('.reload'))action('Show updates',reload).className='reload'
  }
  const oldData=()=>{
    const old=JSON.parse(localStorage.getItem(library)||'{}').rosters||{}
    const single=JSON.parse(localStorage.getItem(legacy)||'null')
    if(single?.monthKey&&!old[single.monthKey])old[single.monthKey]=single
    return Object.keys(old).filter(k=>month(k)&&old[k]?.rows?.length).map(k=>[k,old[k]])
  }
  function offerImport(){
    const data=oldData()
    if(!data.length||!owner||localStorage.getItem('cv3:imported'))return
    action('Import previous rosters',()=>{
      if(localStorage.getItem('cv3:imported'))return reload()
      if(identity()!==owner)return reload()
      if(!confirm('Import your previous rosters, training and settings? '+data.map(([k])=>k).join(', ')+
        '. Copy missing months to the signed-in account and back them up online?'))return
      for(const [k,v] of data)if(!read(k))queue(k,JSON.stringify(v))
      for(const [key,k] of Object.entries(names)){
        const raw=localStorage.getItem(key)
        if(raw&&!read(k))queue(k,raw)
      }
      localStorage.setItem('cv3:imported',owner)
      reload()
    })
  }
  function conflict(k,remote){
    report('Two versions of '+k+' · Choose which to keep')
    if(status.querySelector('.resolve'))return
    const local=read(k)
    const choose=(keep)=>{
      if(local.pending!==read(k)?.pending)return reload()
      if(!confirm('Use the '+(keep?'device':'cloud')+' version for '+k+'? The other version will be replaced on this device.'))return
      if(keep)write(k,{...local,revision:remote.revision})
      else write(k,{revision:remote.revision,payload:remote.payload})
      reload()
    }
    action(local.payload?'Use device':'Keep deletion',()=>choose(true)).className='resolve'
    action(remote.payload?'Use cloud':'Accept deletion',()=>choose(false)).className='resolve'
  }
  async function historyPanel(){
    const dialog=document.createElement('dialog')
    dialog.id='cvHistory'
    dialog.innerHTML='<button type="button">Close</button><h2>Roster history</h2><p>Choose a saved version to restore it across devices.</p><div></div>'
    document.body.append(dialog)
    dialog.onclose=()=>dialog.remove()
    dialog.querySelector('button').onclick=()=>dialog.close()
    dialog.showModal()
    const list=dialog.querySelector('div')
    const more=document.createElement('button')
    more.textContent='Show older versions'
    dialog.append(more)
    let offset=0
    more.onclick=async()=>{
      more.disabled=true
      try{
        const {data,error}=await api.from('crewview_versions').select('slot,revision,saved_at')
          .eq('owner_id',owner).like('slot','____-__').not('payload','is',null)
          .order('saved_at',{ascending:false}).order('slot').order('revision',{ascending:false}).range(offset,offset+19)
        if(error)throw error
        for(const row of data){
          const button=document.createElement('button')
          button.textContent=row.slot+' · v'+row.revision+' · '+new Date(row.saved_at).toLocaleString()
          button.onclick=async()=>{
            if(identity()!==owner)return reload()
            if(read(row.slot)?.pending)return alert('Sync this month before restoring an earlier version.')
            if(!confirm('Restore '+row.slot+' version '+row.revision+'? This will become the current version.'))return
            const {data,error}=await api.from('crewview_versions').select('payload').eq('owner_id',owner)
              .eq('slot',row.slot).eq('revision',row.revision).single()
            if(error||!data?.payload||read(row.slot)?.pending)return alert('Unable to restore. Sync and try again.')
            queue(row.slot,data.payload)
            localStorage.setItem(prefix+'active',row.slot)
            reload()
          }
          list.append(button)
        }
        offset+=data.length
        if(!offset)list.textContent='No cloud versions yet.'
        more.hidden=data.length<20
      }catch{list.textContent='Connect to the cloud to load history.'}
      finally{more.disabled=false}
    }
    more.click()
  }
  async function sync(){
    if(!owner||!api||identity()!==owner)return
    if(working){again=true;return}
    if(!navigator.onLine)return report('Offline · Changes saved on device')
    working=true
    try{
      const latest=new Map()
      for(let offset=0;;offset+=50){
        const {data,error}=await api.from('crewview_latest').select('slot,revision').eq('owner_id',owner)
          .order('slot').range(offset,offset+49)
        if(error)throw error
        const needed=data.filter(row=>row.revision>(read(row.slot)?.revision||0))
        if(needed.length){
          const result=await api.from('crewview_latest').select('*').eq('owner_id',owner).in('slot',needed.map(row=>row.slot))
          if(result.error)throw result.error
          for(const row of result.data)latest.set(row.slot,row)
        }
        if(data.length<50)break
      }
      let clash=false
      for(const k of new Set([...latest.keys(),...keys()])){
        if(identity()!==owner)return
        const remote=latest.get(k),local=read(k)
        if(remote&&remote.revision>(local?.revision||0)){
          if(local?.pending&&remote.payload!==local.payload){
            if(!clash)conflict(k,remote)
            clash=true
            continue
          }
          write(k,{revision:remote.revision,payload:remote.payload})
          if(remote.payload!==local?.payload)changed()
          continue
        }
        if(!local?.pending)continue
        const revision=local.revision+1
        const {error}=await api.from('crewview_versions').insert({owner_id:owner,slot:k,
          revision,change_id:local.pending,payload:local.payload})
        if(error)throw error
        const now=read(k)
        if(now?.pending===local.pending)write(k,{revision,payload:local.payload})
        else if(now?.pending&&now.revision===local.revision){write(k,{...now,revision});again=true}
      }
      retries=0
      if(!clash){
        report(refresh?'Cloud changes downloaded':'Synced · '+keys().filter(k=>month(k)&&read(k)?.payload).length+' months')
        if(refresh&&!clash&&!document.querySelector('dialog[open]')&&!document.body.classList.contains('roster-loaded')&&!document.querySelector('input:focus'))reload()
      }
    }catch(e){
      if(e.code==='23505'&&retries++<2)again=true
      report(['PGRST205','42P01'].includes(e.code)?'Cloud setup pending · Saved on device':'Sync paused · Retry when connected')
    }finally{
      working=false
      if(again){again=false;setTimeout(sync,900)}
    }
  }
  window.cvCloudStart=client=>{
    api=client
    document.querySelector('header').after(status)
    status.append(label)
    if(!owner){report('Guest · Stored in this browser');return}
    report('Checking backup…')
    action('Sync',sync)
    action('History',historyPanel)
    offerImport()
    addEventListener('online',sync)
    addEventListener('offline',()=>report('Offline · Changes saved on device'))
    document.addEventListener('visibilitychange',()=>{if(!document.hidden){check();sync()}})
    setInterval(()=>{if(!document.hidden)sync()},60000)
    sync()
  }
  window.cvIdentity=owner
})()
