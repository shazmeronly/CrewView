import {gunzipSync} from "node:zlib";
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

// The LSTM loaders embed their WASM. Expand English at build time so the
// WebView does not need to interpret Content-Encoding for a local .gz file.
mkdirSync('www/ocr');
const copy = (src, dest) => copyFileSync('node_modules/'+src, 'www/ocr/'+dest);
for (const script of ['tesseract.min.js','worker.min.js']) {
  for (const name of [script, script+'.LICENSE.txt']) copy('tesseract.js/dist/'+name,name);
}
for (const name of ['tesseract-core-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js'])
  copy('tesseract.js-core/'+name,name);
copy('tesseract.js/LICENSE.md','LICENSE.md');
copy('tesseract.js-core/LICENSE','CORE-LICENSE');
writeFileSync('www/ocr/eng.traineddata',gunzipSync(readFileSync(
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz')));
function replaceOnce(file, before, after) {
  const path = 'www/'+file;
  const source = readFileSync(path,'utf8');
  if (source.split(before).length !== 2) throw Error('Review changed dependency in '+file);
  writeFileSync(path,source.replace(before,()=>after));
}
replaceOnce('training-mode.js','https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js','./ocr/tesseract.min.js');
replaceOnce('training-mode.js','Tesseract.createWorker("eng",1,{logger:',
  'Tesseract.createWorker("eng",1,{workerPath:"./ocr/worker.min.js",workerBlobURL:false,corePath:"./ocr",langPath:"./ocr",gzip:false,cacheMethod:"none",logger:');

mkdirSync('www/data');
for (const file of ['airports.csv','LICENSE']) copyFileSync('data/'+file,'www/data/'+file);
for (const file of ['quickcalc-native.js','quickcalc.html']) {
  replaceOnce(file,'https://raw.githubusercontent.com/mborsetti/airportsdata/main/airportsdata/airports.csv','./data/airports.csv');
  const path = 'www/'+file;
  writeFileSync(path,readFileSync(path,'utf8').replaceAll('world-v1','world-20261207').replaceAll('reconnect once to load all worldwide airports.', 'reopen CrewView to retry.'));
}
