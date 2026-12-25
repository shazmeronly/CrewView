from playwright.sync_api import sync_playwright
import json,time,base64
versions=[];db={};errors=[]
url='http://localhost:8197/'
def snapshot(name):
 return dict(monthKey='2026-11',rows=[dict(date='01-Nov-2026',item='D',day='Sun')],profile=dict(name=name),savedAt=1)
def route(r):
 req=r.request
 if '/auth/' in req.url:
  if 'logout' in req.url:return r.fulfill(json={})
  user=dict(id='u1',email='test@example.org',user_metadata={})
  token='eyJhbGciOiJIUzI1NiJ9.'+base64.urlsafe_b64encode(json.dumps({'sub':'u1','exp':int(time.time()+3600)}).encode()).decode().strip('=')+'.eHh4'
  return r.fulfill(json=dict(access_token=token,user=user,token_type='bearer',refresh_token='fake',expires_in=3600))
 if req.method=='GET' and 'crewview_versions' in req.url:
  if 'revision=eq.' in req.url:return r.fulfill(json=versions[0])
  return r.fulfill(json=[v for v in versions if v['slot']=='2026-11'])
 if req.method=='GET':return r.fulfill(json=list(db.values()))
 d=req.post_data_json
 print('write',d['slot'],d['revision'])
 if d['revision']!=db.get(d['slot'],{}).get('revision',0)+1:return r.fulfill(status=409,json={'code':'23505'})
 versions.append(d);db[d['slot']]=d
 r.fulfill(status=201,body='')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=__import__('os').getenv('CHROMIUM_PATH'))
 def start(legacy=False):
  ctx=b.new_context(viewport={'width':390,'height':830},is_mobile=True)
  ctx.route('https://*.supabase.co/**',route)
  p=ctx.new_page();p.set_default_timeout(5500)
  p.on('pageerror',lambda e:errors.append(e.stack))
  p.on('dialog',lambda d:d.accept())
  p.goto(url)
  if legacy:p.evaluate("s=>localStorage.setItem('crewview-roster-library-v2',JSON.stringify({rosters:{'2026-11':s}}))",snapshot('Sample'))
  p.get_by_role('button',name='Sign in',exact=True).click()
  p.locator('#cvAccess input[type=email]').fill('test@example.org')
  p.locator('#cvAccess input[type=password]').fill('Example1234')
  p.locator('#cvAccess input[type=checkbox]').check()
  p.locator('#cvAccess button[type=submit]').click()
  p.locator('#cvAccount.signed').wait_for()
  return p
 a=start(True)
 a.get_by_text('Import previous rosters').click()
 a.wait_for_function("document.querySelector('#name')?.value==='Sample'")
 a.wait_for_function("document.querySelector('#cvCloud')?.textContent.includes('Synced')")
 a.evaluate("navigator.serviceWorker.ready.then(()=>true)")
 print('import ok')
 c=start()
 c.wait_for_function("document.querySelector('#name')?.value==='Sample'")
 print('pull ok')
 a.context.set_offline(True)
 a.reload()
 a.wait_for_function("document.querySelector('#name')?.value==='Sample'")
 def save(p,name):p.evaluate("s=>window.cvStore.save(s.monthKey,s)",snapshot(name))
 save(a,'Offline')
 c.evaluate("window.cvStore.setItem('crewview-theme','dark')")
 save(c,'Remote')
 c.wait_for_timeout(900)
 a.context.set_offline(False)
 a.get_by_text('Use device').wait_for()
 a.get_by_text('Use device').click()
 a.wait_for_function("document.querySelector('#cvCloud')?.textContent.includes('Synced')")
 assert json.loads(db['2026-11']['payload'])['profile']['name']=='Offline'
 print('conflict ok')
 a.locator('#cvCloud').get_by_text('History').click()
 a.locator('#cvHistory div button').first.click()
 a.wait_for_function("document.querySelector('#name')?.value==='Sample'")
 a.wait_for_timeout(800)
 assert json.loads(db['2026-11']['payload'])['profile']['name']=='Sample'
 print('restore ok')
 a.locator('#cvAccount').click()
 a.get_by_text('Sign out',exact=True).click()
 a.get_by_text('Continue as guest').click()
 a.wait_for_timeout(600)
 assert a.locator('#name').input_value()==''
 assert a.evaluate("window.cvStore.getItem('crewview-theme')") is None
 print('guest isolation ok',errors[:2])
 assert not errors
