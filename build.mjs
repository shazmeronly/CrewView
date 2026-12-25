// Web only. The native app keeps its separate offline packaging workflow.
import { readFileSync as read, writeFileSync as write, mkdirSync, copyFileSync as copy } from 'node:fs'
import { createHash } from 'node:crypto'
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env
if (!/^https:\/\/[a-z]{20}\.supabase\.co\/?$/.test(url) || !/^sb_publishable_[\w-]+$/.test(key)) {
  throw Error('Set SUPABASE_URL and a Supabase publishable key in this environment.')
}
mkdirSync('dist', {recursive:true})
const assets = ['style.css?v=198','training-mode.js?v=19','quickcalc-native.js?v=2',
  'smart-ftl.js?v=6','quickcalc','airport-timezones.js','crewview-mark.svg','crewview-mark-final.png',
  'crewview-logo.svg','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png','favicon-32.png',
  'accounts.js','accounts.css','cloud.js']
for(const asset of assets) {
  const file = asset === 'quickcalc' ? 'quickcalc.html' : asset.split('?')[0]
  if(file==='training-mode.js')write('dist/'+file,read(file,'utf8').replaceAll('localStorage.','window.cvStore.'))
  else copy(file,'dist/'+file)
}
for(const file of ['pdf.min.mjs','pdf.worker.min.mjs']){
  copy('node_modules/pdfjs-dist/build/'+file,'dist/'+file)
  assets.push(file)
}
copy('node_modules/@supabase/supabase-js/dist/umd/supabase.js','dist/supabase.js')
write('dist/app.js',read('app.js','utf8').replaceAll('localStorage.','window.cvStore.').replaceAll('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.5.136/','./'))
const index = read('index.html','utf8')
  .replace('The file is processed inside your browser. It is not uploaded anywhere.', 'Files stay on your device. Signed-in accounts automatically back up parsed rosters and settings. Guest rosters stay in this browser.')
  .replace('</head>', '<meta name="referrer" content="no-referrer"><link rel="stylesheet" href="/accounts.css"><script src="/cloud.js"></script></head>')
  .replace('</body>', '<script defer src="/supabase.js"></script><script defer src="/accounts.js" data-url="'+url+'" data-key="'+key+'"></script></body>')
write('dist/index.html',index)
assets.push('app.js?v=216','supabase.js','')
const hash=createHash('sha256')
for(const path of assets)hash.update(read('dist/'+(path==='quickcalc'?'quickcalc.html':path.split('?')[0]||'index.html')))
write('dist/sw.js','const VERSION="'+hash.digest('hex').slice(0,16)+'", ASSETS='+JSON.stringify(assets.map(a=>'/'+a))+';\n'+read('web-worker.js','utf8'))
