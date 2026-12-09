/* Test het Engelse woordenboek buiten de browser.
   node tools/i18n-test.js <woordenboek.json of i18n-en.js> "tekst 1" "tekst 2" ...
   Zonder teksten: leest regels van stdin. Toont per tekst de vertaling, of "-- (blijft)" als er niets verandert. */
const fs=require('fs'),path=require('path');
new Function(fs.readFileSync(path.join(__dirname,'..','i18n.js'),'utf8'))();
const f=process.argv[2];
let D;
if(/\.json$/.test(f))D=JSON.parse(fs.readFileSync(f,'utf8'));
else{globalThis.window=globalThis;new Function(fs.readFileSync(f,'utf8'))();D=globalThis.DV_EN}
const tr=globalThis.DV_I18N_MAKE(D);
const run=s=>{const r=tr(s);console.log(JSON.stringify(s)+'\n   => '+(r==null?'-- (blijft)':JSON.stringify(r)))};
const args=process.argv.slice(3);
if(args.length)args.forEach(run);
else fs.readFileSync(0,'utf8').split('\n').filter(Boolean).forEach(run);
