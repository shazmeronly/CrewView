import {copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
rmSync('www', {recursive:true, force:true});
mkdirSync('www/pdf', {recursive:true});
for (const file of [
  'style.css','airport-timezones.js','quickcalc.html','quickcalc-native.js','smart-ftl.js',
  'crewview-mark-final.png','crewview-mark.svg','crewview-logo.svg','crewview-pdf-badge.jpg',
  'crewview-pdf-mark.jpg','apple-touch-icon.png','favicon-32.png','icon-192.png','icon-512.png',
  'manifest.webmanifest'
]) copyFileSync('../'+file, 'www/'+file);

const html = readFileSync('../index.html','utf8');
const registration = /<script>\s*if\("serviceWorker" in navigator\)\{[^<]*<\/script>/;
if (!registration.test(html)) throw Error('Review changed PWA registration');
writeFileSync('www/index.html', html.replace(registration,''));

const pdf = 'node_modules/pdfjs-dist/';
for (const file of ['pdf.min.mjs','pdf.worker.min.mjs'])
  copyFileSync(pdf+'build/'+file,'www/pdf/'+file);
copyFileSync(pdf+'LICENSE','www/pdf/LICENSE');
const version = JSON.parse(readFileSync(pdf+'package.json')).version;
const cdn = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/'+version+'/';
for (const file of ['app.js','training-mode.js']) {
  const source = readFileSync('../'+file,'utf8');
  if (source.split(cdn).length !== 3) throw Error('Review PDF.js imports in '+file);
  let output = source.replaceAll(cdn,"./pdf/");
  // The current interface has no fit button. Guard only its two label writes.
  if (file === "app.js" && !html.includes('id="fitBtn"')) {
    const label = '$("#fitBtn").textContent=';
    output = output.replaceAll(label, 'if ($("#fitBtn")) ' + label);
  }
  writeFileSync("www/"+file,output);
}
