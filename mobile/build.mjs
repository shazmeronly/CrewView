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

// The website remains the source of truth. Load it only after native storage
// is ready; fall back to the browser store for the Linux regression suite.
for(const file of ['ios.mjs','store.mjs','ios.css']) copyFileSync('native/'+file,'www/'+file);
replaceOnce('index.html','</head>','<link rel="stylesheet" href="ios.css"></head>');
replaceOnce('index.html','<main>', '<main inert id="ios-root">');
replaceOnce('index.html','<header>',`<div hidden id="ios-warning" role="alert"></div>
<button id="ios-retry" hidden>Retry</button>
<dialog id="ios-panel" aria-label="CrewView data">
<h2>CrewView data</h2>
<p>Backups include personal roster details, training, duty records and settings. Save the unencrypted JSON file somewhere private. Restore only your own trusted backups.</p>
<button class="btn primary" id="ios-backup">Share backup</button>
<button class="btn secondary" id="ios-restore">Restore from Files</button>
<button class="btn" id="ios-erase">Delete all local data</button>
<button class="btn secondary" id="ios-close">Done</button></dialog>
<header>`);
replaceOnce('index.html','<div class="header-actions">','<div class="header-actions"><button hidden id="ios-data" aria-label="Manage CrewView data">Data</button>');
const scripts=html.match(/<script type="module" src="app.js[^]*?smart-ftl.js[^<]*<\/script>/)[0];
replaceOnce('index.html',scripts,'<script type="module" src="ios.mjs"></script>');
replaceOnce('index.html','The file is processed inside your browser. It is not uploaded anywhere.',
  'Choose a PDF from Files or iCloud Drive. CrewView reads it on this device.');
replaceOnce('index.html','Tap “Save PDF”. In the iPhone preview, use Share and choose “Save to Files”.',
  'Tap “Export PDF”, then choose Save to Files, AirDrop or another share option.');
replaceOnce('training-mode.js','Screenshots are read in your browser; OCR downloads its engine and language data on first use.',
  'CrewView reads screenshots offline on this device.');
replaceOnce('training-mode.js','Keep this tab open','Keep CrewView open');
replaceOnce('app.js','let shared=false;', 'if(window.crewSharePDF){ await window.crewSharePDF(blob); return; }\n    let shared=false;');
for(const file of ['index.html','training-mode.js','app.js']) {
  const path='www/'+file;
  const source=readFileSync(path,'utf8')
    .replaceAll('uploaded PDF','imported PDF').replaceAll('uploaded roster','imported roster')
    .replace('Upload your current','Import your current').replace('Upload Roster','Import Roster')
    .replace('Upload roster','Import roster').replace('Upload Photos','Choose Photos')
    .replace('Upload PDF','Choose PDF').replace('upload more','add more').replace('PDF upload','PDF import');
  writeFileSync(path,source);
}
for (const file of ['quickcalc-native.js','quickcalc.html']) {
  replaceOnce(file,'Worldwide airport data loads when online and is saved for later offline use.',
    'Worldwide airport data is included with CrewView.');
  replaceOnce(file,'Copy unavailable; use your browser sharing options.',
    'Copy unavailable. Select the text and tap Copy.');
}

// Scope the storage adapter to each script; keep the shared functions intact.
writeFileSync('www/app.js','const localStorage=window.crewStore;\n'+readFileSync('www/app.js','utf8'));
replaceOnce('training-mode.js','"use strict";','"use strict";\nconst localStorage=window.crewStore;');
