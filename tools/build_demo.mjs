// Makes the demo songs that ship with the app by running the app's own chart importer on demo/charts.
// No song data is written by hand: to change a demo song, change the chart or fix the importer, then run
//
//   python3 tools/build.py src/jamsheet-src.html src/pages.json src/sounds.json public/index.html   (build with the importer you want)
//   node tools/build_demo.mjs        -> src/demo-songs.json + src/pages.json (chart page images)
//   python3 tools/build.py ...       (build again with the new demo songs)
//
// demo/demo.json lists the charts and the id each song keeps (so saved settings and show lists keep working).
// To ship the app with no demo songs, make demo/demo.json an empty list [] and run this.
import fs from 'node:fs';import path from 'node:path';import {importCharts} from './import_charts.mjs';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const list=JSON.parse(fs.readFileSync(path.join(root,'demo/demo.json'),'utf8'));
const files=list.flatMap(d=>d.files.map(f=>path.join(root,'demo/charts',f)));
const rows=files.length?await importCharts(files):[];
const songs=[],pages={};
for(const d of list){const r=rows.find(r=>r.files.some(f=>d.files.includes(f)));
  if(!r||r.state!=='ok')throw new Error('Could not import '+d.files.join(' + ')+': '+(r&&r.err));
  const s=r.song;s.id=d.id;delete s.user;s.bundled=1;s.src.at=0;
  if(r.pages&&r.pages.length){s.pdf=d.id;pages[d.id]=r.pages}
  if(r.mel){s.mel=r.mel;s.guideOn=r.mel.pdf||/PDF/.test(r.mel.part||'')?0:1}
  songs.push(s);console.log(d.id.padEnd(9),s.title,'·',s.style,'·',s.meter,'·',s.order.length,'bars played',r.warn.filter(w=>!/already in the library/.test(w)).map(w=>'\n   ⚠ '+w).join(''))}
fs.writeFileSync(path.join(root,'src/demo-songs.json'),JSON.stringify(songs));
fs.writeFileSync(path.join(root,'src/pages.json'),JSON.stringify(pages));
console.log('wrote src/demo-songs.json ('+songs.length+' songs) and src/pages.json');
