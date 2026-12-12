// Runs the app's own chart importer (Song library ▸ Import charts) on chart files, headless.
// Nothing about a song is written by hand: whatever the importer reads from the chart is what you get.
//
//   node tools/import_charts.mjs <out.json> <chart files...>
//
// Uses the built site in public/ (build it first). Output: {rows:[{files,song,mel,warn,style,pages}]}
// tools/build_demo.mjs uses this to make the bundled demo songs; it is also the regression test for the importer.
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const {chromium}=require('playwright');
export async function importCharts(files,{root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../public'),pages=true}={}){
  const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.wasm':'application/wasm','.css':'text/css','.png':'image/png'};
  const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(root,p);
    if(!f.startsWith(root)||!fs.existsSync(f)){r.writeHead(404);r.end();return}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
  await new Promise(res=>srv.listen(0,'127.0.0.1',res));const port=srv.address().port;
  const br=await chromium.launch();const pg=await br.newPage();const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
  try{
    await pg.goto('http://127.0.0.1:'+port+'/index.html');await pg.waitForFunction(()=>typeof ciImportFiles==='function'&&document.getElementById('ciFile'));
    // (file paths with Hebrew names are dropped by setInputFiles: pass the bytes)
    await pg.setInputFiles('#ciFile',files.map(f=>({name:path.basename(f),mimeType:/\.pdf$/i.test(f)?'application/pdf':'application/xml',buffer:fs.readFileSync(f)})));
    await pg.waitForFunction(()=>CI_ROWS.length&&CI_ROWS.every(r=>r.state==='ok'||r.state==='err'),null,{timeout:180000});
    const rows=await pg.evaluate(keep=>CI_ROWS.map(r=>({files:[r.g.pdf&&r.g.pdf.name,r.g.xml&&r.g.xml.name].filter(Boolean),state:r.state,err:r.err||null,
      song:r.song||null,mel:r.mel||null,warn:r.warn||[],style:r.style||null,pages:keep?r.pages||null:null})),pages);
    if(errs.length)console.warn('page errors:',errs);return rows}
  finally{await br.close();srv.close()}}
if(process.argv[1]===new URL(import.meta.url).pathname){const [out,...files]=process.argv.slice(2);
  const rows=await importCharts(files,{pages:false});fs.writeFileSync(out,JSON.stringify({rows},null,1));
  rows.forEach(r=>console.log(r.state,r.files.join(' + '),r.song?r.song.title+' · '+r.song.style+' · '+r.song.meter+' · '+r.song.order.length+' bars played':r.err,r.warn.length?'\n   ⚠ '+r.warn.join('\n   ⚠ '):''))}
