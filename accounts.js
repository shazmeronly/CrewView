(() => {
  const config = document.currentScript.dataset
  const account = document.createElement('button')
  account.id = 'cvAccount'
  account.type = 'button'
  account.setAttribute('aria-label','Account')
  account.innerHTML = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21v-1a8 6 0 0 1 16 0v1"/></svg>'
  document.querySelector('.header-actions').prepend(account)
  const dialog = document.createElement('dialog')
  dialog.id = 'cvAccess'
  dialog.setAttribute('aria-labelledby','cvTitle')
  document.body.append(dialog)
  const sessionKey = 'cv-auth-v2'
  const guest = 'cv-guest-v2'
  let persist = !!localStorage.getItem(sessionKey)
  // Keep PKCE verifiers available to the email link in another tab on this device.
  const storage = {
    getItem(k){return localStorage.getItem(k) ?? sessionStorage.getItem(k)},
    setItem(k,v){
      const shared = persist || k.endsWith('-code-verifier')
      ;(shared ? sessionStorage : localStorage).removeItem(k)
      ;(shared ? localStorage : sessionStorage).setItem(k,v)
    },
    removeItem(k){localStorage.removeItem(k); sessionStorage.removeItem(k)}
  }
  const redirect = location.origin+'/'
  const params = new URLSearchParams(location.search)
  const code = params.get('code')
  const badLink = params.has('error') || /(?:^#|&)error=/.test(location.hash)
  if(code || badLink) history.replaceState(null,'','/')
  let auth, user, busy=false, page, recovery=false
  const privacy = 'Signed-in rosters and settings sync automatically. Offline copies stay in this browser. Use a trusted device. Guests save locally only.'
  const titles = {welcome:'Your roster, your time.',login:'Welcome back',signup:'Create your account',
    forgot:'Reset your password',reset:'Choose a new password',profile:'Your profile',sent:'Check your email',checking:'Checking your link…'}
  const button = (action,label,kind='link') => '<button type="button" data-action="'+action+'" class="'+kind+'">'+label+'</button>'
  const field = (label,name,type,autocomplete,extra='') =>
    '<label>'+label+'<input required name="'+name+'" type="'+type+'" autocomplete="'+autocomplete+'" '+extra+'></label>'
  function message(value){
    const status=dialog.querySelector('[role=status]')
    status.textContent=value
    if(value)status.scrollIntoView({block:'nearest'})
  }
  function show(view,notice=''){
    page=view
    const first=view==='welcome', profile=view==='profile', signup=view==='signup', login=view==='login'
    const password=login||signup||view==='reset'
    let html=''
    if(first){
      html='<p>Sign in to manage your crew profile or open your roster offline as a guest.</p>'+
        button('login','Sign in','primary')+button('signup','Create account','secondary')
    }else if(view==='sent'){
      html='<p>If eligible, you’ll receive a link. Open the latest email in this same browser and browsing mode.</p>'+button('login','Back to sign in','secondary')
    }else if(view!=='checking'){
      if(profile) html+='<p id="cvEmail"></p>'
      if(login||signup||view==='forgot') html+=field('Email','email','email','email','autocapitalize="none"')
      if(signup||profile){
        html+=field('Display name','display','text','nickname','maxlength="60" pattern=".*\\S.*"')+
          '<label>Crew role<select name="role" required><option value="">Choose a role</option><option>Pilot</option><option>Cabin crew</option></select></label>'
      }
      if(password) html+=field(login?'Password':'Password · 10+ characters','password','password',login?'current-password':'new-password',login?'':'minlength="10"')
      if(view==='reset') html+=field('Confirm password','confirm','password','new-password')
      if(login) html+='<div class="cvPair"><label><input type="checkbox" name="remember"> Remember me</label>'+button('forgot','Forgot password?')+'</div>'
      const submit={profile:'Save profile',signup:'Create account',login:'Sign in',forgot:'Send reset link',reset:'Update password'}
      html+='<button class="primary" type="submit">'+submit[view]+'</button>'
      if(profile||recovery)html+=button('logout','Sign out','secondary')
      else html+=login?button('signup','Create account'):button('login','Back to sign in')
    }
    dialog.innerHTML='<div class="cvSky"><img src="/crewview-mark-final.png" alt="">Crew<b>View</b>'+
      '<svg viewBox="0 0 390 110" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="260" cy="46" rx="20" ry="16" fill="#ffe0af"/>'+
      '<path d="M0 95 Q132 110 210 38" stroke="white" stroke-dasharray="4 5" fill="none"/>'+
      '<path d="M0 82L67 67L165 94L270 61L364 83L390 68V110H0" fill="#457eaa"/>'+
      '<path d="M0 68L118 93L177 82L241 99L390 74V110H0" fill="#144971"/>'+
      '<path d="M0 101L108 91L222 105L390 85V110H0" fill="#0b304f"/></svg>'+
      button('theme',document.documentElement.dataset.theme==='dark'?'Light':'Dark','theme')+'</div>'+
      '<form><h2 id="cvTitle" tabindex="-1">'+titles[view]+'</h2>'+html+'<div role="status"></div>'+
      (view==='checking'?'':button('close',user?'Return to roster':'Continue as guest','exit')+'<small>'+privacy+'</small>')+'</form>'
    if(profile){
      dialog.querySelector('#cvEmail').textContent=user.email
      const fields=dialog.querySelector('form').elements
      fields.display.value=user.user_metadata?.display_name||''
      fields.role.value=user.user_metadata?.crew_role||''
    }
    if(!dialog.open)dialog.showModal()
    dialog.querySelector("#cvTitle").focus({preventScroll:true})
    dialog.scrollTop=0
    message(notice)
  }
  function close(){
    if(!user)localStorage.setItem(guest,'yes')
    if(user?.id!==window.cvIdentity)return location.reload()
    dialog.close()
  }
  function setUser(next){
    user=next
    if(user?.id!==window.cvIdentity){
      if(!user||!busy){document.documentElement.style.visibility='hidden'; location.reload()}
    }
    account.classList.toggle('signed',!!user)
    account.title=user?'Your profile':'Account'
    if(user)localStorage.removeItem(guest)
    else recovery=false
  }
  function offline(){
    message('Account services are unavailable. You can still use your roster offline.')
  }
  async function run(task){
    if(busy)return
    busy=true
    dialog.setAttribute('aria-busy','true')
    try{await task()}
    catch(error){
      if(page==='checking')show('login')
      const reasons={
        invalid_credentials:'Check your email and password and try again.',
        email_not_confirmed:'Open the confirmation link in your email first.',
        weak_password:'Choose a stronger password.',
        same_password:'Choose a different password.',
        over_email_send_rate_limit:'Email limit reached. Please try again later.'
      }
      message(reasons[error.code] || (error.status===429?'Please wait before trying again.':
        'Couldn’t complete that request. Check your connection or request a new email link.'))
    }finally{
      busy=false
      dialog.removeAttribute('aria-busy')
    }
  }
  const unwrap=({data,error})=>{if(error)throw error;return data}
  account.onclick=()=>show(user?(recovery?'reset':'profile'):'welcome')
  dialog.oncancel=e=>{e.preventDefault();if(!busy)close()}
  dialog.onclick=e=>{
    const action=e.target.closest('button')?.dataset.action
    if(!action||busy)return
    if(action==='close')return close()
    if(action==='theme'){
      const theme=document.documentElement.dataset.theme==='dark'?'light':'dark'
      window.cvStore.setItem('crewview-theme',theme)
      document.documentElement.dataset.theme=theme
      document.querySelectorAll('#themeToggle,#calendarThemeButton').forEach(el=>el.setAttribute('aria-checked',String(theme==='dark')))
      e.target.textContent=theme==='dark'?'Light':'Dark'
      return
    }
    if(action==='logout')return run(async()=>{
      if(navigator.onLine){
        try{unwrap(await auth.signOut({scope:'local'}))}
        catch{message('Sign-out failed. Please retry when connected.');return}
      }else{
        storage.removeItem(sessionKey)
        storage.removeItem(sessionKey+'-code-verifier')
        localStorage.setItem(guest,'yes')
        location.reload()
        return
      }
      setUser(null)
      show('welcome','Signed out on this device.')
    })
    show(action)
  }
  dialog.onsubmit=e=>{
    e.preventDefault()
    if(!auth||!navigator.onLine)return offline()
    const f=Object.fromEntries(new FormData(e.target))
    const email=f.email?.trim(), password=f.password
    // These fields are user-editable preferences and never confer privileges.
    const data={display_name:f.display?.trim(),crew_role:f.role}
    run(async()=>{
      message('Please wait…')
      switch(page){
        case 'login':{
          persist=!!f.remember
          const result=unwrap(await auth.signInWithPassword({email,password}))
          setUser(result.user)
          return close()
        }
        case 'signup':{
          persist=false
          const result=unwrap(await auth.signUp({email,password,options:{data,emailRedirectTo:redirect}}))
          if(!result.session)return show('sent')
          setUser(result.user)
          return show('profile','Account created.')
        }
        case 'forgot':
          unwrap(await auth.resetPasswordForEmail(email,{redirectTo:redirect}))
          return show('sent')
        case 'reset':
          if(password!==f.confirm)return message('Passwords do not match.')
          setUser(unwrap(await auth.updateUser({password})).user)
          recovery=false
          return show('profile','Password updated.')
        case 'profile':
          setUser(unwrap(await auth.updateUser({data})).user)
          return show('profile','Profile saved.')
      }
    })
  }
  if(!localStorage.getItem(guest)&&!storage.getItem(sessionKey))show('welcome')
  if(!window.supabase){show('welcome');offline();return}
  const client=window.supabase.createClient(config.url,config.key,{auth:{
    flowType:'pkce',detectSessionInUrl:false,storage,storageKey:sessionKey
  }})
  auth=client.auth
  auth.onAuthStateChange((event,session)=>{
    setUser(session?.user)
    if(!busy&&dialog.open&&event==='SIGNED_OUT')show('welcome')
    if(!busy&&dialog.open&&event==='SIGNED_IN'&&page==='sent')show('profile')
  })
  if(!code&&!badLink)window.cvCloudStart(client)
  if(badLink)show('login','This link is invalid or expired. Request a new one.')
  else if(code){
    show('checking')
    run(async()=>{
      const result=unwrap(await auth.exchangeCodeForSession(code))
      setUser(result.user)
      recovery=result.redirectType==='recovery'
      show(recovery?'reset':'profile',recovery?'':'Email verified.')
    })
  }
})()
