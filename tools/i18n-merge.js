/* Voegt de woordenboeken per onderdeel samen tot i18n-en.js.
   node tools/i18n-merge.js <map met *.json>
   Dezelfde Nederlandse tekst met een andere Engelse vertaling wordt gemeld; de eerste blijft staan. */
const fs=require('fs'),path=require('path');
const dir=process.argv[2],out={exact:{},patterns:[]},seen={};
const files=fs.readdirSync(dir).filter(f=>/\.json$/.test(f)&&f!=='demo.json').sort();
let clash=0;
for(const f of files){
  const D=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
  for(const [k,v] of Object.entries(D.exact||{})){
    if(k in out.exact){if(out.exact[k]!==v){clash++;console.log('verschil',JSON.stringify(k),'|',seen[k],JSON.stringify(out.exact[k]),'|',f,JSON.stringify(v))}continue}
    out.exact[k]=v;seen[k]=f;
  }
  for(const p of D.patterns||[]){new RegExp(p[0],(p[1]||'').replace('g',''));if(!out.patterns.some(q=>q[0]===p[0]))out.patterns.push(p)}
}
const js='/* Engels woordenboek voor i18n.js. Gemaakt met tools/i18n-merge.js uit de woordenboeken per onderdeel;\n   aanvullen kan hier rechtstreeks (exact: Nederlandse tekst -> Engelse tekst). */\nwindow.DV_EN='+JSON.stringify(out,null,0).replace(/","/g,'",\n"')+';\n';
fs.writeFileSync(path.join(__dirname,'..','i18n-en.js'),js);
console.log(files.join(', '),'->',Object.keys(out.exact).length,'exact,',out.patterns.length,'patterns,',clash,'verschillen');
