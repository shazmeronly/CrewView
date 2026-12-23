"""Test the mobile UI against an in-memory stand-in for the iOS bridge."""
from pathlib import Path
import base64, json, threading, http.server, functools
from playwright.sync_api import sync_playwright, expect

handler=functools.partial(http.server.SimpleHTTPRequestHandler,directory='ios/App/App/public')
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
pdf=base64.b64encode(Path('fictional.pdf').read_bytes()).decode()
assert pdf in Path('ios/App/App/CrewViewController.swift').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
    page=browser.new_page(viewport={'width':430,'height':932},is_mobile=True,has_touch=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def accept(d):
        if d.type!='confirm': errors.append(d.message)
        d.accept()
    page.on('dialog',accept)
    page.add_init_script("""window.crewDebugBuild=true;
    window.webkit={messageHandlers:{crewFiles:{postMessage:async({action,text})=>{
      const pdf='""" +pdf+ """';
      switch(action){
        case 'demo': return pdf;
        case 'pdf': return window.cancelFile?[]:[{base64:pdf,name:'Pilot.pdf'}];
        case 'load': return sessionStorage.db||'';
        case 'save': sessionStorage.db=text;return '';
        case 'erase': delete sessionStorage.db;return '';
        case 'share': window.exported=text;return true;
        case 'backup': sessionStorage.copy=text;return true;
        case 'restore': return [{text:sessionStorage.copy}];
        default: throw Error(action)
      }
    }}}};""")
    def ready():
        page.wait_for_selector('#ios-root:not([inert])',state='attached',timeout=6000)
    page.goto('http://127.0.0.1:'+str(server.server_port))
    ready()
    page.locator('#ios-demo').click(timeout=5000)
    expect(page.locator('#status')).to_contain_text('31 calendar days')
    page.evaluate('crewStore.flush()')
    assert 'MH144' in page.evaluate('sessionStorage.db')
    page.locator('#printBtn').evaluate('e=>e.click()')
    page.wait_for_function('window.exported',timeout=5000)
    assert base64.b64decode(page.evaluate('exported')).startswith(b'%PDF')
    print('PASS demo, persistence and share payload')
    page.locator('#ios-data').click(timeout=4000)
    page.locator('#ios-backup').click()
    assert 'MH144' in page.evaluate('sessionStorage.copy')
    with page.expect_navigation(timeout=5000):
        page.locator('#ios-erase').click()
    ready()
    assert 'MH144' not in page.evaluate('sessionStorage.db')
    page.evaluate('window.cancelFile=true;pdfInput.click()')
    assert not page.locator('#pdfInput').input_value()
    page.locator('#ios-data').click()
    with page.expect_navigation(timeout=5000):
        page.locator('#ios-restore').click()
    ready()
    expect(page.locator('body')).to_contain_text('MH144')
    print('PASS backup, erase, picker cancel and restore')
    page.evaluate('pdfInput.click()')
    expect(page.locator('#status')).to_contain_text('31 calendar days')
    page.evaluate("document.querySelector('#cv-training-open').click(); document.querySelector('#cv-training-pdf-btn').click()")
    expect(page.locator('#cv-training-selection')).to_contain_text('Pilot.pdf')
    assert not errors,errors
    print('PASS native picker payloads for direct and training import')
    browser.close()
server.shutdown()
