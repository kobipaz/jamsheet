// ================= Band instruments: piano, keys (Hammond / strings), melodic, guide =================
// Samples (all CC0): VCSL Steinway B grand piano + tenor sax; VSCO 2 CE strings section, flute, trumpet, clarinet, solo violin.
// They live in snd/*.json and load only when a track needs them; the service worker keeps them for offline use.
// Hammond organ is pure synthesis: 9 drawbars as one PeriodicWave per note, percussion, key click, overdrive and a Leslie.
const BAND_CH={piano:0,keys:1,lead:2,guide:3},CH_TRACK=['piano','keys','lead','guide'];
const INSTS={
  piano:{name:'Grand piano',file:'piano',layers:1,rel:.3,att:0,wet:.32,gain:1.15,pan:.05},
  organ:{name:'Hammond organ',synth:1},
  strings:{name:'Strings',file:'strings',rel:.6,att:.22,wet:.55,gain:1.05,pan:-.1},
  flute:{name:'Flute',file:'flute',rel:.14,att:.04,wet:.42,gain:1.05,pan:.22},
  trumpet:{name:'Trumpet',file:'trumpet',rel:.12,att:.025,wet:.4,gain:.95,pan:.22},
  clarinet:{name:'Clarinet',file:'clarinet',rel:.12,att:.03,wet:.4,gain:1.05,pan:.22},
  violin:{name:'Violin',file:'violin',rel:.2,att:.06,wet:.48,gain:1,pan:.22},
  sax:{name:'Tenor sax',file:'sax',rel:.12,att:.03,wet:.38,gain:1,pan:.22}};
const KEYS_SNDS=['organ','strings'],LEAD_SNDS=['flute','trumpet','clarinet','violin','sax'],GUIDE_SNDS=['flute','trumpet','clarinet','violin','sax','piano','organ'];
// melodic range centre per instrument (MIDI)
const LEAD_C={flute:79,trumpet:70,clarinet:70,violin:76,sax:63,piano:72,organ:72};
const ORG_REG={jazz:['Jazz  88 8000 000',[8,8,8,0,0,0,0,0,0],1],soft:['Soft  80 8000 000',[8,0,8,0,0,0,0,0,0],0],ballad:['Ballad  80 6400 000',[8,0,6,4,0,0,0,0,0],0],
  gospel:['Gospel  88 8800 000',[8,8,8,8,0,0,0,0,0],1],rock:['Rock  88 8800 008',[8,8,8,8,0,0,0,0,8],0],full:['Full  88 8888 888',[8,8,8,8,8,8,8,8,8],0]};
const BND=(()=>{
  const S={},vo=[];let wave={},org=null,lastOrgOn=-1;
  const ctx=()=>SYN.ctx,vg=v=>Math.pow(Math.max(1,v)/127,1.5);
  function load(k){const I=INSTS[k];if(!I||I.synth)return Promise.resolve();if(S[k])return S[k].p;SYN.init();if(!ctx())return Promise.resolve();
    const o=S[k]={keys:[],buf:{},loop:{}};
    o.p=fetch('snd/'+I.file+'.json').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(J=>{o.loop=J.loop||{};
      return Promise.all(Object.keys(J.d).map(key=>new Promise(res=>{ctx().decodeAudioData(SYN.b64(J.d[key]),ab=>{const d=ab.getChannelData(0);let pk=0;for(let i=0;i<d.length;i++){const a=Math.abs(d[i]);if(a>pk)pk=a}
        let on=0;while(on<d.length&&Math.abs(d[on])<pk*.01)on++;o.buf[key]={b:ab,off:Math.max(0,on-40)/ab.sampleRate};res()},()=>res())})))})
      .then(()=>{o.keys=Object.keys(o.buf).filter(x=>!/s$/.test(x)).map(Number).sort((a,b)=>a-b);o.ok=true})
      .catch(e=>{delete S[k];console.warn('sound load failed',k,e)});
    return o.p}
  const ready=k=>!INSTS[k]||INSTS[k].synth||(S[k]&&S[k].ok);
  // ---------- Hammond ----------
  function organ(){if(org)return org;const c=ctx();const inp=c.createGain();inp.gain.value=.55;
    const drive=c.createWaveShaper();const cu=new Float32Array(1024);for(let i=0;i<1024;i++){const x=i/511.5-1;cu[i]=Math.tanh(1.6*x)/Math.tanh(1.6)}drive.curve=cu;drive.oversample='2x';
    inp.connect(drive);const outG=c.createGain();outG.gain.value=.9;
    // Leslie: horn (highs) and drum (lows) rotate at their own speeds: doppler (delay), tremolo (gain) and stereo movement (pan)
    const mk=(type,f,dly,am,pan)=>{const fl=c.createBiquadFilter();fl.type=type;fl.frequency.value=f;const d=c.createDelay(.05);d.delayTime.value=.006;
      const g=c.createGain();g.gain.value=1-am;const p=c.createStereoPanner?c.createStereoPanner():null;const lfo=c.createOscillator();lfo.frequency.value=.8;
      const ld=c.createGain();ld.gain.value=dly;const la=c.createGain();la.gain.value=am;lfo.connect(ld);ld.connect(d.delayTime);lfo.connect(la);la.connect(g.gain);
      drive.connect(fl);fl.connect(d);d.connect(g);if(p){const lp=c.createGain();lp.gain.value=pan;lfo.connect(lp);lp.connect(p.pan);g.connect(p);p.connect(outG)}else g.connect(outG);lfo.start();return lfo};
    const horn=mk('highpass',800,.00045,.32,.7),drum=mk('lowpass',800,.00018,.12,.35);
    outG.connect(SYN.bus.keys);const w=c.createGain();w.gain.value=.25;outG.connect(w);w.connect(SYN.rev);
    org={inp,horn,drum,outG,fast:false};leslie(false,c.currentTime);return org}
  function leslie(fast,T){const o=org;if(!o)return;o.fast=fast;const t=T||ctx().currentTime;
    o.horn.frequency.setTargetAtTime(fast?6.8:.83,t,fast?.35:.9);o.drum.frequency.setTargetAtTime(fast?5.9:.7,t,fast?1.1:1.8)}
  function regWave(reg){const id=reg.join('');if(wave[id])return wave[id];const H=[1,3,2,4,6,8,10,12,16],re=new Float32Array(17),im=new Float32Array(17);
    reg.forEach((d,i)=>{if(d>0)im[H[i]]+=Math.pow(10,-(8-d)*3/20)});return wave[id]=ctx().createPeriodicWave(re,im)}
  function orgNote(n,v,T,ch){const c=ctx(),o=organ(),R=ORG_REG[(ST.band||{}).reg||'jazz']||ORG_REG.jazz,f=440*Math.pow(2,(n-69)/12);
    const os=c.createOscillator();os.setPeriodicWave(regWave(R[1]));os.frequency.value=f/2;const g=c.createGain();const amp=.16*Math.pow(Math.max(1,v)/127,.6);
    g.gain.setValueAtTime(0,T);g.gain.linearRampToValueAtTime(amp,T+.006);os.connect(g);g.connect(o.inp);os.start(T);
    const x={s:os,g,T,ch,n,rel:.04,extra:[]};
    // percussion (single trigger, 3rd harmonic) when no other organ key is held
    if(R[2]&&!vo.some(z=>z.ch===ch&&!z.off&&z.T<T-.01)){const p=c.createOscillator(),pg=c.createGain();p.frequency.value=f*3;pg.gain.setValueAtTime(amp*.9,T);pg.gain.setTargetAtTime(0,T+.005,.16);p.connect(pg);pg.connect(o.inp);p.start(T);p.stop(T+1.2);x.extra.push(p)}
    // key click
    {const nb=c.createBuffer(1,Math.floor(c.sampleRate*.004),c.sampleRate),d=nb.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*(1-i/d.length);
      const ns=c.createBufferSource();ns.buffer=nb;const bp=c.createBiquadFilter();bp.type='bandpass';bp.frequency.value=2500+n*20;const ng=c.createGain();ng.gain.value=amp*.35;ns.connect(bp);bp.connect(ng);ng.connect(o.inp);ns.start(T)}
    return x}
  // ---------- sampled ----------
  function smp(k,n,v,T,ch,track){const o=S[k];if(!o||!o.ok){load(k);return null}const I=INSTS[k],c=ctx();
    let best=o.keys[0];for(const x of o.keys)if(Math.abs(x-n)<Math.abs(best-n)||(Math.abs(x-n)===Math.abs(best-n)&&x>n))best=x;
    let key=String(best);if(I.layers&&v<74&&o.buf[key+'s'])key+='s';const x=o.buf[key];if(!x)return null;
    const s=c.createBufferSource();s.buffer=x.b;s.playbackRate.value=Math.pow(2,(n-best)/12);
    const L=o.loop[String(best)];if(L){s.loop=true;s.loopStart=x.off+L[0];s.loopEnd=x.off+L[1]}
    const g=c.createGain(),amp=vg(v)*I.gain*(I.layers&&key.endsWith('s')?1.25:1);
    if(I.att){g.gain.setValueAtTime(0,T);g.gain.linearRampToValueAtTime(amp,T+I.att)}else g.gain.setValueAtTime(amp,T);
    let node=g;if(c.createStereoPanner){const p=c.createStereoPanner();p.pan.value=track==='guide'?-.12:I.pan;g.connect(p);node=p}
    s.connect(g);node.connect(SYN.bus[track]);if(I.wet){const w=c.createGain();w.gain.value=I.wet;node.connect(w);w.connect(SYN.rev)}
    s.start(T,x.off);const z={s,g,T,ch,n,rel:I.rel,extra:[]};s.onended=()=>{const i=vo.indexOf(z);if(i>=0)vo.splice(i,1)};return z}
  const sndOf=tr=>{const B=ST.band||{};return tr==='piano'?'piano':tr==='keys'?(B.keys||'organ'):tr==='lead'?(B.lead||'flute'):(B.guide||'flute')};
  function on(ch,n,v,T){const tr=CH_TRACK[ch],k=sndOf(tr);const z=k==='organ'?(tr==='keys'||!org?orgNote(n,v,T,ch):orgNote(n,v,T,ch)):smp(k,n,v,T,ch,tr);if(z)vo.push(z)}
  function rel(z,T){if(z.off)return;z.off=T;const t=Math.max(T,z.T+.01);try{z.g.gain.cancelScheduledValues(t);z.g.gain.setTargetAtTime(0,t,z.rel/3);z.s.stop(t+z.rel*3+.05);z.extra.forEach(e=>{try{e.stop(t+z.rel*3)}catch(_){}})}catch(e){}
    if(!z.s.onended){const s=z.s;s.onended=()=>{const i=vo.indexOf(z);if(i>=0)vo.splice(i,1)}}}
  function off(ch,n,T){let best=null;for(const z of vo)if(z.ch===ch&&z.n===n&&!z.off&&z.T<=T+.001&&(!best||z.T>best.T))best=z;if(best)rel(best,T)}
  function midi(ch,isOn,n,v,T){if(isOn)on(ch,n,v,T);else off(ch,n,T)}
  function clear(now){vo.slice().forEach(z=>{if(z.T>now+.002){try{z.s.stop()}catch(e){}z.extra.forEach(e=>{try{e.stop()}catch(_){}});const i=vo.indexOf(z);if(i>=0)vo.splice(i,1)}else{z.off=null;z.rel=Math.min(z.rel,.25);rel(z,now)}})}
  function releaseAll(T){vo.slice().forEach(z=>rel(z,T||ctx().currentTime))}
  function needed(){const B=ST.band||{},L=[];if(B.piano!==0)L.push('piano');if(B.keys&&B.keysOn!==0)L.push(B.keys);if(B.leadOn!==0)L.push(B.lead||'flute');if(B.guideOn&&ST.mel)L.push(B.guide||'flute');return L.filter(k=>INSTS[k]&&!INSTS[k].synth)}
  function prepare(){if(SND.mode==='midi'||!ST)return null;const L=needed().filter(k=>!ready(k));if(!L.length)return null;return Promise.all(L.map(load))}
  return{load,ready,midi,clear,releaseAll,leslie,prepare,needed,get org(){return org},organ}})();

// ---------- arrangement: comping, pads, melodic lines, guide melody ----------
const PIANO_OPTS=[['auto','Auto (by style)'],['pad','Sustained chords'],['beats','On the beats'],['off2','Off-beats (oom-pah)'],['back','With the backbeat'],['eighth','Eighths'],['arp','Arpeggio'],['charleston','Jazz comp'],['bossa','Bossa'],['montuno','Montuno'],['off','Off']];
Object.assign(OPTS,{piano:PIANO_OPTS,keys:[['on','On'],['off','Off']],lead:[['off','Off'],['fills','Fills into next'],['melody','Melody + fills']],guide:[['on','On'],['off','Off']]});
function autoPiano(sty){if(sty.piano&&sty.piano!=='auto')return sty.piano;const g=genreOf(sty),n=(sty.name||sty.id||'').toLowerCase();
  if(/ballad|slow/.test(n))return 'arp';if(/bossa/.test(n))return 'bossa';if(/salsa|son|mambo|cha/.test(n))return 'montuno';if(/samba/.test(n))return 'back';
  if(/half/.test(n))return 'pad';if(/rumba/.test(n))return 'back';
  return {'Waltz':'off2','Country & Folk':'off2','Tango':'beats','Jazz':'charleston','Latin':'back','Pop & Rock':'eighth','Blues & Soul':'beats'}[g]||'beats'}
function bandDefaults(s){const sty=STYLES[s.style]||{},g=genreOf(sty);
  return{piano:1,keysOn:1,keys:['Pop & Rock','Blues & Soul','Jazz','Latin','Country & Folk'].includes(g)?'organ':'strings',reg:/Jazz|Blues/.test(g)?'jazz':g==='Pop & Rock'?'rock':'ballad',leslie:'auto',
    leadOn:1,lead:['Greek','Balkan','Klezmer & European','Middle Eastern'].includes(g)?'clarinet':g==='Tango'?'violin':g==='Jazz'?'sax':g==='Latin'?'trumpet':'flute',guideOn:1,guide:'flute'}}
function secBandDef(x,i,d){const intro=/intro|interlude|outro|pre-?intro/i.test(x.n);
  return{piano:'auto',keys:(d.feel==='full'||d.back==='snare'||/^(B|C|D|Coda|Chorus)/.test(x.n))?'on':'off',lead:intro?'melody':'off',guide:'on'}}
let VOX={};
function hashR(a,b){let h=2166136261^a;h=Math.imul(h^b,16777619);h=Math.imul(h^(h>>>13),3266489909);return()=>{h=Math.imul(h^(h>>>15),2246822507);h=Math.imul(h^(h>>>13),3266489909);return((h^=h>>>16)>>>0)/4294967296}}
function voicing(c,prev,center,n4){let pcs=chordTones(c);if(!n4&&pcs.length>3&&/9|11|13/.test(c)===false)pcs=pcs;const T=pcs.slice(0,4);let best=null;
  for(let r=0;r<T.length;r++){const rot=T.slice(r).concat(T.slice(0,r));let lo=center-7;let a=lo+((rot[0]-lo)%12+12)%12;const v=[a];for(let j=1;j<rot.length;j++){let x=v[j-1]+1;x+=((rot[j]-x)%12+12)%12;v.push(x)}
    const sc=(prev&&prev.length===v.length?v.reduce((s,x,j)=>s+Math.abs(x-prev[j]),0):Math.abs(v.reduce((s,x)=>s+x,0)/v.length-center)*1.5)+Math.max(0,v[v.length-1]-(center+11))*3+Math.max(0,(center-8)-v[0])*3;
    if(!best||sc<best.sc)best={v,sc}}
  return best.v}
function scaleNotes(sec,c,lo,hi){const sc=keyScale(sec,c),o=[];for(let n=lo;n<=hi;n++)if(sc.includes(((n%12)+12)%12))o.push(n);return o}
const nearPc=(pc,center)=>{let n=center-6+((pc-(center-6))%12+12)%12;return n};
function bandEvents(p,t0,opt={}){SECP=p;if(!ST.band)return[];const tm=opt.tm||barTiming(p),bar=song.order[p],sec=secOf(bar),S=ST.secs[sec.n],B=ST.band;if(!S||S.drums==='skip')return[];
  const sty=styleOf(),nS=sty.slots,bt=sty.beats,FX=FEELX(),kx={double:2,half:.5}[FX]||1,SH=song.short&&song.short[bar],nW=SH||nS;
  const W=i=>{const x=i*kx,a=Math.floor(x),f=x-a;return tm.T(a)+(f?f*(tm.T(a+1)-tm.T(a)):0)};
  const nbP=nextPlayable(p+1),last=nbP>=song.order.length&&!opt.noEnd,nb=song.order[nbP];
  const trans=(opt.seg?opt.seg==='fill':nbP<song.order.length)&&nb!=null&&(nb!==bar+1||song.secs.some(s=>s.a===nb));
  const span=sec.b-sec.a+1,kk=(bar-sec.a)/Math.max(1,span-1),dl=S.dyn==='cresc'?.78+kk*.22:S.dyn==='dim'?1-kk*.22:(DYN[S.dyn]||.9),fv={light:.88,normal:1,full:1.08}[S.feel]||1;
  const ev=[],fr=opt.noEnd?null:tm.ferm,lastB=bt.filter(b=>b<nW).slice(-1)[0],cut=opt.cutAt!=null?opt.cutAt:fr?lastB:nW;
  const N=(tr,n,v,i,l)=>{const t=t0+W(i),len=Math.max(40,W(i+l)-W(i)-8);ev.push({t,v:v*dl*fv,len,slot:i,fn:(tt,vv,ll)=>note(BAND_CH[tr],Math.round(n),vv,tt,ll,tr)})};
  const NT=(tr,n,v,t,len)=>ev.push({t,v:v*dl*fv,len,fn:(tt,vv,ll)=>note(BAND_CH[tr],Math.round(n),vv,tt,ll,tr)});
  const cl=chordList0(bar),chAt=i=>{let c=cl.length?cl[0].c:null;cl.forEach(x=>{if(x.slot<=i)c=x.c});return c};
  const changes=cl.filter(x=>x.slot>0&&x.slot<cut).map(x=>x.slot);
  const holdLen=fr?(fr.hold>0?(tm.T(nS)-tm.T(lastB))+fr.hold*tm.beat:60000):0;
  const RD=rdPhase(sty,(sty.bars||1)>1?(((bar-sec.a)%sty.bars)+sty.bars)%sty.bars:0);
  // Leslie: fast in full sections when on Auto
  if(B.keys==='organ'&&S.keys==='on'&&B.keysOn!==0&&sndOn()){const fast=B.leslie==='fast'||(B.leslie==='auto'&&S.feel==='full');ev.push({t:t0,v:1,fn:tt=>{BND.organ();if(BND.org&&BND.org.fast!==fast)BND.leslie(fast,SYN.at(tt))}})}
  // ---- final bar of the song: one long chord ----
  if(last){const c=cl.length?cl[0].c:null;if(!c)return ev;const L=Math.max(2500,tm.T(nS)*1.3);
    if(B.piano!==0&&S.piano!=='off'){const v=voicing(c,VOX.piano,64);v.forEach(n=>NT('piano',n,74,t0,L));NT('piano',nearPc(rootPc(c),46),70,t0,L)}
    if(B.keysOn!==0&&S.keys==='on')voicing(c,VOX.keys,B.keys==='organ'?62:64).forEach(n=>NT('keys',n,70,t0,L));
    if(B.leadOn!==0&&S.lead!=='off')NT('lead',nearPc(rootPc(c),LEAD_C[B.lead]||76),72,t0,L);
    guide();return ev}
  // ---- piano ----
  if(B.piano!==0&&S.piano&&S.piano!=='off'&&cl.length){let kind=S.piano==='auto'?autoPiano(sty):S.piano;if(kx!==1&&['back','bossa','montuno','eighth','charleston'].includes(kind))kind='pad';
    const bl=bt.filter(b=>b<nW),bLen=i=>((bl[i+1]!=null?bl[i+1]:nW)-bl[i]);let H=[];
    if(kind==='pad'){H=[{s:0,l:nW,v:64}]}
    else if(kind==='beats')bl.forEach((b,i)=>H.push({s:b,l:Math.max(1,bLen(i)*.55),v:i?60:70}));
    else if(kind==='off2')bl.forEach((b,i)=>{if(i)H.push({s:b,l:Math.max(1,bLen(i)*.5),v:60})});
    else if(kind==='back'){const st=new Set();RD.drums.filter(x=>x.role==='back').forEach(x=>x.v.forEach((v,i)=>{if(v>=55&&i<nW)st.add(i)}));if(!st.size)bl.forEach((b,i)=>{if(i)st.add(b)});[...st].sort((a,b)=>a-b).forEach(i=>H.push({s:i,l:2,v:64}))}
    else if(kind==='eighth'){for(let i=0;i<nW;i+=2)H.push({s:i,l:1.6,v:bl.includes(i)?64:52})}
    else if(kind==='charleston'){H.push({s:0,l:3,v:68});if(bl[1]!=null)H.push({s:bl[1]+Math.round(bLen(1)/2),l:2,v:62})}
    else if(kind==='bossa'){(nW===16?(((bar-sec.a)%2)?[2,8,14]:[0,6,10]):bl.filter((b,i)=>i)).forEach(i=>H.push({s:i,l:2,v:60}))}
    else if(kind==='montuno'){H.push({s:0,l:1.5,v:64});for(let i=2;i<nW;i+=4)H.push({s:i,l:1.5,v:58})}
    else if(kind==='arp'){for(let i=0;i<nW;i+=2)H.push({s:i,l:3,v:i===0?60:52,arp:1})}
    if(kind!=='arp')changes.forEach(c=>{if(!H.some(h=>h.s===c))H.push({s:c,l:kind==='pad'?nW-c:2,v:62})});
    H.sort((a,b)=>a.s-b.s);if(kind==='pad')H.forEach((h,j)=>{h.l=(H[j+1]?H[j+1].s:nW)-h.s});
    let k=0;H.filter(h=>h.s<cut).forEach(h=>{const c=chAt(h.s);if(!c)return;const v=voicing(c,VOX.piano,64);VOX.piano=v;
      if(h.arp){const seq=[v[0]-12,v[0],v[1],v[2],v[v.length-1]+(v.length>3?0:12),v[2],v[1],v[0]];N('piano',seq[k%seq.length],h.v,h.s,Math.min(h.l,cut-h.s));k++;return}
      v.forEach(n=>N('piano',n,h.v,h.s,Math.min(h.l,cut-h.s)));if(kind==='pad'||(kind==='charleston'&&h.s===0))N('piano',nearPc(rootPc(c),48),h.v*.85,h.s,Math.min(h.l,cut-h.s))})
    if(fr){const c=chAt(lastB);if(c)voicing(c,VOX.piano,64).forEach(n=>NT('piano',n,68,t0+W(lastB),holdLen))}}
  // ---- keys: sustained chords (organ or strings) ----
  const keysOn=sty.keys==='on'?true:sty.keys==='off'?false:S.keys==='on';
  if(B.keysOn!==0&&keysOn&&cl.length){const pts=[0,...changes].filter(i=>i<cut);
    pts.forEach((s,j)=>{const c=chAt(s),e=pts[j+1]!=null?pts[j+1]:cut;const ctr=B.keys==='organ'?62:66;const v=voicing(c,VOX.keys,ctr);VOX.keys=v;const vel=B.keys==='organ'?82:70;
      v.forEach(n=>N('keys',n,vel,s,e-s));if(B.keys==='strings')N('keys',nearPc(rootPc(c),50),vel*.9,s,e-s)});
    if(fr){const c=chAt(lastB);if(c)voicing(c,VOX.keys,62).forEach(n=>NT('keys',n,74,t0+W(lastB),holdLen))}}
  // ---- melodic instrument ----
  if(B.leadOn!==0&&S.lead&&S.lead!=='off'&&cl.length){const L=B.lead||'flute',ctr=LEAD_C[L]||76,sc=scaleNotes(sec,chAt(0),ctr-9,ctr+9);
    const rnd=hashR(bar*31+3,(song.id||'').length*7+sec.a);const inPh=((bar-sec.a)%4+4)%4;
    const fillNow=trans&&!fr&&!last&&nb!=null;let endAt=cut;
    if(fillNow){const nc=(chordList0(nb)[0]||{}).c;if(nc){const tgt=nearPc(rootPc(nc),ctr);const bl=bt.filter(b=>b<nW);const st=bl.length>2?bl[bl.length-2]:bl[bl.length-1];endAt=Math.min(cut,st);
      const steps=Math.max(2,Math.floor((nW-st)/2)),run=[];let idx=sc.findIndex(x=>x>=tgt);if(idx<0)idx=sc.length-1;for(let j=steps;j>=1;j--)run.push(sc[Math.max(0,idx-j)]);
      run.forEach((n,j)=>N('lead',n,62+j*5,st+j*((nW-st)/steps),(nW-st)/steps*.9));
      ev.push({t:t0+W(nW),v:82*dl*fv,len:Math.max(300,tm.beat*1.6),fn:(tt,vv,ll)=>note(BAND_CH.lead,tgt,vv,tt,ll,'lead')})}}
    if(S.lead==='melody'){const bl=bt.filter(b=>b<endAt);const end=inPh===3||bar===sec.b;let prev=VOX.lead||ctr;
      // phrase contour (4 bars): rise to a peak in bar 3, come down and rest on a chord tone
      const cont=x=>ctr-4+8*Math.sin(Math.PI*Math.min(1,x/3.2));
      const ctAt=(c,tg,avoid)=>{const ct=chordTones(c);let best=null;for(let n=Math.round(tg)-7;n<=Math.round(tg)+7;n++){if(!ct.includes(((n%12)+12)%12))continue;const s=Math.abs(n-tg)+(n===avoid?3:0)+rnd()*1.5;if(!best||s<best.s)best={n,s}}return best?best.n:Math.round(tg)};
      const notes=[];
      bl.forEach((b,i)=>{const len=((bl[i+1]!=null?bl[i+1]:endAt)-b),x=inPh+b/nW,c=chAt(b);if(end&&i>0)return;
        const strong=i===0||(bl.length>=4&&i===2)||(bl.length===3&&i===0);const tg=cont(x);
        if(end){const r=nearPc(rootPc(c),Math.round(tg)),t3=ctAt(c,tg,-1);notes.push([b,endAt-b,Math.abs(r-prev)<=5?r:t3,72]);prev=notes[0][2];return}
        let n;if(strong)n=ctAt(c,(tg+prev)/2,prev);else{const j=sc.reduce((bi,x,k)=>Math.abs(x-tg)<Math.abs(sc[bi]-tg)?k:bi,0);const pj=sc.reduce((bi,x,k)=>Math.abs(x-prev)<Math.abs(sc[bi]-prev)?k:bi,0);
          const dir=j>pj?1:j<pj?-1:(rnd()<.5?1:-1);n=sc[Math.max(0,Math.min(sc.length-1,pj+dir))]}
        if(len>=4&&!strong&&rnd()<.5){const pj=sc.indexOf(n),n2=sc[Math.max(0,Math.min(sc.length-1,pj+(cont(x+.1)>n?1:-1)))]||n;notes.push([b,len/2,n,62],[b+len/2,len/2,n2,58]);prev=n2}
        else if(len>=6&&strong&&rnd()<.35){notes.push([b,len*.75,n,72],[b+len*.75,len*.25,sc[Math.max(0,sc.indexOf(n)+1)]||n,58]);prev=n}
        else{notes.push([b,len,n,strong?72:62]);prev=n}});
      notes.forEach(([s,l,n,v])=>N('lead',n,v,s,l*.95));VOX.lead=prev}
    if(fr&&S.lead==='melody'){const c=chAt(lastB);if(c)NT('lead',nearPc(rootPc(c),ctr),70,t0+W(lastB),holdLen)}}
  guide();
  function guide(){if(!B.guideOn||!ST.mel||S.guide==='off')return;const M=ST.mel.bars[bar];if(!M)return;const tr=ST.transpose||0;
    M.forEach(([q,d,m])=>{const s=q*4;if(s>=nW+.01)return;N('guide',m+tr,80,s,Math.max(.5,d*4*.97))})}
  return ev}
function bandEnding(p,t0,tm){const sty=styleOf(),nS=sty.slots,bar=song.order[p],sec=secOf(bar),S=ST.secs[sec.n],B=ST.band||{},ev=[];
  const ton=((sec.ton!=null?sec.ton:song.ton)+ST.transpose+120)%12,c=NOTES[ton]+(song.minor&&!sec.maj?'m':''),t=t0+tm.T(nS),L=Math.max(2200,tm.T(nS)*1.2),dv=DYN[S.dyn]||.9;
  const NT=(tr,n,v)=>ev.push({t,v:v*dv,len:L,fn:(tt,vv,ll)=>note(BAND_CH[tr],Math.round(n),vv,tt,ll,tr)});
  const cc=c.replace(/^([A-G])b/,(m,x)=>x+'b');const r=ton-ST.transpose;
  const tones=chordTones(NOTES[((r%12)+12)%12]+(song.minor&&!sec.maj?'m':''));
  const vc=(ctr)=>{const v=voicing(NOTES[((r%12)+12)%12]+(song.minor&&!sec.maj?'m':''),null,ctr);return v};
  if(B.piano!==0&&S.piano!=='off'){vc(64).forEach(n=>NT('piano',n,80));NT('piano',nearPc(ton,46),74)}
  if(B.keysOn!==0&&S.keys==='on')vc(62).forEach(n=>NT('keys',n,74));
  if(B.leadOn!==0&&S.lead!=='off')NT('lead',nearPc(ton,LEAD_C[B.lead]||76),76);
  return ev}

// ---------- MusicXML melody import (Guide track) ----------
async function unzipFirstXml(u8){const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);let e=u8.length-22;while(e>=0&&dv.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw new Error('Not a zip');
  const cnt=dv.getUint16(e+10,true);let o=dv.getUint32(e+16,true);const files={};
  for(let i=0;i<cnt;i++){if(dv.getUint32(o,true)!==0x02014b50)break;const m=dv.getUint16(o+10,true),cs=dv.getUint32(o+20,true),nl=dv.getUint16(o+28,true),xl=dv.getUint16(o+30,true),kl=dv.getUint16(o+32,true),lo=dv.getUint32(o+42,true);
    const name=new TextDecoder().decode(u8.subarray(o+46,o+46+nl));files[name]={m,cs,lo};o+=46+nl+xl+kl}
  const rd=async n=>{const f=files[n];const l=f.lo,ds=l+30+dv.getUint16(l+26,true)+dv.getUint16(l+28,true),raw=u8.subarray(ds,ds+f.cs);
    if(f.m===0)return new TextDecoder().decode(raw);const st=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));return await new Response(st).text()};
  let main=null;if(files['META-INF/container.xml']){const c=await rd('META-INF/container.xml');const m=c.match(/full-path="([^"]+)"/);if(m&&files[m[1]])main=m[1]}
  if(!main)main=Object.keys(files).find(n=>/\.(xml|musicxml)$/i.test(n)&&!/^META-INF/.test(n));if(!main)throw new Error('No MusicXML inside');return rd(main)}
function parseMelody(txt){const doc=new DOMParser().parseFromString(txt,'application/xml');const parts=[...doc.querySelectorAll('part')];if(!parts.length)throw new Error('No music found in the file');
  const names={};doc.querySelectorAll('score-part').forEach(sp=>{names[sp.id]=(sp.querySelector('part-name')||{}).textContent||sp.id});
  const part=parts.find(pt=>/voice|vocal|melod|lead|sing|flute|violin|soprano/i.test(names[pt.id]||''))||parts[0];
  const STEP={C:0,D:2,E:4,F:5,G:7,A:9,B:11};let div=1,trans=0,bar=0,last=null,v1=null,count=0;const bars={};
  part.querySelectorAll(':scope>measure').forEach(m=>{const pick=m.getAttribute('implicit')==='yes'&&bar===0;const mb=pick?0:++bar;let pos=0;
    [...m.children].forEach(el=>{const tg=el.tagName,num=sel=>{const x=el.querySelector(sel);return x?+x.textContent:0};
      if(tg==='attributes'){if(el.querySelector('divisions'))div=num('divisions');if(el.querySelector('transpose'))trans=num('transpose chromatic')+12*num('transpose octave-change')}
      else if(tg==='backup')pos-=num('duration');else if(tg==='forward')pos+=num('duration');
      else if(tg==='note'){if(el.querySelector('grace')||el.querySelector('cue'))return;const d=num('duration');if(el.querySelector('chord'))return;
        const voice=(el.querySelector('voice')||{}).textContent||'1';if(v1==null)v1=voice;const staff=(el.querySelector('staff')||{}).textContent||'1';
        if(voice===v1&&staff==='1'){const pt=el.querySelector('pitch');if(pt){const midi=12*(num('pitch octave')+1)+STEP[(pt.querySelector('step')||{}).textContent||'C']+num('pitch alter')+trans;
            const ties=[...el.querySelectorAll('tie')].map(t=>t.getAttribute('type'));
            if(ties.includes('stop')&&last&&last.m===midi){last.d+=d/div}else{const n={q:(mb===0?pos-0:pos)/div,d:d/div,m:midi,b:mb};(bars[mb]=bars[mb]||[]).push(n);last=n;count++}}
          else last=null;pos+=d}}})});
  delete bars[0];const out={};for(const b in bars)out[b]=bars[b].map(n=>[Math.round(n.q*1000)/1000,Math.round(n.d*1000)/1000,n.m]);
  return{bars:out,n:count,part:names[part.id]||'part 1',measures:bar}}
async function importMelody(file){try{const u8=new Uint8Array(await file.arrayBuffer());const txt=u8[0]===0x50&&u8[1]===0x4b?await unzipFirstXml(u8):new TextDecoder().decode(u8);
    const mel=parseMelody(txt);if(!mel.n)throw new Error('No melody notes found in the first part');snap('Import melody');ST.mel=Object.assign(mel,{file:file.name});ST.band.guideOn=1;saveSong();buildBand();
    toast('Melody imported: '+mel.n+' notes in '+mel.measures+' bars ('+mel.part+')');BND.load(ST.band.guide||'flute')}
  catch(e){alert('Could not read this MusicXML file: '+e.message)}}
