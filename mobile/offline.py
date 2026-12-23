"""Run from mobile after npm run sync. Requires Playwright and Chromium."""
import http.server, threading, functools, re
from playwright.sync_api import sync_playwright, expect

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory='ios/App/App/public')
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = 'http://127.0.0.1:' + str(server.server_port)
errors = []
def guard(route):
    if route.request.url.startswith(origin + '/'):
        return route.continue_()
    errors.append(route.request.url)
    route.abort()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium')
    for entry in ['/', '/quickcalc.html']:
        page = browser.new_page(viewport={'width':390,'height':844}, service_workers='block')
        page.context.route('**/*', guard)
        page.on('pageerror', lambda error: errors.append(error.stack))
        page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
        page.goto(origin + entry)
        if entry == '/':
            page.wait_for_selector("#ios-root:not([inert])",state="attached",timeout=5000)
            page.locator('#pdfInput').set_input_files('fictional.pdf')
            expect(page.locator('#status')).to_contain_text('31 calendar days')
            page.reload()
            expect(page.locator('body')).to_contain_text('MH144')
            print('PASS PDF, roster and reload')
            page.evaluate("document.querySelector('#cv-main-import').click()")
            png = page.evaluate("""async () => {
                const c=document.createElement('canvas'); c.width=1100; c.height=250;
                const g=c.getContext('2d'); g.fillStyle='white'; g.fillRect(0,0,1100,250);
                g.fillStyle='black'; g.font='bold 44px sans-serif';
                g.fillText('GROUND SCHOOL',40,80);
                g.fillText('01 JAN 2030   PERFORMANCE   09:00  12:00',40,165);
                return [...new Uint8Array(await (await new Promise(r=>c.toBlob(r))).arrayBuffer())];
            }""")
            page.locator('#cv-training-photo').set_input_files(
                {'name':'fiction.png','mimeType':'image/png','buffer':bytes(png)})
            page.locator('#cv-training-process').click()
            expect(page.locator('[data-file-text]')).to_have_value(re.compile('GROUND SCHOOL.*PERFORMANCE', re.S),timeout=30000)
            print('PASS screenshot OCR')
            page.evaluate("mountCrewViewQuickCalc(document.body.appendChild(document.createElement('div')))")
        expect(page.locator('#airportDataStatus')).to_contain_text('ready')
        print(entry,page.locator('#airportDataStatus').text_content())
        for field, value in [('depAirport','NZQN'),('arrAirport','KUL'),('dutyDate','2030-01-01'),
                             ('sectors','2'),('aircraft','737'),('acc','yes'),('report','08:00')]:
            page.locator('#'+field).evaluate("""(e,v)=>{
                e.value=v;
                for(const event of ['input','change']) e.dispatchEvent(new Event(event,{bubbles:true}));
            }""",value)
        expect(page.locator('#depTz')).to_have_value('Pacific/Auckland')
        expect(page.locator('#arrTz')).to_have_value('Asia/Kuala_Lumpur')
        result = page.locator('#fdpOut').text_content()
        print('QuickCalc output',result)
        assert re.search(r'\d',result)
        if entry == '/':
            integrated = result
        else:
            assert result == integrated
        assert not errors, errors
        page.close()
    browser.close()
server.shutdown()
print('PASS both calculators and no external requests')
