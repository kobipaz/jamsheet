// ================= Chart import: MusicXML / .mxl / PDF  ->  full song =================
// Both readers produce the same measure list (IR); ciBuild() turns it into a song:
// bars + chords with beat positions, sections, repeats/voltas/D.S./D.C./Coda unrolled into
// play order, fermatas, tempo, key, meter, count-in, guide melody and a suggested style.
// IR measure: {len, full (quarters), ts:{n,d,g}, chords:[{c,q}], reh, names[], segno, coda, tocoda, ds, dc, fine
//   ('s' = at the start of the bar, 'e' = at the end), ferm, repL, repR, times, endStart:[nums], endStop, barL, barR,
//   key:{f,mode}, tempo, rit, notes:[{q,d,m}], pickup}
const CI_SEC_RX=/^(pre[- ]?intro|intro|outro|coda|interlude|verse|chorus|refrain|bridge|pre[- ]?chorus|solo|ending|vamp|tag|break|instrumental|pickup|פתיחה|בית|פזמון|מעבר|סיום|קודה|גשר|אינטרו)\b/i;
const CI_KIND={major:'',minor:'m',augmented:'aug',diminished:'dim',dominant:'7','major-seventh':'maj7','minor-seventh':'m7','diminished-seventh':'dim7',
  'augmented-seventh':'aug7','half-diminished':'m7b5','major-minor':'m(maj7)','major-sixth':'6','minor-sixth':'m6','dominant-ninth':'9','major-ninth':'maj9',
  'minor-ninth':'m9','dominant-11th':'11','major-11th':'maj11','minor-11th':'m11','dominant-13th':'13','major-13th':'maj13','minor-13th':'m13',
  'suspended-second':'sus2','suspended-fourth':'sus4',power:'5',pedal:'',Neapolitan:'',Italian:'7',French:'7',German:'7',Tristan:'7'};
const ciAcc=a=>a>=2?'##':a===1?'#':a===-1?'b':a<=-2?'bb':'';
const ciPc=s=>{const m=String(s).match(/^([A-G])(#|b)?/);if(!m)return null;return(({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0)+12)%12};
const CI_NM=['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
function ciTrRoot(n,t){if(!t)return n;const p=ciPc(n);if(p==null)return n;return CI_NM[(p+t+120)%12]}
function ciTrChord(c,t){if(!t||!c)return c;return c.replace(/^([A-G][#b]?)/,m=>ciTrRoot(m,t)).replace(/\/([A-G][#b]?)$/,(m,x)=>'/'+ciTrRoot(x,t))}

// ---------- MusicXML ----------
async function ciReadXml(file){const u8=new Uint8Array(await file.arrayBuffer());return u8[0]===0x50&&u8[1]===0x4b?await unzipFirstXml(u8):new TextDecoder().decode(u8)}
function ciHarmony(h){const T=(el,s)=>{const x=el.querySelector(s);return x?x.textContent.trim():''};
  const rs=T(h,'root root-step');if(!rs)return null;const root=rs+ciAcc(+T(h,'root root-alter')||0);
  const kEl=h.querySelector('kind'),kind=kEl?kEl.textContent.trim():'major';if(kind==='none')return null;
  let q=kind in CI_KIND?CI_KIND[kind]:(kEl&&kEl.getAttribute('text')||'');
  const alts=[];h.querySelectorAll('degree').forEach(d=>{const v=+T(d,'degree-value'),a=+T(d,'degree-alter')||0,ty=T(d,'degree-type');
    if(ty==='subtract')return;if(kind==='half-diminished'&&v===5&&a===-1)return;
    if(ty==='add'){if(!q||q==='m')q+='add'+(a?ciAcc(a):'')+v;else alts.push(ciAcc(a)+v)}else if(ty==='alter')alts.push(ciAcc(a)+v)});
  if(alts.length)q+='('+alts.join(',')+')';
  const bs=T(h,'bass bass-step');return root+q+(bs?'/'+bs+ciAcc(+T(h,'bass bass-alter')||0):'')}
function ciParseXml(txt,fname){const doc=new DOMParser().parseFromString(txt,'application/xml');if(doc.querySelector('parsererror'))throw new Error('This file is not valid MusicXML');
  if(doc.querySelector('score-timewise'))throw new Error('Timewise MusicXML is not supported: export as partwise (the normal setting)');
  const parts=[...doc.querySelectorAll('part')];if(!parts.length)throw new Error('No music found in the file');
  const names={};doc.querySelectorAll('score-part').forEach(sp=>{names[sp.id]=((sp.querySelector('part-name')||{}).textContent||sp.id).trim()});
  const nHarm=pt=>pt.querySelectorAll('harmony').length;
  const chPart=parts.slice().sort((a,b)=>nHarm(b)-nHarm(a))[0];
  const melPart=parts.find(pt=>/voice|vocal|melod|lead|sing|soprano|שירה|מלודיה|קול/i.test(names[pt.id]||''))||(nHarm(chPart)?chPart:parts[0]);
  const T=(el,s)=>{const x=el.querySelector(s);return x?x.textContent.trim():''};
  let title=T(doc,'work work-title')||T(doc,'movement-title');if(/^(flow|untitled|score)\s*\d*$/i.test(title))title='';
  if(!title){const cr=[...doc.querySelectorAll('credit')].filter(c=>(c.querySelector('credit-type')||{}).textContent==='title').map(c=>T(c,'credit-words'));title=cr[0]||''}
  if(!title)title=fname.replace(/\.(mxl|musicxml|xml)$/i,'');
  const M=[];const RG=[],MR=[];const read=(part,isCh,isMel)=>{let div=1,ts={n:4,d:4,g:''},trans=0,lastNote=null,v1=null;
    part.querySelectorAll(':scope>measure').forEach((m,i)=>{const x=M[i]||(M[i]={chords:[],names:[],words:[],notes:[],endStart:null});let pos=0,maxPos=0,lastStart=0;
      const posOf=el=>{const o=el.querySelector(':scope>offset');return pos+(o?+o.textContent:0)};
      const at=p=>(p<=0.001?'s':'e');
      [...m.children].forEach(el=>{const tg=el.tagName;
        if(tg==='attributes'){if(el.querySelector('divisions'))div=+T(el,'divisions')||1;
          const t=el.querySelector('time');if(t&&T(t,'beats')){const bs=T(t,'beats'),bt=+T(t,'beat-type')||4;const g=bs.includes('+')?bs:'';ts={n:g?g.split('+').reduce((a,b)=>a+ +b,0):+bs,d:bt,g};if(isCh)x.ts=ts}
          if(el.querySelector('transpose'))trans=(+T(el,'transpose chromatic')||0)+12*(+T(el,'transpose octave-change')||0);
          const k=el.querySelector('key');if(k&&isCh&&k.querySelector('fifths'))x.key={f:+T(k,'fifths'),mode:T(k,'mode')};
          if(isCh)x.trans=trans;
          // slash regions (measure-style): use-stems="no" = plain slashes (style comping), "yes" = rhythm slashes (band hits)
          if(isCh)el.querySelectorAll('measure-style slash, measure-style beat-slash').forEach(sv=>RG.push({i,q:pos/div,on:sv.getAttribute('type')!=='stop',stems:sv.getAttribute('use-stems')==='yes'}));
          if(isCh)el.querySelectorAll('measure-style measure-repeat, measure-style beat-repeat').forEach(mr=>MR.push({i,on:mr.getAttribute('type')!=='stop',n:Math.max(1,+mr.textContent||1)}))}
        else if(tg==='backup'){pos-=+T(el,'duration')||0}
        else if(tg==='forward'){pos+=+T(el,'duration')||0;maxPos=Math.max(maxPos,pos)}
        else if(tg==='note'){if(el.querySelector('grace'))return;const d=+T(el,'duration')||0,isChord=!!el.querySelector('chord');const st=isChord?lastStart:pos;
          if(isCh&&el.querySelector('notations fermata'))x.ferm=1;
          if(isMel&&!isChord&&!el.querySelector('cue')){const voice=T(el,'voice')||'1';if(v1==null)v1=voice;const staff=T(el,'staff')||'1';
            if(voice===v1&&staff==='1'){const pt=/slash|diamond/.test(T(el,'notehead'))?null:el.querySelector('pitch');
              if(pt){const midi=12*((+T(pt,'octave'))+1)+({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[T(pt,'step')]+(+T(pt,'alter')||0)+trans;
                const ties=[...el.querySelectorAll(':scope>tie')].map(t=>t.getAttribute('type'));
                if(ties.includes('stop')&&lastNote&&lastNote.m===midi){lastNote.d+=d/div}else{const n={q:st/div,d:d/div,m:midi};x.notes.push(n);lastNote=n}}
              else lastNote=null}}
          // the chart's own notes: written lines, rhythm slashes (accents = band hits) and long slashes (held chords)
          if(isCh&&!el.querySelector('cue')&&(T(el,'staff')||'1')==='1'){const rest=el.querySelector('rest'),pt=el.querySelector('pitch'),nh=T(el,'notehead'),sl=/slash|diamond/.test(nh);
            const acc=!!el.querySelector('articulations accent, articulations strong-accent, notations arpeggiate');x.cn=x.cn||[];
            if(!rest){const midi=pt?12*((+T(pt,'octave'))+1)+({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[T(pt,'step')]+(+T(pt,'alter')||0)+trans:null;const ties=[...el.querySelectorAll(':scope>tie')].map(t=>t.getAttribute('type'));const lc=x.cn[x.cn.length-1];
              if(isChord&&lc){if(!sl&&midi!=null&&!lc.sl)lc.m.push(midi)}
              else if(!sl&&ties.includes('stop')&&lc&&!lc.sl&&lc.m.includes(midi)&&Math.abs(lc.q+lc.d-st/div)<.01)lc.d+=d/div;
              else if(sl&&ties.includes('stop')&&lc&&lc.sl&&Math.abs(lc.q+lc.d-st/div)<.01)lc.d+=d/div;
              else{const sm=T(el,'stem');x.cn.push({q:st/div,d:d/div,m:sl||midi==null?[]:[midi],sl,acc,v:T(el,'voice')||'1',hold:/diamond/.test(nh)||sl&&d/div>=2&&!/up|down/.test(sm),stem:sm==='none'?false:sm?true:null,nh:sl})}}}
          if(!isChord){lastStart=pos;pos+=d;maxPos=Math.max(maxPos,pos)}}
        else if(tg==='harmony'&&isCh){const c=ciHarmony(el);if(c)x.chords.push({c,q:posOf(el)/div})}
        else if(tg==='direction'||tg==='sound'){if(!isCh)return;const p=posOf(el),w=at(p);
          const snd=tg==='sound'?el:el.querySelector(':scope>sound');
          if(tg==='direction')el.querySelectorAll('direction-type').forEach(dt=>{
            const r=dt.querySelector('rehearsal');if(r&&r.textContent.trim())x.reh=x.reh||r.textContent.trim();
            if(dt.querySelector('segno'))x.segnoSign=1;if(dt.querySelector('coda'))x.codaSign=Object.assign(x.codaSign||{},{[w]:1});
            dt.querySelectorAll('words').forEach(wd=>{const t=wd.textContent.trim();if(t)x.words.push({t,w})});
            const mt=dt.querySelector('metronome per-minute');if(mt&&!x.tempo&&+mt.textContent)x.tempo=+mt.textContent});
          if(snd){const A=a=>snd.getAttribute(a);if(A('tempo')&&+A('tempo')>20)x.tempo=Math.round(+A('tempo'));if(A('segno'))x.segno=1;if(A('coda'))x.coda=1;
            if(A('tocoda'))x.tocoda=w;if(A('dalsegno'))x.ds=w;if(A('dacapo')==='yes')x.dc=w;if(A('fine'))x.fine=w}}
        else if(tg==='barline'&&isCh){const loc=el.getAttribute('location')||'right',bs=T(el,'bar-style');if(loc==='left')x.barL=bs;else if(loc==='right')x.barR=bs;
          const rp=el.querySelector('repeat');if(rp){if(rp.getAttribute('direction')==='forward')x.repL=1;else{x.repR=1;const tm=+rp.getAttribute('times');if(tm>2)x.times=tm}}
          const en=el.querySelector('ending');if(en){const ty=en.getAttribute('type');if(ty==='start')x.endStart=(en.getAttribute('number')||'1').split(/[,\s]+/).filter(Boolean).map(Number);else x.endStop=1}
          if(el.querySelector('fermata'))x.ferm=1;if(el.querySelector('segno'))x.segnoSign=1;if(el.querySelector('coda'))x.codaSign={s:1}}});
      if(isCh){x.full=ts.n*4/ts.d;x.len=Math.max(maxPos/div,0)||x.full;x.ts=x.ts||ts;x.imp=m.getAttribute('implicit')==='yes'}})};
  read(chPart,true,melPart===chPart);if(melPart!==chPart)read(melPart,false,true);
  // inside a slash region every note is a slash: plain region = nothing written (the band comps the style), rhythm region = rhythm slashes
  const rgAt=(i,q)=>{let r=null;for(const g of RG){if(g.i<i||g.i===i&&g.q<=q+.001)r=g.on?g:null;else break}return r};
  if(RG.length)M.forEach((x,i)=>{const inR=c=>rgAt(i,c.q);if(x.cn)x.cn=x.cn.flatMap(c=>{const r=inR(c);if(!r)return[c];if(!r.stems)return[];return c.m.length||c.sl?[Object.assign({},c,{m:[],sl:true,stem:true,nh:true,hold:false})]:[]});
    if(melPart===chPart)x.notes=x.notes.filter(n=>!inR(n));if(rgAt(i,0)&&!rgAt(i,0).stems||(RG.some(g=>g.i===i&&g.on&&!g.stems)))x.slR=1});
  // measure repeat signs (simile): the bar plays what the bar(s) before it play
  if(MR.length){let cur=null;M.forEach((x,i)=>{const g=MR.filter(r=>r.i===i).pop();if(g)cur=g.on?g:null;if(cur&&i>=cur.n){const src=M[i-cur.n];x.cn=(src.cn||[]).map(c=>Object.assign({},c));if(melPart===chPart)x.notes=src.notes.map(n=>Object.assign({},n));if(src.slR)x.slR=1}})}
  // a chart with slashes: its pitched notes are written lines for the band, not the sung melody
  const hasSlash=RG.length>0||M.some(x=>(x.cn||[]).some(c=>c.sl));
  // two voices on the staff (stems up + stems down): the melodic instrument plays both lines
  M.forEach(x=>{const cn=x.cn||[];delete x.cn;if(!hasSlash&&melPart===chPart)return;const wn=cn.filter(c=>c.m.length),sl=cn.filter(c=>c.sl);if(wn.length)x.wn=wn;if(sl.length)x.sl=sl;if(melPart===chPart&&hasSlash)x.notes=[]});
  M.forEach((x,i)=>{
    x.words.forEach(({t,w})=>{const s=t.replace(/\s+/g,' ');
      if(/^(d\.?\s?s\.?|dal\s+segno)/i.test(s)){if(!x.ds)x.ds=w}
      else if(/^(d\.?\s?c\.?|da\s+capo)/i.test(s)){if(!x.dc)x.dc=w}
      else if(/^to\s+coda|^al\s+coda/i.test(s)){if(!x.tocoda)x.tocoda=w}
      else if(/^fine\.?$/i.test(s)){if(!x.fine)x.fine='e'}
      else if(/^(rit|rall|riten)/i.test(s))x.rit=1
      else if(/rubato|ad\s*lib|colla\s+voce|freely/i.test(s))x.rubato=1
      else if(CI_SEC_RX.test(s)&&s.length<=24)x.names.push(s.replace(/[:.]$/,''))});
    if(x.segnoSign)x.segno=1;
    if(x.codaSign&&!x.coda){if(x.tocoda||x.words.some(w=>/to\s+coda/i.test(w.t))){if(!x.tocoda)x.tocoda=x.codaSign.e?'e':'s'}else x.coda=1}
    if(x.imp&&i===0&&x.len<x.full-0.01)x.pickup=1;
    if(x.trans){const t=((x.trans%12)+12)%12;if(t)x.chords.forEach(c=>c.c=ciTrChord(c.c,t));if(x.key)x.key.f=x.key.f}});
  // transposing instrument: key in concert pitch
  const tr0=M[0]&&M[0].trans?((M[0].trans%12)+12)%12:0;
  const t1=M.map(x=>x.words.map(w=>w.t)).flat();
  return{title,measures:M,kind:'musicxml',styleText:[...(M[0]?M[0].words.map(w=>w.t):[]),...(M[1]?M[1].words.map(w=>w.t):[])].join(' '),allText:t1.join(' '),
    melPart:names[melPart.id]||'',keyTrans:tr0,hasMel:M.some(x=>x.notes.length)}}

// ---------- shared: play order ----------
function ciUnroll(M){const N=M.length,order=[];const warn=[];
  const E={};for(let i=0;i<N;i++)if(M[i].endStart){let j=i;while(j<N-1&&!M[j].endStop&&!(j>i&&M[j+1]&&M[j+1].endStart)&&!M[j].repR&&!(j>i&&(M[j].barR==='light-light'||M[j].barR==='light-heavy')))j++;E[i]={nums:M[i].endStart,last:j}}
  {const ks=Object.keys(E).map(Number).sort((a,b)=>a-b);let g=[];const flush=()=>{const mx=Math.max(...g.map(k=>Math.max(...E[k].nums)));g.forEach(k=>{E[k].max=mx;E[k].grp=g.slice()});g=[]};
    ks.forEach(k=>{if(g.length&&E[g[g.length-1]].last+1!==k)flush();g.push(k)});if(g.length)flush()}
  if(globalThis.CI_DBG)console.log('E',JSON.stringify(E));Object.keys(E).map(Number).forEach(k=>{const e=E[k];if(e.grp.length>1&&k!==e.grp[e.grp.length-1]&&!M[e.last].repR){M[e.last].repR=1;M[e.last]._addedRep=1;warn.push('Added a missing repeat sign at the end of bar '+(e.last+1))}});
  const segno=M.findIndex(m=>m.segno);const codaAfter=i=>{for(let j=i+1;j<N;j++)if(M[j].coda)return j;return -1};
  let i=0,pass=1,repStart=0,jumped=false,dsUsed=false,dcUsed=false,back=false,guard=0;
  const jumpBack=(to)=>{jumped=true;i=to;back=false};
  while(i<N&&guard++<4000){const m=M[i];
    if(m.repL&&!back&&!jumped){repStart=i;pass=1}back=false;
    if(jumped&&m.tocoda==='s'){const c=codaAfter(i);if(c>=0){i=c;jumped=false;pass=1;repStart=c;continue}}
    if(E[i]){const e=E[i],play=jumped?e.nums.includes(e.max):e.nums.includes(pass)||(pass>e.max&&e.nums.includes(e.max));if(!play){i=e.last+1;continue}}
    if(!dsUsed&&m.ds==='s'&&segno>=0&&i>0){dsUsed=true;jumpBack(segno);continue}
    if(!dcUsed&&m.dc==='s'&&i>0){dcUsed=true;jumpBack(0);continue}
    if(jumped&&m.fine==='s')break;
    order.push(i);
    if(jumped&&m.fine==='e')break;
    if(jumped&&m.tocoda==='e'){const c=codaAfter(i);if(c>=0){i=c;jumped=false;pass=1;repStart=c;continue}}
    const eHere=Object.values(E).find(e=>e.last===i);
    if(m.repR&&!jumped){const grpMax=eHere?eHere.max:0,times=m.times||(grpMax>1?grpMax:2);if(pass<times){pass++;i=repStart;back=true;continue}pass=1;repStart=i+1}
    else if(eHere&&(jumped||eHere.nums.includes(eHere.max))){pass=1;repStart=i+1}
    if(!dsUsed&&m.ds==='e'&&segno>=0){dsUsed=true;jumpBack(segno);continue}
    if(!dsUsed&&m.ds&&segno<0){dsUsed=true;warn.push('D.S. found but no segno sign: played straight on')}
    if(!dcUsed&&m.dc==='e'){dcUsed=true;jumpBack(0);continue}
    i++}
  if(guard>=4000)warn.push('The repeat structure could not be followed to the end');
  return{order,warn}}

// ---------- shared: style suggestion ----------
const CI_ALIAS=[[/valse|vals|walz|waltz|ואלס/i,'waltz'],[/milonga/i,'milonga'],[/tango/i,'tango'],[/bossa/i,'bossa'],[/samba/i,'samba'],[/swing|jazz/i,'swing'],
  [/aptalik/i,'3+2+2+2'],[/karsilam|קרשילמה/i,'karsilam'],[/maqsum|maksum|מקסום/i,'maqsum'],[/ciftetel|tsiftetel|chiftetel/i,'ciftetelli'],[/rumba|flamenc/i,'rumba'],[/hora\b|הורה/i,'hora'],[/sirba|sârba/i,'sirba'],
  [/bolero/i,'bolero'],[/cha.?cha/i,'cha'],[/salsa|montuno/i,'salsa'],[/reggae/i,'reggae'],[/funk/i,'funk'],[/half.?time/i,'half'],[/shuffle/i,'shuffle'],[/ballad|בלדה/i,'ballad'],
  [/rock|רוק/i,'rock'],[/pop|פופ/i,'pop'],[/march|מארש/i,'march'],[/polka|פולקה/i,'polka'],[/freylekh|frailach|klezmer|קלייזמר/i,'freylekhs'],[/hasapik|syrto|sirto/i,'syrtos'],[/zeibek/i,'zeibekiko'],
  [/latin/i,'latin'],[/beguine/i,'beguine'],[/calypso/i,'calypso'],[/country/i,'country'],[/folk|עממי/i,'folk'],[/mizrahi|מזרחי/i,'maqsum']];
function ciSuggestStyle(meter,group,text){text=(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'');const st=Object.entries(STYLES);let cand=st.filter(([k,v])=>v.meter===meter);
  if(group){const g=cand.filter(([k,v])=>v.group===group);if(g.length)cand=g}
  if(!cand.length)return{id:null,why:'no style in '+meter};
  const T=(text||'').toLowerCase();let best=null,bs=0;
  cand.forEach(([k,v])=>{let s=0;const hay=(k+' '+v.name+' '+(v.genre||'')+' '+(v.desc||'')).toLowerCase(),nm=(k+' '+v.name).toLowerCase(),hw=new Set(hay.split(/[^a-z0-9\u0590-\u05ff]+/));
    CI_ALIAS.forEach(([rx,w])=>{if(rx.test(T)){if(nm.includes(w))s+=(w.includes('+')?7:5);else if(hay.includes(w))s+=2}});
    T.split(/[^a-z֐-׿0-9]+/).filter(w=>w.length>=4).forEach(w=>{if(hw.has(w))s+=2});
    if(s>bs){bs=s;best=k}});
  if(best)return{id:best,why:'from “'+text.trim().slice(0,40)+'”'};
  if(/[\u0590-\u05ff]/.test(text)&&meter==='4/4'&&STYLES.israfolk)return{id:'israfolk',why:'Hebrew song: Israeli folk strum, please check',guess:true};
  const pref={'4/4':/pop|rock/i,'3/4':/waltz/i,'2/4':/polka|march|hora|folk/i,'6/8':/6\/8|ballad|folk/i};
  const p=cand.find(([k,v])=>pref[meter]&&pref[meter].test(v.name+' '+(v.genre||'')))||cand[0];
  return{id:p[0],why:'default for '+meter+(group?' ('+group+')':''),guess:true}}

// ---------- shared: IR -> song ----------
function ciKey(M){const k=(M.find(x=>x.key)||{}).key;const chs=M.flatMap(x=>x.chords.map(c=>c.c));const first=chs[0],last=chs[chs.length-1];
  const isMin=c=>c&&/^[A-G][#b]?m(?!aj)/.test(c);
  if(k){const maj=((k.f*7)%12+12)%12,rel=(maj+9)%12;if(k.mode==='minor')return{ton:rel,minor:true};if(k.mode==='major')return{ton:maj,minor:false};
    const lr=ciPc(last||''),fr=ciPc(first||'');
    if(lr===rel&&isMin(last))return{ton:rel,minor:true};if(lr===maj&&!isMin(last))return{ton:maj,minor:false};
    const kc=M.findIndex((x,i)=>i>0&&x.key&&x.key.f!==k.f),c1=(kc>0?M.slice(0,kc):M).flatMap(x=>x.chords.map(c=>c.c)); // chords in the first key only
    const nRel=c1.filter(c=>ciPc(c)===rel&&isMin(c)).length,nMaj=c1.filter(c=>ciPc(c)===maj&&!isMin(c)).length;if(nRel>nMaj*1.3)return{ton:rel,minor:true};if(nMaj>nRel*1.3)return{ton:maj,minor:false};
    if(fr===rel&&isMin(first))return{ton:rel,minor:true};return{ton:maj,minor:false}}
  if(last)return{ton:ciPc(last),minor:isMin(last)};return{ton:0,minor:false}}
// major or minor for a key signature, from the chords of these bars: the relative minor's tonic chord vs the major tonic chord (count, then the last chord)
function ciModeOf(M,maj,dflt){const rel=(maj+9)%12,isMin=c=>/^[A-G][#b]?m(?!aj)/.test(c),chs=M.flatMap(x=>x.chords.map(c=>c.c)).filter(c=>c[0]!=='/');
  const nR=chs.filter(c=>ciPc(c)===rel&&isMin(c)).length,nM=chs.filter(c=>ciPc(c)===maj&&!isMin(c)).length;if(nR>nM)return true;if(nM>nR)return false;
  const l=chs[chs.length-1];if(l&&ciPc(l)===rel&&isMin(l))return true;if(l&&ciPc(l)===maj&&!isMin(l))return false;return dflt}
function ciMeter(ts){let n=ts.n,d=ts.d,g=ts.g||'',note='';
  if(d===2&&n===2){return{meter:'4/4',g:'',note:'2/2 (cut time) read as 4/4',alla:true}}
  if(d===2){n*=2;d=4;note='cut time read as '+n+'/4'}
  if(d===16){note=n+'/16 read as '+n+'/8';d=8}
  return{meter:n+'/'+d,g,note}}
// what a bar of slashes asks for: 'comp' = slash notation (play the style on the chords), 'rhythm' = rhythm notation (hit the written rhythm), 'hold' = held chord only
function ciSlashMode(x){const S=(x.sl||[]).filter(e=>!e.hold);if(!S.length)return (x.sl||[]).length?'hold':null;
  if(S.some(e=>e.acc||e.stem===true)||x.slRest)return 'rhythm';
  const ts=x.ts||{n:4,d:4},beat=ts.d===8&&ts.n%3===0&&ts.n>3?1.5:4/ts.d,d0=S[0].d,even=S.every(e=>Math.abs(e.d-d0)<.01)&&[beat,1,4/ts.d].some(b=>Math.abs(d0-b)<.01);
  const cover=S.reduce((a,e)=>a+e.d,0)+(x.wn||[]).reduce((a,w)=>a+w.d,0)+(x.sl||[]).filter(e=>e.hold).reduce((a,e)=>a+e.d,0);
  if(S.every(e=>e.stem===false))return 'comp'; // stemless slashes = slash notation
  return even&&(cover>=(x.len||x.full)-.01||(x.wn||[]).length)?'comp':'rhythm'}
function ciBuild(ir,opt){opt=opt||{};const M=ir.measures.slice();const warn=[];if(!M.length)throw new Error('No bars found');
  if(M[0].pickup&&M.length>1)M[0].pickup=1;
  // the song's meter = the one most bars use; other bars keep their own meter (song.bm)
  const mkey=t=>{const m=ciMeter(t||{n:4,d:4,g:''});return m.meter+(m.g?'|'+m.g:'')};const cnt={};M.forEach(x=>{if(!x.pickup){const k=mkey(x.ts);cnt[k]=(cnt[k]||0)+1}});
  const k0=Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a])[0]||mkey(null);const ts0=(M.find(x=>!x.pickup&&mkey(x.ts)===k0)||M.find(x=>!x.pickup)||M[0]).ts||{n:4,d:4,g:''};const mt=ciMeter(ts0);if(mt.note)warn.push(mt.note);
  const bm={};M.forEach((x,i)=>{if(x.pickup&&i===0)return;const k=mkey(x.ts);if(k!==k0)bm[i+1]=k});
  const meter=mt.meter;const sugg=ciSuggestStyle(meter,mt.g,[ir.styleText,ir.title,opt.fname||''].join(' '));if(sugg.id&&!sugg.guess)sugg.why=ir.styleText&&ciSuggestStyle(meter,mt.g,ir.styleText).id===sugg.id?'from “'+ir.styleText.trim().slice(0,40)+'”':'from the title';
  if(!sugg.id)warn.push('No rhythm in '+meter+' yet: make one in the Rhythm library');
  const mi=meterInfo(meter,mt.g||(sugg.id&&STYLES[sugg.id]?STYLES[sugg.id].group:'')),mi0unit=mi.slots/(+meter.split('/')[0]*4/+meter.split('/')[1]); // grid steps per quarter
  const K=ciKey(M);
  // bars + chords
  const bars={};let prev='';
  M.forEach((x,i)=>{const n=i+1,shift=x.pickup?Math.max(0,x.full-x.len):0;const toks=[];let lastBeat=-1;let beats=mi.beats,unit=mi0unit;
    if(bm[n]){const[mm,g]=bm[n].split('|'),m2=meterInfo(mm,g||'');beats=m2.beats;unit=m2.slots/(+mm.split('/')[0]*4/+mm.split('/')[1])}
    x.chords.slice().sort((a,b)=>a.q-b.q).forEach(ch0=>{const ch=Object.assign({},ch0);if(ch.c[0]==='/'){const base=(toks.length?toks[toks.length-1].c:prev||'').split('/')[0];ch.c=base?base+ch.c:'';if(!ch.c)return}const sl=(ch.q+shift)*unit;let b=0,bd=1e9;beats.forEach((bs,k)=>{const dd=Math.abs(bs-sl);if(dd<bd-1e-6||Math.abs(dd-bd)<1e-6&&bs>sl){bd=dd;b=k}});
      if(b<=lastBeat){b=lastBeat+1;if(b>=beats.length){toks[toks.length-1].c=ch.c;return}} // two chords nearest the same beat: the later one takes the next beat (none is lost)
      toks.push({c:ch.c,b});lastBeat=b});
    for(let k=toks.length-1;k>0;k--)if(toks[k].c===toks[k-1].c)toks.splice(k,1);
    if(!toks.length){bars[n]=x.pickup?'':prev;return}
    if(toks[0].b>0&&prev){if(toks[0].c===prev)toks[0].b=0;else toks.unshift({c:prev,b:0})}
    bars[n]=toks.map((t,k)=>t.c+(k===0&&t.b===0?'':'@'+(t.b+1))).join(' ');if(toks.length===1&&toks[0].b>0)bars[n]=toks[0].c+'@'+(toks[0].b+1);
    prev=toks[toks.length-1].c});
  if(!Object.values(bars).some(Boolean))warn.push('No chord symbols found: the band plays only drums and bass on the key chord');
  if(!Object.values(bars).some(Boolean)){const kc=CI_NM[K.ton]+(K.minor?'m':'');for(const b in bars)bars[b]=kc}
  // order
  const U=ciUnroll(M);warn.push(...U.warn);const order=U.order.map(i=>i+1);
  // sections
  // when the chart names its parts (rehearsal marks / part names), a double bar or repeat sign without a name is a phrase inside the part, not a new part
  const named=M.some(x=>x.reh||x.names.length);
  const starts=[];M.forEach((x,i)=>{if(i===0){starts.push(i);return}const p=M[i-1];
    const inVoltaGroup=x.endStart&&p.endStart==null&&(p.repR||p.endStop)&&!x.reh&&!x.names.length;
    const dbl=/light-light|light-heavy|heavy-light|heavy-heavy/.test(p.barR||'')||/heavy-light|light-light/.test(x.barL||'');
    const keyCh=x.key&&p&&M.slice(0,i).reverse().find(y=>y.key)&&x.key.f!==M.slice(0,i).reverse().find(y=>y.key).key.f;
    if(x.reh||x.names.length||x.segno||x.coda||keyCh||((dbl||x.repL)&&!inVoltaGroup&&!named)||(p.pickup))starts.push(i)});
  // a volta group must not be cut in the middle
  const secs=[];starts.forEach((a,k)=>{const b=(starts[k+1]!=null?starts[k+1]:M.length)-1;secs.push({a,b})});
  const used=new Set();let letter=0;const LET='ABCDEFGHIJKLMNOPQRSTUVWXYZ';const anyReh=M.some(x=>x.reh);
  const uniq=n=>{let k=n,j=2;while(used.has(k))k=n+' '+(j++);used.add(k);return k};
  const out=[];
  secs.forEach((s,k)=>{const x=M[s.a];let nm=x.reh||(x.names[0]||'');
    if(x.pickup&&s.a===s.b)nm='Pickup';
    if(!nm&&x.coda)nm='Coda';
    if(!nm&&secs[k+1]&&/^intro/i.test(M[secs[k+1].a].reh||M[secs[k+1].a].names[0]||''))nm='Pre-intro'; // an unnamed opening before the Intro
    if(!nm&&k===(M[0].pickup?1:0)&&secs.length>1){const nx=secs[k+1]&&(M[secs[k+1].a].reh||M[secs[k+1].a].names[0]||'');if(!/intro/i.test(nx))nm='Intro'}
    if(!nm){while(LET[letter]&&(used.has(LET[letter])||M.some(y=>y.reh===LET[letter])))letter++;nm=LET[letter]||('Part '+(k+1))}
    nm=nm.replace(/^\w/,c=>c.toUpperCase());out.push({n:nm,a:s.a+1,b:s.b+1})});
  // merge an unnamed tiny first part into a following "Intro"
  if(out.length>1&&!M[0].reh&&!M[0].names.length&&!M[0].pickup&&/^intro/i.test(out[1].n)&&out[0].b-out[0].a<4){out[1].a=out[0].a;out.shift()}
  if(out.length>1&&/^Intro$/.test(out[0].n)&&out[1].n==='Intro'){out[1].a=out[0].a;out.shift()}
  used.clear();out.forEach(s=>s.n=uniq(s.n));
  // key per section
  let curF=null;const kf=(M.find(x=>x.key)||{}).key;const f0=kf?kf.f:null;
  out.forEach(s=>{for(let i=0;i<s.a;i++)if(M[i].key)curF=M[i].key;if(curF&&f0!=null&&curF.f!==f0){const maj=((curF.f*7)%12+12)%12;const minor=curF.mode?curF.mode==='minor':ciModeOf(M.slice(s.a-1,s.b),maj,K.minor);s.ton=minor?(maj+9)%12:maj;if(K.minor&&!minor)s.maj=true}});
  // marks for the chart
  const marks={};const add=(n,t)=>{marks[n]=marks[n]?marks[n]+' '+t:t};
  M.forEach((x,i)=>{const n=i+1;if(x.segno)add(n,'𝄋');if(x.coda)add(n,'⊕');if(x.repL)add(n,'‖:');if(x.endStart)add(n,x.endStart.join(',')+'.');
    if(x.tocoda)add(x.tocoda==='s'&&n>1?n-1:n,'⊕');if(x.repR)add(n,':‖'+(x.times>2?' x'+x.times:''));
    if(x.ds)add(x.ds==='s'&&n>1?n-1:n,'D.S.-al-Coda'.replace('-al-Coda',M.some(y=>y.fine)?'-al-Fine':M.some(y=>y.coda)?'-al-Coda':''));
    if(x.dc)add(x.dc==='s'&&n>1?n-1:n,M.some(y=>y.fine)?'D.C.-al-Fine':M.some(y=>y.coda)?'D.C.-al-Coda':'D.C.');if(x.fine)add(n,'Fine')});
  // rubato goes on until a tempo mark or a new part
  for(let i=1;i<M.length;i++){const x=M[i];if(M[i-1].rubato&&!x.rubato&&!x.tempo&&!x.reh&&!x.names.length)x.rubato=1}
  // fermatas, tempo
  // a fermata over a held chord in the middle of a bar that goes on with written notes (a pickup) is not held: the notes after it lead on in time
  const ferm=[...new Set(M.map((x,i)=>x.ferm&&!((x.sl||[]).some(e=>e.hold&&e.q+e.d<x.full-.01)&&(x.wn||[]).length)?i+1:0).filter(Boolean))];const last=order[order.length-1];
  let bpm=(M.find(x=>x.tempo)||{}).tempo||opt.bpm||0;if(!bpm){bpm=100;warn.push('No tempo marking: set to 100')}
  // a fast quarter in 4/4 (e.g. Samba ♩=165) is felt in 2: use the style's cut-time version when the library has one (style.cutOf / style.fastQ)
  if(sugg.id&&!mt.alla){const ct=Object.entries(STYLES).find(([k,v])=>v.cutOf===sugg.id&&v.meter===meter&&bpm>=(v.fastQ||150));if(ct){sugg.id=ct[0];sugg.why+=' · ♩='+bpm+': cut-time feel'}}
  const tempo=[];let cur=bpm;M.forEach((x,i)=>{if(i>0&&x.tempo&&x.tempo!==cur){tempo.push({a:i+1,b:i+1,from:x.tempo,to:x.tempo});cur=x.tempo}
    if(x.rit){const nx=M[i+1],re=x.ritEnd?M.indexOf(x.ritEnd):-1,b=re>i?re+1:nx&&!nx.tempo&&!nx.reh&&!nx.names.length?Math.min(M.length,i+2):i+1;const pv=tempo[tempo.length-1];
      if(pv&&pv.from!==pv.to&&pv.b>=i+1-1&&pv.a<i+1){pv.b=Math.max(pv.b,b)}else tempo.push({a:i+1,b,from:cur,to:Math.round(cur*.85)})}});
  // section defaults (same habits as the hand-made songs)
  const def={};out.forEach((s,k)=>{const intro=/intro|pickup/i.test(s.n),late=k>=out.length/2,lastS=k===out.length-1;const d=late?{back:'snare',cym:'ride'}:{back:'rim',cym:'hh'};
    if(intro)Object.assign(d,{feel:'light',fill:'pickup'});d.lead='off'; // the melodic instrument plays only what is written in the chart, never an invented tune
if(/interlude/i.test(s.n))d.feel='light';if(lastS)d.fill='none';
    if(M[s.a-1]&&M[s.a-1].rubato){if(M.slice(s.a-1,s.b).some(x=>(x.wn||[]).length)){Object.assign(d,{drums:'off',perc:'off',bass:'off',piano:'off',keys:'off',gtr:'off'});warn.push('“'+s.n+'” is rubato: only its written line is played, in tempo (change it in the Arrangement table)')}
      else{Object.assign(d,{drums:'skip'});warn.push('“'+s.n+'” is rubato: it is skipped in playback (change it in the Arrangement table)')}}
    if(/^pickup$/i.test(s.n))Object.assign(d,{drums:'off',perc:'off',bass:'off',piano:'off',keys:'off',lead:'off'});def[s.n]=d});
  // a style word over a later part ("Boléro ♩ = 95") changes the rhythm from that part on
  {let cur=null;out.forEach(sc=>{for(let i=sc.a-1;i<sc.b;i++){const w=M[i]&&M[i].styleWord;if(w){const r=ciSuggestStyle(meter,mt.g,w);if(r.id&&!r.guess)cur=r.id}}
    if(cur&&cur!==sugg.id)def[sc.n].style=cur})}
  if(!ferm.includes(last)&&ferm.length===0)ferm.push(last);
  const id='u'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const kf0=(M.find(x=>x.key)||{key:{f:0}}).key.f,KN=kf0>0?['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']:CI_NM;
  const song={id,title:ir.title||'Untitled',style:sugg.id||Object.keys(STYLES)[0],bpm,meter,key:KN[K.ton]+(K.minor?'m':''),ton:K.ton,minor:K.minor,transpose:0,
    bars,secs:out,marks,order,ferm,def,countIn:1,user:1,src:{kind:ir.kind,file:opt.fname||'',at:Date.now()}};
  if(tempo.length)song.tempo=tempo;if(Object.keys(bm).length)song.bm=bm;
  if(M[0].pickup&&M.length>1&&M[0].len<M[0].full){const t=ciMeter(M[0].ts),m0=meterInfo(t.meter,t.g),u=m0.slots/(+t.meter.split('/')[0]*4/+t.meter.split('/')[1]);song.pk=Math.max(1,Math.round(M[0].len*u))}
  // written notes (played by the melodic instrument), band hits (accented rhythm slashes) and held chords (diamond slashes)
  {const wn={},hits={},hold={};M.forEach((x,i)=>{const n=i+1,sh=x.pickup?Math.max(0,x.full-x.len):0;
      // [quarter, length, midi, velocity, 1 = top note (melodic instrument) | 2 = rest of a written chord (piano)]
      if(x.wn&&x.wn.length)wn[n]=x.wn.flatMap(w=>{const u=[...new Set(w.m)].sort((a,b)=>b-a);return u.map((m,k)=>[Math.round((w.q+sh)*1000)/1000,w.d,m,w.acc?104:86,w.v2?2:k===0||u.length<=2?1:2])}).filter(e=>e[4]);
      // slash notation (plain slashes) = the band comps the style; rhythm notation (slashes with stems / rests / accents) = everybody hits the written rhythm
      const sl=x.sl||[];if(ciSlashMode(x)==='rhythm')hits[n]=sl.filter(e=>!e.hold).map(e=>[Math.round((e.q+sh)*1000)/1000,Math.round(e.d*1000)/1000,e.acc?1:0]);
      if(sl.some(e=>e.hold))hold[n]=sl.filter(e=>e.hold).map(e=>[e.q+sh,e.d])});
    if(Object.keys(wn).length)song.wn=wn;if(Object.keys(hits).length)song.hits=hits;if(Object.keys(hold).length)song.hold=hold}if(mt.alla)song.feelX='normal';
  // guide melody
  let mel=null;if(ir.hasMel){const mb={};let cnt=0;M.forEach((x,i)=>{if(!x.notes.length)return;const sh=x.pickup?Math.max(0,x.full-x.len):0;
    mb[i+1]=x.notes.map(n=>[Math.round((n.q+sh)*1000)/1000,Math.round(n.d*1000)/1000,n.m]);cnt+=x.notes.length});
    if(cnt)mel={bars:mb,n:cnt,part:ir.melPart||'melody',measures:M.length,file:opt.fname||''}}
  return{song,mel,warn,style:sugg,ir}}

// ---------- PDF (text-based charts, e.g. Dorico / MuseScore / Sibelius export) ----------
// Reads staff lines, bar lines, chord symbols, rehearsal marks, repeat dots, voltas, segno/coda,
// D.S./D.C./Fine/To Coda texts, fermatas, time signature, key signature and tempo from the PDF drawing.
const CI_G={flat:/[]/g,sharp:/[]/g,nat:/[]/g};
async function ciPdfGeom(doc,OPS){const pages=[];
  for(let pn=1;pn<=doc.numPages;pn++){const pg=await doc.getPage(pn),vp=pg.getViewport({scale:1}),H=vp.height,W=vp.width;
    const tc=await pg.getTextContent();const T=[];
    tc.items.forEach(it=>{if(!it.str||!it.str.trim())return;const t=it.transform,size=Math.hypot(t[2],t[3])||Math.hypot(t[0],t[1]),x=t[4],y=H-t[5],w=it.width||0;
      const chars=[...it.str];const pua=chars.some(c=>c>=''&&c<='');
      if(pua||/\s/.test(it.str.trim())){let k=0;const n=chars.length;let buf='',bx=0;const flush=()=>{if(buf.trim())T.push({s:buf,x:x+w*bx/n,y,size,w:w*buf.length/n,pn});buf=''};
        chars.forEach((c,i)=>{const isP=c>=''&&c<='';if(c===' '){flush();return}if(isP){flush();T.push({s:c,x:x+w*i/n,y,size,w:w/n,pn,g:1});return}if(!buf)bx=i;buf+=c});flush()}
      else T.push({s:it.str.trim(),x,y,size,w,pn,dir:it.dir})});
    // vector lines
    const ol=await pg.getOperatorList();const L=[],GL=[],C=[];let ctm=[1,0,0,1,0,0],lw=1,tm=[1,0,0,1,0,0],tlm=tm,fs=1,cs=0,hs=1;const st=[];
    const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
    const vt=vp.transform;const P=(x,y)=>{const m=mul(vt,ctm);return[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]]};const P2=m=>{const k=mul(vt,m);return[k[4],k[5]]};
    for(let i=0;i<ol.fnArray.length;i++){const f=ol.fnArray[i],a=ol.argsArray[i];
      if(f===OPS.save)st.push([ctm,lw]);else if(f===OPS.restore){const s=st.pop();if(s){ctm=s[0];lw=s[1]}}
      else if(f===OPS.transform)ctm=mul(ctm,a);else if(f===OPS.setLineWidth)lw=a[0];
      else if(f===OPS.paintFormXObjectBegin){st.push([ctm,lw]);if(a&&a[0])ctm=mul(ctm,a[0])}else if(f===OPS.paintFormXObjectEnd){const s=st.pop();if(s){ctm=s[0];lw=s[1]}}
      else if(f===OPS.beginText){tm=[1,0,0,1,0,0];tlm=tm}else if(f===OPS.setFont){fs=a[1]||fs}else if(f===OPS.setCharSpacing)cs=a[0]||0;else if(f===OPS.setHScale)hs=(a[0]||100)/100;
      else if(f===OPS.setTextMatrix){const m=a[0]&&a[0].length===undefined&&a[0][0]!==undefined?a[0]:a.length===6?a:a[0];tm=[m[0],m[1],m[2],m[3],m[4],m[5]];tlm=tm}
      else if(f===OPS.moveText||f===OPS.setLeadingMoveText){tlm=mul(tlm,[1,0,0,1,a[0],a[1]]);tm=tlm}
      else if(f===OPS.showText||f===OPS.showSpacedText||f===OPS.nextLineShowText||f===OPS.nextLineSetSpacingShowText){const gs=a[a.length-1];if(!Array.isArray(gs))continue;
        for(const g of gs){if(typeof g==='number'){tm=mul(tm,[1,0,0,1,-g/1000*fs*hs,0]);continue}if(!g||g.unicode==null)continue;const u=g.unicode;
          if(u>='\ue000'&&u<='\uf8ff'){const m=mul(ctm,tm),q=P2(m),sz=fs*Math.hypot(m[2],m[3])*Math.hypot(vt[0],vt[1]);GL.push({s:u,x:q[0],y:q[1],size:sz,w:(g.width||0)/1000*sz,pn,g:1})}
          tm=mul(tm,[1,0,0,1,((g.width||0)/1000*fs+cs)*hs,0])}}
      else if(f===OPS.constructPath){const d=a[1]&&a[1][0];if(!d||!d.length)continue;const sc=Math.hypot(ctm[0],ctm[1])||1;
        let j=0,cur=null,start=null,sub=[];const subs=[];
        while(j<d.length){const op=d[j];if(op===0){if(sub.length)subs.push(sub);sub=[];cur=P(d[j+1],d[j+2]);start=cur;sub.push(cur);j+=3}
          else if(op===1){cur=P(d[j+1],d[j+2]);sub.push(cur);j+=3}else if(op===2){cur=P(d[j+5],d[j+6]);sub.push(cur);sub.curve=1;j+=7}else if(op===3){cur=P(d[j+3],d[j+4]);sub.push(cur);sub.curve=1;j+=5}else if(op===4){sub.closed=1;j+=1}else break}
        if(sub.length)subs.push(sub);
        subs.forEach(s=>{if(s.curve){const xs=s.map(p=>p[0]),ys=s.map(p=>p[1]);C.push({x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)});return}const xs=s.map(p=>p[0]),ys=s.map(p=>p[1]);const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
          if(s.length===2||(!s.closed&&s.length<=3&&(x1-x0<0.6||y1-y0<0.6)))L.push({x0,x1,y0,y1,t:lw*sc});
          else if(s.length>=4&&s.length<=5)L.push({x0,x1,y0,y1,t:Math.min(x1-x0,y1-y0),rect:1})})}}
    // music glyphs at their real drawing position (text extraction can merge glyphs of different heights into one item)
    if(GL.length>=T.filter(t=>t.g).length*.8){const T2=T.filter(t=>!t.g).concat(GL);T.length=0;T.push(...T2)}
    pages.push({pn,W,H,T,L,C})}
  return pages}
function ciPdfStaves(pg){const HL=pg.L.filter(l=>l.y1-l.y0<1.2&&l.x1-l.x0>pg.W*0.12&&!l.rect||(l.rect&&l.y1-l.y0<1.2&&l.x1-l.x0>pg.W*0.12)).map(l=>({y:(l.y0+l.y1)/2,x0:l.x0,x1:l.x1})).sort((a,b)=>a.y-b.y);
  const ys=[];HL.forEach(l=>{const p=ys[ys.length-1];if(p&&Math.abs(p.y-l.y)<0.8){p.x0=Math.min(p.x0,l.x0);p.x1=Math.max(p.x1,l.x1)}else ys.push(Object.assign({},l))});
  const S=[];let i=0;while(i+4<ys.length){const g=ys.slice(i,i+5),d=g.slice(1).map((l,k)=>l.y-g[k].y),sp=d.reduce((a,b)=>a+b,0)/4;
    if(sp>2.5&&sp<16&&d.every(x=>Math.abs(x-sp)<sp*0.15)&&g.every(l=>Math.abs(l.x0-g[0].x0)<3)){S.push({y0:g[0].y,y4:g[4].y,sp,x0:Math.min(...g.map(l=>l.x0)),x1:Math.max(...g.map(l=>l.x1))});i+=5}else i++}
  if(S.length>1){const sps=S.map(x=>x.sp).sort((a,b)=>a-b),msp=sps[Math.floor(sps.length/2)],ws=S.map(x=>x.x1-x.x0).sort((a,b)=>a-b),mw=ws[Math.floor(ws.length/2)];
    return S.filter(x=>x.sp>msp*.8&&x.x1-x.x0>mw*.6)}
  return S}
function ciChordStr(parts){let s=parts.join('');
  s=s.replace(CI_G.flat,'b').replace(CI_G.sharp,'#').replace(CI_G.nat,'').replace(/[]/g,'/').replace(/\s*7/g,'dim7').replace(//g,'dim').replace(/\s*7?/g,'m7b5')
   .replace(/\uf4d7\s*7?/g,'m7b5').replace(//g,'aug').replace(/\s*7?/g,'maj7').replace(//g,'m').replace(/[]/g,'(').replace(/[]/g,')').replace(/[-]/g,'')
   .replace(/m7\(b5\)/g,'m7b5').replace(/♭/g,'b').replace(/♯/g,'#').replace(/ø7?/g,'m7b5').replace(/°7/g,'dim7').replace(/°/g,'dim').replace(/[Δ∆]7?/g,'maj7').replace(/^([A-G][#b]?)-/,'$1m').replace(/^([A-G][#b]?)\+/,'$1aug').replace(/\s+/g,'');
  s=s.replace(/\((\d+)\)$/,(a,n)=>['6','7','9','11','13'].includes(n)?a:''); // "Dm (3)": a bar-repeat count printed next to the chord, not a chord tone
  s=s.replace(/^([A-G][#b]?)min(?!or)/,'$1m').replace(/^([A-G][#b]?)Maj/,'$1maj').replace(/^([A-G][#b]?)M7/,'$1maj7').replace(/\(\)/g,'');
  return s}
const CI_CHORD_RX=/^[A-G][#b]?(m|maj|dim|aug|sus|add|alt|no|omit|[0-9]|\(|\)|,|#|b|\+|-)*(\/[A-G][#b]?)?$/;
function ciParsePdfPages(pages,fname){const warn=[];const M=[];let first=null,KF=null;const SYS=[];
  pages.forEach(pg=>{const S=ciPdfStaves(pg);
    // one row per system: skip lower staves of a multi-staff system (their bar lines join the staff above)
    const V=pg.L.filter(l=>l.x1-l.x0<Math.max(1.6,0)||(l.rect&&l.x1-l.x0<4&&l.y1-l.y0>8)).filter(l=>l.y1-l.y0>6);
    S.forEach((s,k)=>{const prev=S[k-1];if(prev&&s.y0-prev.y4<prev.sp*7&&V.some(l=>l.y0<=prev.y0+prev.sp*.4&&l.y1>=s.y4-s.sp*.4&&l.x0>prev.x0+prev.sp*3)){s.lower=1}});
    const top=S.filter(s=>!s.lower);
    top.forEach((s,k)=>{const sp=s.sp;let bot=s;for(let j=S.indexOf(s)+1;j<S.length&&S[j].lower;j++)bot=S[j];
      const nh=pg.T.filter(t=>t.g&&(t.s>='\ue0a0'&&t.s<='\ue0a9'||t.s==='\uf4e3')&&t.y>s.y0-sp*4&&t.y<bot.y4+sp*4);
      const vl=V.filter(l=>l.x0>=s.x0-1&&l.x1<=s.x1+1&&Math.abs(l.y0-s.y0)<sp*.14&&Math.abs(l.y1-bot.y4)<sp*.14&&!nh.some(t=>Math.abs(l.x0-t.x)<0.6||Math.abs(l.x0-t.x-t.w)<0.8));
      const xs=vl.map(l=>({x:(l.x0+l.x1)/2,t:Math.max(l.t||0,l.rect?l.x1-l.x0:0)})).sort((a,b)=>a.x-b.x);
      const G=[];xs.forEach(v=>{const g=G[G.length-1];if(g&&v.x-g.x1<sp*.9){g.x1=v.x;g.ls.push(v)}else G.push({x0:v.x,x1:v.x,ls:[v]})});
      G.forEach(g=>{const ls=[];g.ls.forEach(v=>{const p=ls[ls.length-1];if(p&&v.x-p.x<0.4){p.t=Math.max(p.t,v.t)}else ls.push(Object.assign({},v))});g.ls=ls;g.thick=ls.map(v=>v.t>sp*.28);
        g.type=ls.length>=2?(g.thick[0]&&!g.thick[ls.length-1]?'heavy-light':!g.thick[0]&&g.thick[ls.length-1]?'light-heavy':'light-light'):g.thick[0]?'heavy':'regular'});
      const inner=G.filter(g=>g.x0>s.x0+sp*1.2);
      let bounds=[{x:s.x0,g:null}];inner.forEach(g=>bounds.push({x:g.x1,g,xl:g.x0}));
      if(bounds.length<2||s.x1-bounds[bounds.length-1].x>sp*2)bounds.push({x:s.x1,g:null,xl:s.x1});
      if(bounds.length>2){const b1=bounds[1];const onsets=pg.T.filter(t=>t.g&&(t.s>='\ue0a0'&&t.s<='\ue0a9'||t.s>='\ue4e0'&&t.s<='\ue4ef'||t.s==='\uf4e3')&&t.x>s.x0&&t.x<b1.xl&&t.y>s.y0-sp*3&&t.y<s.y4+sp*3);
        if(!onsets.length&&b1.xl-s.x0<sp*14&&!pg.T.some(t=>t.g&&t.s>='\ue500'&&t.s<='\ue50f'&&t.x>s.x0&&t.x<b1.xl&&t.y>s.y0-sp&&t.y<s.y4+sp)&&!pg.T.some(t=>!t.g&&/^[A-G]/.test(t.s)&&t.x>s.x0+sp*3&&t.x<b1.xl&&t.y<s.y0&&t.y>s.y0-sp*8)){bounds.shift();bounds[0]={x:b1.x,g:b1.g,first:1}}}
      for(let i=1;i+1<bounds.length;i++){const a=bounds[i].x,b=bounds[i+1].xl;if(b-a<sp*6.5&&!pg.T.some(t=>t.g&&(t.s>='\ue500'&&t.s<='\ue50f'||t.s>='\ue0a0'&&t.s<='\ue0a9'||t.s>='\ue4e0'&&t.s<='\ue4ef'||t.s==='\uf4e3')&&t.x>a&&t.x<b&&t.y>s.y0-sp*3&&t.y<s.y4+sp*3)){
          const acc=pg.T.filter(t=>t.g&&t.x>a&&t.x<b&&t.y>s.y0-sp&&t.y<s.y4+sp);const f=acc.filter(t=>t.s==='\ue262').length-acc.filter(t=>t.s==='\ue260').length;bounds[i]={x:bounds[i+1].x,xl:bounds[i].xl,g:bounds[i+1].g,gR:bounds[i].g,key:{f,mode:''}};bounds.splice(i+1,1);i--}}
      const sysM=[];for(let i=0;i+1<bounds.length;i++){const m={pn:pg.pn,sys:SYS.length,x0:bounds[i].x,x1:bounds[i+1].xl,barR:(bounds[i+1].gR||bounds[i+1].g)?(bounds[i+1].gR||bounds[i+1].g).type:'regular',
        chords:[],names:[],words:[],notes:[],endStart:null,sp,staff:s};if(bounds[i].g&&bounds[i].g.type==='heavy-light')m.barL='heavy-light';if(bounds[i].key&&bounds[i].key.f)m.key=bounds[i].key;sysM.push(m);M.push(m)}
      SYS.push({pn:pg.pn,s,bot,M:sysM,pg})})});
  if(!M.length)throw new Error('No staff lines found: this PDF looks like a scan or image. Use MusicXML (Dorico: File ▸ Export ▸ MusicXML)');
  // texts per system
  SYS.forEach((Y,si)=>{const s=Y.s,sp=s.sp,pg=Y.pg,prevBot=si>0&&SYS[si-1].pn===Y.pn?SYS[si-1].bot.y4:-1e9;
    const nextTop=SYS[si+1]&&SYS[si+1].pn===Y.pn?SYS[si+1].s.y0:1e9;
    const chordish=t=>t.g?(t.s>='\ue870'&&t.s<='\ue87f'||t.s>='\ued60'&&t.s<='\ued6f'||t.s>='\uf4d0'&&t.s<='\uf4df'):/^([A-G]([#b]|m|maj|dim|sus|aug|\d|\(|\)|\/)*|[0-9()#b,]+|\d\.)$/.test(t.s);
    const above=pg.T.filter(t=>t.y<=s.y0+sp*.6&&t.y>=s.y0-sp*(si===0||prevBot<0?14:10)&&t.y>prevBot+sp*1.5&&((s.y0-t.y)<=(t.y-prevBot)||(chordish(t)||t.s==='\ue047'||t.s==='\ue048'||/^(coda|segno)$/i.test(t.s)&&pg.T.some(q=>q.s==='\ue048'&&Math.abs(q.y-t.y)<sp*2&&q.x<t.x&&t.x-q.x<sp*5))&&t.y>prevBot+sp*2.5));
    // a boxed part name between two lines ("Interlude" in a box just under the line before) belongs to the line below it, with the words after it ("Interlude 1")
    pg.T.filter(t=>!t.g&&CI_SEC_RX.test(t.s)&&t.y<s.y0&&t.y>prevBot+sp*1.5&&!above.includes(t)&&pg.L.some(b=>b.rect&&b.x1-b.x0>sp*1.5&&b.y1-b.y0>sp*1.2&&t.x>b.x0-1&&t.x<b.x1&&t.y-t.size*.35>b.y0&&t.y-t.size*.35<b.y1)).forEach(h=>pg.T.forEach(t=>{if(!t.g&&!above.includes(t)&&Math.abs(t.y-h.y)<1&&t.x>=h.x&&t.x<h.x+sp*12)above.push(t)}));
    const inside=pg.T.filter(t=>t.y>s.y0-sp*.6&&t.y<Y.bot.y4+sp*1.2);
    const JUMP_RX=/^(d\.?\s?s\.?|dal\s+segno|d\.?\s?c\.?|da\s+capo|to\s+coda|fine\.?$|al\s+coda|((molto|poco|sempre)\s+)?(rit|rall))/i;
    const below=pg.T.filter(t=>t.y>=Y.bot.y4+sp*1.2&&t.y<Y.bot.y4+sp*7&&(t.y-Y.bot.y4)<(nextTop-t.y));
    const mAt=x=>{let m=Y.M.find(m=>x>=m.x0-sp*.4&&x<m.x1-sp*.2);if(!m)m=Y.M.find(q=>q.x0>=x-sp*.4)||Y.M[Y.M.length-1];return m}; // in the gap at a bar line (e.g. a box over a repeat sign): the bar after it
    const posIn=(m,x)=>(x-m.x0)/(Math.max(1,m.x1-m.x0))<0.35?'s':'e';
    // rects (boxes around rehearsal marks)
    const boxes=pg.L.filter(l=>l.rect&&l.x1-l.x0>sp*1.5&&l.y1-l.y0>sp*1.5&&l.y1<=s.y0+sp&&l.y0>=s.y0-sp*12);
    const inBox=t=>boxes.some(b=>t.x+t.w/2>b.x0&&t.x+t.w/2<b.x1&&t.y-t.size*.35>b.y0&&t.y-t.size*.35<b.y1);
    // join words on one line
    const lineOf=arr=>{const r=[];arr.filter(t=>!t.g).sort((a,b)=>a.y-b.y||a.x-b.x).forEach(t=>{const p=r.find(q=>Math.abs(q.y-t.y)<t.size*.3&&t.x-q.xe<t.size*1.2&&t.x>=q.x);if(p){p.s+=(t.x-p.xe>t.size*.18?' ':'')+t.s;p.xe=t.x+t.w;p.parts.push(t)}else r.push({s:t.s,x:t.x,y:t.y,xe:t.x+t.w,size:t.size,parts:[t]})});return r};
    // chords: group pieces on the chord baseline
    const cand=above.filter(t=>t.y<s.y0-sp*.3);const roots=cand.filter(t=>!t.g&&/^[A-G]/.test(t.s)&&!inBox(t));
    const sizes={};roots.forEach(t=>{const k=Math.round(t.size*2);sizes[k]=(sizes[k]||0)+1});const mainSize=+Object.keys(sizes).sort((a,b)=>sizes[b]-sizes[a])[0]/2||0;
    const used=new Set();const chords=[];
    const isVn=t=>!t.g&&/^\d+\.$/.test(t.s);
    // chord symbols start at the note they belong to (Dorico: 1 pt to its right): a slash that starts at a note of its own, away from the chord before it, is a chord of its own ("C#m  /B" on two beats)
    const ons=pg.T.filter(t=>t.g&&(t.s>='\ue0a0'&&t.s<='\ue0a9'||t.s>='\ue100'&&t.s<='\ue10f'||t.s>='\ue4e0'&&t.s<='\ue4ef'||t.s==='\uf4e3')&&t.y>s.y0-sp*3&&t.y<Y.bot.y4+sp*3).map(t=>t.x);
    const ownSl=(sl,r)=>r&&ons.some(o=>sl.x-o>.6&&sl.x-o<1.3)&&ons.some(o=>Math.abs(o-r.x)<3)&&sl.x-r.x>sp*1.2; // Dorico sets a chord symbol 1 pt right of its note
    const rootOf=q=>{let k=q,g=0;while(k&&g++<8){if(!k.g&&/^[A-G]/.test(k.s))return k;k=cand.filter(t=>t!==k&&!isVn(t)&&t.size<=mainSize*1.2&&Math.abs(t.y-k.y)<mainSize*.75&&t.x<k.x).sort((a,b)=>(b.x+b.w)-(a.x+a.w))[0]}return null}; // a volta number ("1.") is never part of a chord
    cand.filter(t=>t.s==='\ue87b'||t.s==='/').forEach(sl=>{const left=cand.filter(t=>t!==sl&&!isVn(t)&&t.size<=mainSize*1.2&&Math.abs(t.y-sl.y)<mainSize*.75&&t.x<sl.x&&sl.x-t.x<mainSize*4).sort((a,b)=>(b.x+b.w)-(a.x+a.w))[0];
const isSl=t=>t.s==='\ue87b'||t.s==='/';const leftOf=q=>cand.filter(t=>t!==q&&!isVn(t)&&t.size<=mainSize*1.2&&Math.abs(t.y-q.y)<mainSize*.75&&t.x<q.x).sort((a,b)=>(b.x+b.w)-(a.x+a.w))[0];
      const near=(a,b)=>a&&b.x-(a.x+a.w)<mainSize*.5;
      if(near(left,sl)&&!ownSl(sl,rootOf(left))){let k=left,st=false,g=0;while(k&&g++<8){if(isSl(k)){st=true;break}if(!k.g&&/^[A-G]/.test(k.s)){const pk=leftOf(k);st=!!(pk&&isSl(pk)&&near(pk,k));break}const pk=leftOf(k);if(!near(pk,k))break;k=pk}if(!st)return}const nx=cand.filter(t=>!t.g&&/^[A-G]$/.test(t.s)&&t.x>=sl.x&&t.x-sl.x<mainSize*.8&&Math.abs(t.y-sl.y)<mainSize*.75).sort((a,b)=>a.x-b.x)[0];if(!nx)return;
      const ac=cand.find(t=>t.g&&/[\ue260\ued60\uf4dc\ue262\ued62\uf4de]/.test(t.s)&&t.x>=nx.x&&t.x-nx.x<mainSize*.9&&Math.abs(t.y-nx.y)<mainSize*.6);
      if(globalThis.CI_DBG)console.log('SLASH',sl.x.toFixed(1),nx.s,!!ac,left&&left.s);used.add(sl);used.add(nx);if(ac)used.add(ac);chords.push({c:'/'+nx.s+(ac?ciChordStr(['C',ac.s]).slice(1):''),x:sl.x,y:sl.y})});
    roots.filter(t=>Math.abs(t.size-mainSize)<mainSize*.12).sort((a,b)=>a.x-b.x).forEach(r=>{if(used.has(r))return;const parts=[r];used.add(r);let xe=r.x+r.w,slash=false;
      const pool=cand.filter(t=>!used.has(t)&&t.x>=r.x&&Math.abs(t.y-r.y)<mainSize*.75&&t.size<=mainSize*1.15).sort((a,b)=>a.x-b.x);
      for(const t of pool){if(t.x-xe>mainSize*(t.s==='\ue87b'?.5:.45))break;if((t.s==='\ue87b'||t.s==='/')&&ownSl(t,r))break;if(!t.g&&/^[A-G]/.test(t.s)&&!slash&&Math.abs(t.size-mainSize)<mainSize*.12&&t.x-xe>mainSize*.12)break;
        if(!t.g&&!/^[A-G0-9()#b,+\-a-z\/♭♯øΔ°]+$/i.test(t.s))break;parts.push(t);used.add(t);slash=/[\/]$/.test(t.s);xe=t.x+t.w}
      if(cand.some(t=>!t.g&&t.s[0]==='.'&&Math.abs(t.y-r.y)<2&&t.x-(r.x+r.w)<mainSize*.2&&t.x>r.x)){parts.forEach(p=>used.delete(p));return}
      const c=ciChordStr(parts.map(p=>p.s)).replace(/7\(add(\d+)\)/,'7add$1');if(CI_CHORD_RX.test(c))chords.push({c,x:r.x,y:r.y,end:xe});else parts.forEach(p=>used.delete(p))});
    // rehearsal marks: letters in a box, or a lone letter clearly above the chord line
    const chY=chords.length?chords.map(c=>c.y).sort((a,b)=>a-b)[Math.floor(chords.length/2)]:s.y0-sp*2;
    above.filter(t=>!t.g&&/^[A-Z][0-9]?'?$/.test(t.s)&&(inBox(t)||t.y<chY-mainSize*.9)).forEach(t=>{if(globalThis.CI_DBG)console.log('REH',t.s,t.x.toFixed(1),t.y.toFixed(1),inBox(t),chY.toFixed(1),mainSize);const ch=chords.find(c=>Math.abs(c.x-t.x)<1&&Math.abs(c.y-t.y)<1);if(ch)chords.splice(chords.indexOf(ch),1);const m=mAt(t.x+t.w);if(!m.reh)m.reh=t.s});
    // section names, jumps, voltas (above, inside or below the staff)
    const lines=[...lineOf(above.filter(t=>!used.has(t))),...lineOf(below).filter(l=>JUMP_RX.test(l.s.trim()))];
    // "rit. . . . . ." : the dotted line after the word shows how far the slowing goes (the dots are tiny round shapes)
    const ritTo=(m,l)=>{const D=(pg.C||[]).filter(c=>c.x1-c.x0<2.4&&c.y1-c.y0<2.4&&Math.abs((c.y0+c.y1)/2-(l.y-l.size*.3))<l.size*.6&&c.x0>l.xe-1).sort((a,b)=>a.x0-b.x0);
      let x=l.xe;for(const c of D){if(c.x0-x>sp*1.5)break;x=c.x1}if(x>l.xe+sp*2){const e=mAt(x-sp*.3);if(e&&Y.M.indexOf(e)>Y.M.indexOf(m))m.ritEnd=e}};
    lines.forEach(l=>{const s2=l.s.trim().replace(/\s+/g,' ').replace(/^N\.\s?C\.\s+(?=d\.?\s?s|dal|d\.?\s?c|da\s|to\s+coda|fine)/i,'');let m=mAt(l.x),w=posIn(m,l.x);if(/^(d\.?\s?s|dal|d\.?\s?c|da\s|to\s+coda|fine)/i.test(s2)&&l.xe-l.x<sp*20){m=mAt(l.xe-sp*.5);w='e'}
      const isV=/^\d\./.test(s2)&&pg.L.some(q=>q.y1-q.y0<1.2&&q.x1-q.x0>sp*1.5&&Math.abs(q.y0-(l.y-l.size*.75))<sp*1.6&&q.x0<l.x+sp&&q.x1>l.x);if(/^\d\./.test(s2)&&!isV)return;
      if(/^\d\.(\s*,?\s*\d\.)*$/.test(s2)){m.endStart=s2.match(/\d/g).map(Number);m._vx=l.x;m._vy=l.y;return}
      if(/^\d\./.test(s2)){const nm=s2.match(/^(\d\.(?:\s*,?\s*\d\.)*)/)[1];m.endStart=nm.match(/\d/g).map(Number);m._vx=l.x;m._vy=l.y}
      if(/^(d\.?\s?s\.?|dal\s+segno)/i.test(s2))m.ds=w;else if(/^(d\.?\s?c\.?|da\s+capo)/i.test(s2))m.dc=w;else if(/^to\s+coda/i.test(s2)){m.tocoda=w;m._tc=l}
      else if(/^fine\.?$/i.test(s2))m.fine='e';else if(/^((molto|poco|un\s+poco|sempre|più|piu)\s+)?(rit|rall|riten)/i.test(s2)){m.rit=1;ritTo(m,l)}else if(/rubato|ad\s*lib|colla\s+voce|freely/i.test(s2))m.rubato=1;
      if(/=\s*(\d{2,3})\b/.test(s2)&&!m.tempo){m.tempo=+s2.match(/=\s*(\d{2,3})/)[1]}
      if(/(^|\s)(play\s+)?(\d)\s*(x|×|times)\b|(^|\s)[x×]\s?(\d)\b/i.test(s2)){const tm=+(s2.match(/(\d)\s*(x|×|times)/i)||s2.match(/[x×]\s?(\d)/i))[1];Y._times={x:l.x,tm};if(/\brit/i.test(s2)){m.rit=1;ritTo(m,l)}}
      else if(/^[x×]\s?\d$|^\d\s?[x×]$|^\d\s?times$/i.test(s2)){const tm=+s2.match(/\d/)[0];const mm=Y.M.slice().reverse().find(q=>q.x1<=l.x+sp*3)||m;mm.times=tm}
      else if(CI_SEC_RX.test(s2)&&s2.length<=24&&l.y<s.y0)m.names.push(s2.replace(/[:.]$/,''));m.words.push({t:s2,w})});
    // music glyphs
    const G=[...above,...inside,...below.filter(t=>t.y<Y.bot.y4+sp*3.5&&t.s>='\ue4c0'&&t.s<='\ue4cf')].filter(t=>t.g);
    G.forEach(t=>{const c=t.s,m=mAt(t.x);
      if(c===''||c===''){const m2=Y.M.find(q=>t.x<q.x0+sp*2&&t.x>=q.x0-sp*3)||m;m2.segno=1}
      else if(c===''||c===''){const tc=Y.M.find(q=>q._tc&&Math.abs(q._tc.y-t.y)<sp*3&&t.x-q._tc.xe<sp*5&&t.x>q._tc.x);if(!tc){const m2=Y.M.find(q=>t.x<q.x0+sp*2&&t.x>=q.x0-sp*4)||m;m2.coda=1}}
      else if(c>=''&&c<='')m.ferm=1});
    // repeat dots: a pair of dots in the staff next to a bar line
    const dots=inside.filter(t=>t.s===''||t.s==='').map(t=>t.x+t.w/2);
    const dx=[...new Set(dots.map(x=>Math.round(x)))];
    dx.forEach(x=>{const iR=Y.M.findIndex(m=>Math.abs(m.x1-x)<sp*1.4&&x<m.x1+sp*.2);const iL=Y.M.findIndex(m=>Math.abs(m.x0-x)<sp*1.6&&x>m.x0-sp*.2);
      if(iL>=0&&(iR<0||Math.abs(Y.M[iL].x0-x)<=Math.abs(Y.M[iR].x1-x)))Y.M[iL].repL=1;else if(iR>=0)Y.M[iR].repR=1;else if(x<Y.M[0].x0+sp*3)Y.M[0].repL=1});
    inside.filter(t=>t.s===''||t.s==='').forEach(t=>{const m=Y.M.find(q=>Math.abs(q.x0-t.x)<sp*2)||Y.M[0];m.repL=1});
    inside.filter(t=>t.s===''||t.s==='').forEach(t=>{const m=Y.M.slice().reverse().find(q=>Math.abs(q.x1-t.x-t.w)<sp*2);if(m)m.repR=1});
    if(Y._times){const r=Y.M.filter(q=>q.repR);const mm=r.find(q=>Y._times.x>=q.x0-sp&&Y._times.x<q.x1)||r.sort((a,b)=>Math.abs(a.x1-Y._times.x)-Math.abs(b.x1-Y._times.x))[0];if(mm)mm.times=Y._times.tm}
    // volta end: bracket line from the number
    Y.M.forEach((m,k)=>{if(!m.endStart)return;const hl=pg.L.filter(l=>l.y1-l.y0<1.2&&l.x1-l.x0>sp*1.5&&Math.abs(l.y0-(m._vy-m.sp*1.5))<m.sp*2.2&&l.x0<m._vx+sp&&l.x1>m._vx);
      const ex=hl.length?Math.max(...hl.map(l=>l.x1)):m.x1;if(hl.length&&ex>s.x1-sp*1.2){if(!m.endStart.includes(1))Y.M[Y.M.length-1].endStop=1;return}const last=Y.M.slice(k).filter(q=>q.x0<ex-sp*.6);const lm=last[last.length-1]||m;lm.endStop=1});
    // time signature + key signature (digits stacked in the staff)
    const tsG=inside.filter(t=>t.s>=''&&t.s<='');
    if(tsG.length){const byX={};tsG.slice().sort((a,b)=>a.x-b.x).forEach(t=>{const k=Object.keys(byX).find(k=>Math.abs(+k-t.x)<sp*1.6);(byX[k||t.x]=byX[k||t.x]||[]).push(t)});
      Object.values(byX).forEach(g=>{let m=mAt(g[0].x+sp);const gx=Math.min(...g.map(t=>t.x));
        // a time signature at the end of a bar belongs to the next bar (before a repeat sign); at the end of a line it is only a courtesy signature
        if(gx>m.x0+sp*3&&m.x1-gx<sp*4){const nx=Y.M[Y.M.indexOf(m)+1];if(!nx)return;m=nx}const cmn=g.find(t=>t.s===''),cut=g.find(t=>t.s==='');
        if(cmn){m.ts={n:4,d:4,g:''};return}if(cut){m.ts={n:2,d:2,g:''};return}
        const ys=[...new Set(g.map(t=>Math.round(t.y)))].sort((a,b)=>a-b);if(ys.length<2){if(g.length===2){const o=g.slice().sort((a,b)=>pg.T.indexOf(a)-pg.T.indexOf(b));const n=o[0].s.charCodeAt(0)-0xe080,d=o[1].s.charCodeAt(0)-0xe080;if([2,4,8,16].includes(d))m.ts={n,d,g:''};m.tsX=Math.min(...g.map(t=>t.x))}return}
        const num=g.filter(t=>Math.round(t.y)===ys[0]).sort((a,b)=>a.x-b.x),den=g.filter(t=>Math.round(t.y)===ys[ys.length-1]).sort((a,b)=>a.x-b.x);
        const dig=a=>a.map(t=>t.s===''?'+':String(t.s.charCodeAt(0)-0xe080)).join('');const ns=dig(num),ds=dig(den);
        if(ns.includes('+')){m.ts={n:ns.split('+').reduce((a,b)=>a+ +b,0),d:+ds,g:ns}}else m.ts={n:+ns,d:+ds,g:''};m.tsX=Math.min(...g.map(t=>t.x))})}
    {const clef=inside.find(t=>t.s>='\ue050'&&t.s<='\ue07f'&&t.x<s.x0+sp*5);const NHx=inside.filter(t=>t.g&&(t.s>='\ue0a0'&&t.s<='\ue0af'||t.s==='\uf4e3'||t.s==='\uf4e7'||t.s>='\ue100'&&t.s<='\ue104'||t.s>='\ue4e0'&&t.s<='\ue4ef'||t.s==='\ue500')).map(t=>t.x);
      const lim=Math.min(Y.M[0].tsX||1e9,NHx.length?Math.min(...NHx)-sp*.8:1e9,si===0?s.x0+sp*9:s.x0+sp*12);
      const acc0=inside.filter(t=>(t.s==='\ue260'||t.s==='\ue262')&&t.x>(clef?clef.x+sp:s.x0)&&t.x<lim).sort((a,b)=>a.x-b.x),acc=[];
      for(const t of acc0){const pv=acc[acc.length-1];if(pv?t.x-pv.x<sp*1.8&&t.s===pv.s:t.x<(clef?clef.x:s.x0)+sp*5)acc.push(t);else break} // a key signature hangs together right after the clef
      const fl=acc.filter(t=>t.s==='\ue260').length,sh=acc.filter(t=>t.s==='\ue262').length,f=sh?sh:-fl; // key signature at the start of every line: a new one = key change
      if(si===0&&KF==null||f!==KF){Y.M[0].key={f,mode:''};KF=f}}
    // chords into bars, with beats from the rhythm glyphs
    chords.forEach(c=>{const m=mAt(c.x+sp*.2);(m._ch=m._ch||[]).push(c)});
    { const beams=pg.L.filter(l=>l.rect&&l.x1-l.x0>sp*.8&&l.y1-l.y0<sp*2.4&&l.y1-l.y0>sp*.25&&l.y0>s.y0-sp*6&&l.y1<Y.bot.y4+sp*6);
      const ev=[...new Set(inside.concat(above.filter(t=>t.y>s.y0-sp*4),below.filter(t=>t.y<Y.bot.y4+sp*4)).filter(t=>t.g))];
      const NH={'\ue0a0':8,'\ue0a2':4,'\ue0a3':2,'\ue0a4':1,'\uf4e3':1,'\ue101':1,'\ue100':1,'\uf4e7':2},RS={'\ue4e2':8,'\ue4e3':-1,'\ue4e4':2,'\ue4e5':1,'\ue4e6':.5,'\ue4e7':.25,'\ue4e8':.125};
      const nSize=(()=>{const z=ev.filter(t=>NH[t.s]).map(t=>t.size).sort((a,b)=>a-b);return z.length?z[Math.floor(z.length/2)]:0})();
      Y.M.forEach(m=>{const g=ev.filter(t=>t.x>=m.x0-sp*.2&&t.x<m.x1-sp*.3&&(NH[t.s]||RS[t.s])&&(!NH[t.s]||t.size>nSize*.8)).sort((a,b)=>a.x-b.x);
        const E=[];g.forEach(t=>{const e=E[E.length-1];if(e&&t.x-e.x<sp*.6){e.ts.push(t)}else E.push({x:t.x,ts:[t]})});
        const tup=ev.some(t=>(t.s>='\ue880'&&t.s<='\ue88f')&&t.x>=m.x0&&t.x<m.x1);
        const PN0={'\ue0a0':1,'\ue0a2':1,'\ue0a3':1,'\ue0a4':1},dotAt=(hs,wide)=>ev.some(q=>q.s==='\ue1e7'&&hs.some(h=>q.x>h.x&&q.x<h.x+sp*(wide?3:2.2)&&Math.abs(q.y-h.y)<sp*1.2));
        E.forEach(e=>{const t=e.ts[0];let d;
          {const hs=e.ts.filter(q=>PN0[q.s]),vals=[...new Set(hs.map(q=>NH[q.s]))];if(vals.length>1&&!e.ts.some(q=>q.s==='\uf4e3'||q.s>='\ue100'&&q.s<='\ue104'||q.s==='\uf4e7')){
            // two voices on one stem position (a quarter-note line over a held chord): the longer heads are a second voice with their own length
            const mx=Math.max(...vals);e.v2h=hs.filter(q=>NH[q.s]===mx);e.ts=e.ts.filter(q=>!e.v2h.includes(q));const mh=e.ts.filter(q=>PN0[q.s]);
            const dots=ev.filter(q=>q.s==='\ue1e7'&&q.x>e.x&&q.x<e.x+sp*2.6),near=(D,H)=>H.some(h=>Math.abs(D.y-h.y)<sp*.6);e.v2d=mx*(dots.some(D=>near(D,e.v2h))?1.5:1);e.mdot=dots.some(D=>near(D,mh)&&!near(D,e.v2h))}}
          const t0=e.ts[0];if(RS[t0.s]){d=RS[t0.s]}else{d=Math.min(...e.ts.filter(q=>NH[q.s]).map(q=>NH[q.s]));
            if(d===1&&(t0.s==='\ue0a4'||t0.s==='\uf4e3'||t0.s==='\ue101'||t0.s==='\ue100')){const xs=e.ts.flatMap(q=>[q.x,q.x+q.w]);const fl=ev.find(f=>f.s>='\ue240'&&f.s<='\ue24f'&&f.x>=e.x-sp*.3&&f.x<e.x+sp*2);
              if(fl)d=(fl.s<'\ue242')?.5:(fl.s<'\ue244')?.25:.125;else{const nb=beams.filter(b=>xs.some(x=>x>=b.x0-.8&&x<=b.x1+.8)).length;if(nb)d=nb>=2?.25:.5}}}
          if(e.v2h?e.mdot:ev.some(q=>q.s==='\ue1e7'&&q.x>e.x&&q.x<e.x+sp*(e.ts.some(z=>z.s>='\uf4e3'||z.s<'\ue0a0')?3:2.2)&&Math.abs(q.y-t.y)<sp*1.2))d*=1.5;e.d=d});
        // tuplets: the n notes under a tuplet number take the time of n-1 (3 in 2, 5 in 4, 6 in 4)
        ev.filter(t=>t.s>='\ue880'&&t.s<='\ue889'&&t.x>=m.x0&&t.x<m.x1).forEach(t=>{const n=t.s.charCodeAt(0)-0xe880;if(n<2)return;const f=n===3?2/3:n===5||n===6?4/n:n===7?4/7:n===2?3/2:2/3;
          const cx=t.x+t.w/2;let best=null;for(let i=0;i+n<=E.length;i++){const g=E.slice(i,i+n);if(g.some(e=>e.tu))continue;const mx=g.reduce((a,e)=>a+e.x,0)/n;const sc=Math.abs(mx-cx);if(!best||sc<best.sc)best={g,sc}}
          if(best&&best.sc<sp*4)best.g.forEach(e=>{e.d*=f;e.tu=1})});
        // what each event is: written pitches, rhythm slashes (with accents / strum arrows = band hits), held chords (diamond slash)
        const clef=inside.find(t=>t.s>='\ue050'&&t.s<='\ue07f'&&t.x<s.x0+sp*4),cb=clef&&clef.s>='\ue062'&&clef.s<='\ue06f'?[2,4]:clef&&clef.s>='\ue05c'&&clef.s<='\ue061'?[3,3]:[4,2]; // bottom line: [octave, letter index] (E4 / G2 / F3)
        const SL={'\uf4e3':1,'\ue101':1,'\ue100':1,'\uf4e7':1,'\ue102':1,'\ue103':1,'\ue104':1},PN={'\ue0a0':1,'\ue0a2':1,'\ue0a3':1,'\ue0a4':1};
        const ACC={'\ue260':-1,'\ue261':0,'\ue262':1,'\ue263':2,'\ue264':-2};
        E.forEach(e=>{const hx=e.ts.filter(q=>PN[q.s]);e.sl=e.ts.some(q=>SL[q.s]);e.hold=e.ts.some(q=>q.s==='\uf4e7'||q.s==='\ue102'||q.s==='\ue104');
          // a rhythm slash tied to the next one: one longer hit
          {const nx=E[E.indexOf(e)+1];e.tie=e.sl&&nx&&nx.ts.some(q=>SL[q.s])&&(pg.C||[]).some(c=>c.x0>=e.x-sp*.6&&c.x0<=e.x+sp*2.6&&c.x1>=nx.x-sp*1.2&&c.x1<=nx.x+sp*2.4&&c.y1-c.y0<sp*1.5&&c.x1-c.x0>sp*.8&&Math.abs((c.y0+c.y1)/2-e.ts[0].y)<sp*3)}
          // a rhythm slash has a stem (or a beam); plain slashes have none
          e.stem=e.sl&&!e.hold&&e.ts.some(q=>SL[q.s]&&pg.L.some(l=>l.x1-l.x0<1.5&&l.y1-l.y0>sp*2.2&&l.x0>=q.x-1.5&&l.x0<=q.x+q.w+1.5&&(Math.abs(l.y0-q.y)<sp*1.6||Math.abs(l.y1-q.y)<sp*1.6)&&!(Math.abs(l.y0-s.y0)<sp*.3&&Math.abs(l.y1-s.y4)<sp*.3)));
          const pOf=q=>{const st=Math.round((s.y4-q.y)/(sp/2))+cb[1]+cb[0]*7;const a=ev.find(t=>ACC[t.s]!=null&&t.x<q.x&&t.x>q.x-sp*2.6&&Math.abs(t.y-q.y)<sp*.45);return{st,acc:a?ACC[a.s]:null}};
          e.p=hx.map(pOf);if(e.v2h)e.p2=e.v2h.map(pOf);
          e.acc=ev.some(t=>(t.s>='\ue4a0'&&t.s<='\ue4af'&&t.s!=='\ue4a2'&&t.s!=='\ue4a3'||t.s>='\ue840'&&t.s<='\ue84f')&&Math.abs(t.x-e.x)<sp*1.2&&(t.y<s.y0||t.y>s.y4))});
        if(!E.length){const r=ev.find(t=>t.s>='\ue500'&&t.s<='\ue502'&&t.x>=m.x0&&t.x<m.x1);if(r)m._rpt=r.s.charCodeAt(0)-0xe500+1}
        m._ev=E;m._tup=tup;m._on=E.map(e=>e.x)})}
    // bar numbers at the start of a system
    const bn=above.filter(t=>!t.g&&/^\d{1,3}$/.test(t.s)&&t.x<s.x0+sp*2.5&&t.size<mainSize*.85);if(bn.length)Y.num=+bn[0].s;
    // tempo + style words (first page top)
    if(si===0){const tl=lineOf(pg.T.filter(t=>t.y<s.y0)).find(l=>/=\s*\d{2,3}/.test(l.s));if(tl){Y.M[0].tempo=+tl.s.match(/=\s*(\d{2,3})/)[1];first={tempo:tl.s}}}
    // text style line (e.g. "Con moto", "Tempo di valse") = text left of the metronome mark
    if(si===0){const mk=pg.T.find(t=>t.g&&t.s>=''&&t.s<=''&&t.y<s.y0);if(mk){const ln=lineOf(pg.T.filter(t=>t.y<s.y0&&Math.abs(t.y-mk.y-mk.size*.3)<mk.size&&t.x<mk.x));first=Object.assign(first||{},{style:ln.map(l=>l.s).join(' ')})}}});
  // check bar counts against printed bar numbers; a missing number on system 2 hints a pickup bar
  let cnt=0;SYS.forEach((Y,k)=>{if(Y.num&&k>0){const exp=Y.num-1;if(exp===cnt-1&&k===1&&!M[0].pickup){M[0].pickup=1;M[0]._pk=1}else if(exp!==cnt&&!(M[0].pickup&&exp===cnt-1))warn.push('Bar count check: line '+(k+1)+' starts at bar '+Y.num+' but I counted '+(cnt+1)+(M[0].pickup?' (with pickup)':''))}cnt+=Y.M.length});
  // fill measure lengths, meter, chords with positions
  let ts={n:4,d:4,g:''};M.forEach((m,i)=>{if(m.ts)ts=m.ts;m.ts=m.ts||ts;m.full=ts.n*4/ts.d;m.len=m.full;
});
  // pickup bar: its notes add up to less than a full bar (or the bar numbers say so); its length = the written notes
  {const m=M[0],E=m._ev||[],tot=E.reduce((a,e)=>a+(e.d<0?m.full:e.d),0),rests=E.some(e=>e.d<0||(!e.p.length&&!e.sl));
    if(!m.pickup&&M.length>2&&E.length&&!rests&&!m._rpt&&tot<m.full*.8)m.pickup=1;
    if(m.pickup)m.len=E.length&&tot>0&&tot<m.full?Math.round(tot*1000)/1000:m.full/(m.ts.d===8?m.ts.n:m.ts.n)*Math.max(1,m._on?Math.min(m._on.length,m.ts.n-1):1)}
  M.forEach(m=>{if(!m._ch)return;const mt=ciMeter(m.ts),mi=meterInfo(mt.meter,mt.g),B=mi.beats.length,unit=mi.slots/(+mt.meter.split('/')[0]*4/+mt.meter.split('/')[1]);
    const cs=m._ch.sort((a,b)=>a.x-b.x),E=m._ev||[];let tot=0;E.forEach(e=>{e.t=tot;tot+=e.d<0?m.full:e.d});
    const exact=E.length&&!m._tup&&Math.abs(tot-m.full)<0.02,sp=m.sp;
    const timeOf=x=>{if(exact){let k=0,bd=1e9;E.forEach((e,j)=>{const dd=Math.abs(e.x-x);if(dd<bd){bd=dd;k=j}});if(bd<sp*1.3)return E[k].t;
        const L=E.filter(e=>e.x<=x).pop(),R=E.find(e=>e.x>x);if(L&&R)return L.t+(R.t-L.t)*(x-L.x)/Math.max(1,R.x-L.x);if(L)return L.t+(m.full-L.t)*(x-L.x)/Math.max(1,m.x1-L.x);return 0}
      const O=m._on||[];if(O.length===B){let k=0,bd=1e9;O.forEach((ox,j)=>{if(Math.abs(ox-x)<bd){bd=Math.abs(ox-x);k=j}});return mi.beats[k]/unit}
      const a=O.length?O[0]:m.x0,f=(x-a)/Math.max(1,m.x1-a);return mi.beats[Math.max(0,Math.min(B-1,Math.round(f*B)))]/unit};
    cs.forEach((c,k)=>{let q=timeOf(c.x);if(k===0&&q<m.full*.2)q=0;m.chords.push({c:c.c,q:Math.max(0,Math.min(m.full-.01,q))})})});
  // written notes, hits and held chords, with the key signature and accidentals of the bar
  {let kf=0;const LET=[0,2,4,5,7,9,11],SH=[3,0,4,1,5,2,6];
    M.forEach((m,mi)=>{if(m.key)kf=m.key.f;const E=m._ev||[];if(m._rpt){const src=M[mi-m._rpt];if(src&&(src.wn||src.sl)){if(src.wn)m.wn=src.wn;if(src.sl)m.sl=src.sl;m._rptd=1}return}if(!E.length)return;let tot=0;E.forEach(e=>{e.t=tot;tot+=e.d<0?m.full:e.d});const k=tot>m.full*1.02&&tot<m.full*1.6?m.full/tot:1; // overfull (an unread tuplet): squeeze; short bars (pickup) stay as written
      const kacc=l=>kf>0&&SH.slice(0,kf).includes(l)?1:kf<0&&SH.slice(7+kf).includes(l)?-1:0;const bacc={};const wn=[],sl=[];
      E.forEach(e=>{const q=Math.round(e.t*k*1000)/1000,d=Math.round(Math.abs(e.d<0?m.full:e.d)*k*1000)/1000;if(e.d<0||(!e.p.length&&!e.sl))return;
        const mOf=P=>P.map(p=>{if(p.acc!=null)bacc[p.st]=p.acc;const l=((p.st%7)+7)%7,o=Math.floor(p.st/7);const a=bacc[p.st]!=null?bacc[p.st]:kacc(l);return 12*(o+1)+LET[l]+a});
        if(e.p.length&&!e.sl){wn.push({q,d,m:mOf(e.p),acc:e.acc});if(e.p2&&e.p2.length)wn.push({q,d:Math.min(Math.round(e.v2d*1000)/1000,m.full-q),m:mOf(e.p2),v2:1})}
        else if(e.sl){const pv=sl[sl.length-1];if(pv&&pv._tie&&Math.abs(pv.q+pv.d-q)<.02){pv.d=Math.round((pv.d+d)*1000)/1000;pv._tie=e.tie;return}sl.push({q,d,acc:e.acc,hold:e.hold,stem:!!e.stem,nh:true,_tie:e.tie})}});sl.forEach(e=>delete e._tie);
      if(wn.length)m.wn=wn;if(sl.length){m.sl=sl;if(!wn.length&&E.some(e=>!e.sl&&!e.p.length&&e.d>0))m.slRest=1}})}
  // tempo marks (♩ = 95) and style words written above later systems, e.g. "Boléro ♩ = 95"
  SYS.forEach((Y,k)=>{if(k===0)return;const pg=Y.pg,s=Y.s,sp=s.sp;const prev=SYS[k-1]&&SYS[k-1].pn===Y.pn?SYS[k-1].bot.y4:-1e9;
    pg.T.filter(t=>t.g&&t.s>='\ueca0'&&t.s<='\uecaf'&&t.y<s.y0&&t.y>s.y0-sp*12&&t.y>prev+sp*2.5).forEach(mk=>{
      const row=pg.T.filter(t=>!t.g&&Math.abs(t.y-mk.y)<sp*1.2);const num=row.filter(t=>t.x>mk.x&&t.x<mk.x+sp*8).map(t=>t.s).join(' ').match(/=?\s*(\d{2,3})/);if(!num)return;
      const m=Y.M.find(q=>mk.x>=q.x0-sp*2&&mk.x<q.x1)||Y.M[0];m.tempo=+num[1];const w=row.filter(t=>t.x<mk.x&&t.x>mk.x-sp*20).sort((a,b)=>a.x-b.x).map(t=>t.s).join(' ').trim();if(w)m.styleWord=w})});
  if(globalThis.CI_DBG)SYS.forEach((Y,k)=>console.log('SYS',k+1,'p'+Y.pn,'num',Y.num,Y.M.map(m=>m.x0.toFixed(0)+'-'+m.x1.toFixed(0)+(m._ch?'['+m._ch.map(c=>c.c).join(',')+']':'')).join(' ')));
  M.forEach(m=>{['_rpt','_rptd','_ch','_on','_ev','_tup','_vx','_vy','_tc','staff','x0','x1','sp','pn','sys','tsX'].forEach(k=>delete m[k])});
  let title='';{const pg=pages[0];const st=ciPdfStaves(pg)[0];const top=pg.T.filter(t=>!t.g&&(!st||t.y<st.y0-st.sp*2));if(top.length){const mx=Math.max(...top.map(t=>t.size));
    const big=top.filter(t=>t.size>mx*.92);const y0=Math.min(...big.map(t=>t.y));const row=big.filter(t=>Math.abs(t.y-y0)<mx*.5);
    const heb=row.some(t=>/[\u0590-\u05ff]/.test(t.s));const srt=row.slice().sort((a,b)=>heb?b.x-a.x:a.x-b.x);
    title=srt.map((t,i)=>{if(!i)return t.s;const p=srt[i-1];const gap=heb?p.x-(t.x+t.w):t.x-(p.x+p.w);return(gap>t.size*.18?' ':'')+t.s}).join('').trim()}}
  if(!title||/^lead$/i.test(title))title=(fname||'').replace(/\.pdf$/i,'');
  // no rhythm slashes anywhere: the written notes are the song's melody (a lead sheet), used as the optional guide melody
  let hasMel=false;if(!M.some(m=>m.sl&&m.sl.length)){M.forEach(m=>{if(m.wn){m.notes=m.wn.map(w=>({q:w.q,d:w.d,m:Math.max(...w.m)}));if(m.notes.length)hasMel=true;delete m.wn}})}
  M.forEach(m=>{m.notes=m.notes||[]});
  return{title,measures:M,kind:'pdf',styleText:first&&first.style||'',allText:'',hasMel,melPart:'PDF melody',melPdf:hasMel,warn}}
async function ciLoadPdfjs(){if(window.pdfjsLib)return window.pdfjsLib;const lib=await import('./lib/pdfjs/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='./lib/pdfjs/pdf.worker.min.mjs';window.pdfjsLib=lib;return lib}
async function ciReadPdf(file){const lib=await ciLoadPdfjs();const data=new Uint8Array(await file.arrayBuffer());const doc=await lib.getDocument({data:data.slice(0)}).promise;
  const pages=await ciPdfGeom(doc,lib.OPS);const ir=ciParsePdfPages(pages,file.name);
  // page images for the chart window (same look as the built-in songs)
  const imgs=[];for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p),vp=pg.getViewport({scale:1.8});const cv=document.createElement('canvas');cv.width=vp.width;cv.height=vp.height;
    const cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);await pg.render({canvasContext:cx,viewport:vp}).promise;imgs.push(cv.toDataURL('image/jpeg',.8))}
  ir.pages=imgs;return ir}

// ---------- Import screen (Song library ▸ Import charts) ----------
const CIDB={open(){return this._p||(this._p=new Promise((res,rej)=>{const r=indexedDB.open('jamsheet',1);r.onupgradeneeded=()=>r.result.createObjectStore('charts');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}))},
  async put(k,v){const db=await this.open();return new Promise((res,rej)=>{const tx=db.transaction('charts','readwrite');tx.objectStore('charts').put(v,k);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})},
  async get(k){const db=await this.open();return new Promise((res,rej)=>{const q=db.transaction('charts').objectStore('charts').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}};
async function ciLoadUserPages(){try{for(const s of SONGS)if(s.user&&s.pdf&&!PAGES[s.pdf]){const p=await CIDB.get(s.pdf);if(p)PAGES[s.pdf]=p}}catch(e){console.warn('chart pages',e)}}
let CI_ROWS=[];
const ciBase=n=>n.replace(/\.(pdf|mxl|musicxml|xml)$/i,'').replace(/\s*\(\d+\)$/,'').replace(/[-_ ]+(lead|score|full score|chart)$/i,'').trim().toLowerCase();
async function ciImportFiles(files){files=[...files].filter(f=>/\.(pdf|mxl|musicxml|xml)$/i.test(f.name));
  if(!files.length){alert('Choose PDF or MusicXML files (.pdf, .musicxml, .mxl, .xml).');return}
  const groups={};files.forEach(f=>{const k=ciBase(f.name);(groups[k]=groups[k]||{}).k=k;if(/\.pdf$/i.test(f.name))groups[k].pdf=f;else groups[k].xml=f});
  const add=Object.values(groups).map(g=>({g,state:'wait'}));if($('ciModal').classList.contains('on'))CI_ROWS.push(...add);else CI_ROWS=add;$('ciModal').classList.add('on');ciRender();
  for(const r of add){r.state='work';ciRender();
    try{let ir,pages=null;
      if(r.g.xml){ir=ciParseXml(await ciReadXml(r.g.xml),r.g.xml.name);if(r.g.pdf){try{const p=await ciReadPdf(r.g.pdf);pages=p.pages}catch(e){}}}
      else{ir=await ciReadPdf(r.g.pdf);pages=ir.pages}
      const R=ciBuild(ir,{fname:(r.g.xml||r.g.pdf).name});R.warn=[...(ir.warn||[]),...R.warn];R.pages=pages;
      if(r.g.xml&&!r.g.pdf)R.warn.push('No PDF with the same name: the chart window shows the bar grid only');
      if(SONGS.some(s=>!HID.includes(s.id)&&s.title.trim()===R.song.title.trim()))R.warn.push('A song with this title is already in the library: this one is added as a new song');
      Object.assign(r,R,{state:'ok',on:true})}
    catch(e){console.error(e);r.state='err';r.err=e.message||String(e)}
    ciRender()}}
function ciStyleOptions(meter,val){const g={};Object.entries(STYLES).filter(([k,v])=>v.meter===meter).forEach(([k,v])=>{(g[genreOf(v)]=g[genreOf(v)]||[]).push([k,v])});
  const keys=Object.keys(g).sort((a,b)=>GENRES.indexOf(a)-GENRES.indexOf(b));if(!keys.length)return'<option value="">No style in '+meter+' yet</option>';
  return keys.map(k=>'<optgroup label="'+k+'">'+g[k].map(([id,v])=>'<option value="'+id+'"'+(id===val?' selected':'')+'>'+v.name+'</option>').join('')+'</optgroup>').join('')}
const ciEsc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
function ciRender(){const box=$('ciList');if(!box)return;box.innerHTML='';
  CI_ROWS.forEach((r,i)=>{const d=document.createElement('div');d.className='cirow';const files=[r.g.xml&&'♫ '+r.g.xml.name,r.g.pdf&&'📄 '+r.g.pdf.name].filter(Boolean).map(ciEsc).join(' · ');
    if(r.state!=='ok'){d.innerHTML='<div class="cifiles">'+files+'</div><div class="'+(r.state==='err'?'cierr':'hint')+'">'+(r.state==='err'?'✕ Could not read this file: '+ciEsc(r.err):r.state==='work'?'Reading…':'Waiting…')+'</div>';box.appendChild(d);return}
    const s=r.song,nb=Object.keys(s.bars).length;
    d.innerHTML='<label class="cichk"><input type="checkbox" '+(r.on?'checked':'')+'></label><div class="cibody">'
      +'<input class="cititle he" value="'+ciEsc(s.title)+'" title="Song title">'
      +'<div class="cimeta"><span class="chip key">'+s.key+'</span><span class="chip">'+s.meter+'</span><label>♩ <input type="number" class="cibpm" min="30" max="260" value="'+s.bpm+'"></label>'
      +'<label>Style <select class="cisty">'+ciStyleOptions(s.meter,s.style)+'</select></label>'+(r.style&&r.style.guess?'<span class="hint">suggested by meter, please check</span>':r.style&&r.style.id?'<span class="hint">'+ciEsc(r.style.why)+'</span>':'')+'</div>'
      +'<div class="hint">'+nb+' bars · plays '+s.order.length+' bars · '+s.secs.length+' parts: '+s.secs.map(x=>ciEsc(x.n)).join(' · ')+(r.mel?' · melody '+r.mel.n+' notes for the Guide':'')+(r.pages?' · chart '+r.pages.length+' page'+(r.pages.length>1?'s':''):'')+'</div>'
      +(r.warn.length?'<div class="ciwarn">'+r.warn.map(w=>'⚠ '+ciEsc(w)).join('<br>')+'</div>':'')
      +'<div class="cifiles">'+files+'</div></div>';
    d.querySelector('input[type=checkbox]').onchange=e=>{r.on=e.target.checked;ciCount()};d.querySelector('.cititle').oninput=e=>{s.title=e.target.value};
    d.querySelector('.cibpm').onchange=e=>{const v=+e.target.value;if(v>=30&&v<=260)s.bpm=v};d.querySelector('.cisty').onchange=e=>{s.style=e.target.value;r.style={id:s.style,why:'your choice'}};
    box.appendChild(d)});
  ciCount()}
function ciCount(){const n=CI_ROWS.filter(r=>r.state==='ok'&&r.on).length,busy=CI_ROWS.some(r=>r.state==='wait'||r.state==='work');const b=$('ciAdd');
  b.disabled=!n||busy;b.textContent=busy?'Reading charts…':'Add '+n+' song'+(n===1?'':'s');$('ciShowName').textContent=showName}
async function ciCommit(){const rows=CI_ROWS.filter(r=>r.state==='ok'&&r.on);if(!rows.length)return;snap('Import charts');
  const US=LS.get('userSongs',[]);const toShow=$('ciToShow').checked;
  for(const r of rows){const s=r.song;s.title=(s.title||'').trim()||'Untitled';if(!STYLES[s.style])s.style=Object.keys(STYLES).find(k=>STYLES[k].meter===s.meter)||s.style;
    if(r.pages&&r.pages.length){s.pdf='u_'+s.id;try{await CIDB.put(s.pdf,r.pages);PAGES[s.pdf]=r.pages}catch(e){console.warn(e);delete s.pdf}}
    US.push(s);SONGS.push(s);s.origTitle=s.title;
    if(r.mel){s.mel=r.mel;s.guideOn=r.ir&&r.ir.melPdf?0:1} // the melody read from the chart travels with the song (songState() uses it)
    if(toShow)show.push(s.id)}
  LS.set('userSongs',US);try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}$('ciModal').classList.remove('on');CI_ROWS=[];renderLib();renderShow();
  if(!playing)loadSong(rows[0].song.id,true);toast('Imported '+rows.length+' song'+(rows.length>1?'s':'')+(toShow?' and added to “'+showName+'”':''))}
function ciInit(){const fi=$('ciFile');if(!fi)return;$('ciBtn').onclick=()=>fi.click();fi.onchange=e=>{const f=[...e.target.files];e.target.value='';if(f.length)ciImportFiles(f)};
  $('ciCancel').onclick=()=>{$('ciModal').classList.remove('on');CI_ROWS=[]};$('ciAdd').onclick=ciCommit;$('ciMore').onclick=()=>fi.click();
  let dz=0;const has=e=>[...(e.dataTransfer&&e.dataTransfer.types||[])].includes('Files');
  window.addEventListener('dragenter',e=>{if(!has(e))return;dz++;document.body.classList.add('cidrop')});window.addEventListener('dragleave',e=>{if(!has(e))return;if(--dz<=0){dz=0;document.body.classList.remove('cidrop')}});
  window.addEventListener('dragover',e=>{if(has(e))e.preventDefault()});
  window.addEventListener('drop',e=>{if(!has(e))return;e.preventDefault();dz=0;document.body.classList.remove('cidrop');const f=[...e.dataTransfer.files].filter(x=>/\.(pdf|mxl|musicxml|xml)$/i.test(x.name));if(f.length)ciImportFiles(f)})}
