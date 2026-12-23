import {execFileSync} from 'node:child_process';
import {readdirSync, readFileSync, existsSync} from 'node:fs';
import assert from 'node:assert/strict';

function run(args, cwd = '.') {
  execFileSync(process.execPath,args,{cwd,stdio:'inherit',
    env:{...process.env,CODEX_PRIMARY_RUNTIME_NODE_MODULES:process.cwd()+'/node_modules'}});
}
for (const file of readdirSync('../tests').filter(f=>f.endsWith('.cjs')))
  run(['tests/'+file],'..');
run(['../tests/pdf-source-validation.mjs','fictional.pdf']);
for (const file of readdirSync('www',{recursive:true}).filter(f=>/\.m?js$/.test(f)))
  run(['--check','www/'+file]);
const html = readFileSync('www/index.html','utf8');
assert(!html.includes('serviceWorker'));
for (const [,path] of html.matchAll(/(?:src|href)="([^"?]+)/g))
  assert(existsSync('www/'+path),path);
for (const file of ['app.js','training-mode.js']) {
  const code = readFileSync('www/'+file,'utf8');
  for (const name of ['pdf.min.mjs','pdf.worker.min.mjs'])
    assert(code.includes('./pdf/'+name) && existsSync('www/pdf/'+name));
}
const config = JSON.parse(readFileSync('capacitor.config.json'));
assert.deepEqual(config,{appId:'com.shazmeronly.crewview',appName:'CrewView',webDir:'www'});
const project = readFileSync('ios/App/App.xcodeproj/project.pbxproj','utf8');
for (const setting of ['PRODUCT_BUNDLE_IDENTIFIER = '+config.appId,'MARKETING_VERSION = 1.0.0'])
  assert.equal(project.split(setting+';').length,3);
console.log('PASS: mobile scripts, assets, local entry point and iOS identity');

import {createHash} from 'node:crypto';
const csv = readFileSync('www/data/airports.csv');
assert.equal(createHash('sha256').update(csv).digest('hex'),
  '023864ede0b7242459020303cda77631c5f6132b39925cede1915d0cf05b97c4');
assert.match(readFileSync('www/data/LICENSE','utf8'),/Mike Borsetti/);
for (const file of ['quickcalc.html','quickcalc-native.js']) {
  const source = readFileSync('../'+file,'utf8');
  const generated = readFileSync('www/'+file,'utf8');
  assert(generated.includes("fetch('./data/airports.csv'"));
  assert.equal(generated.replaceAll('world-20261207','world-v1')
    .replace('./data/airports.csv','https://raw.githubusercontent.com/mborsetti/airportsdata/main/airportsdata/airports.csv')
    .replace('reopen CrewView to retry.', 'reconnect once to load all worldwide airports.'),source);
}
for (const file of readdirSync('www').filter(f=>/\.(html|js|css)$/.test(f))) {
  const source = readFileSync('www/'+file,'utf8').replace('https://github.com/mborsetti/airportsdata','');
  assert.doesNotMatch(source,/https?:\/\//,file);
}
for (const file of ['eng.traineddata','worker.min.js','tesseract.min.js',
                    'tesseract-core-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js'])
  assert(readFileSync('www/ocr/'+file).length > 10000,file);
console.log('PASS: airport snapshot, attribution, QuickCalc equivalence, offline paths and OCR assets');
