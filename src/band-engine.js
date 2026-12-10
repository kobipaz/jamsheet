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
  sax:{name:'Tenor sax',file:'sax',rel:.12,att:.03,wet:.38,gain:1,pan:.22},
  upright:{name:'Upright piano',file:'upright',layers:1,rel:.28,att:0,wet:.3,gain:1.7,pan:.05},
  rhodes:{name:'Electric piano (Rhodes)',synth:'rhodes'},
  wurli:{name:'Electric piano (Wurli)',synth:'wurli'},
  epfm:{name:'FM electric piano',file:'epfm',layers:1,rel:.3,att:0,wet:.3,gain:.92,pan:.05},
  clav:{name:'Clavinet',file:'clav',rel:.08,att:0,wet:.2,gain:.72,pan:.08},
  vibes:{name:'Vibraphone',file:'vibes',rel:.5,att:0,wet:.45,gain:.68,pan:.15},
  pipe:{name:'Church organ',file:'pipe',rel:.35,att:.06,wet:.6,gain:.72,pan:-.05},
  pad:{name:'Synth pad',synth:'pad'},
  harmonica:{name:'Harmonica',file:'harmonica',rel:.12,att:.03,wet:.35,gain:1.3,pan:.22}};
const PIANO_SNDS=['piano','upright','rhodes','wurli','epfm','clav','vibes'],KEYS_SNDS=['organ','strings','pad','pipe','rhodes'],LEAD_SNDS=['flute','trumpet','clarinet','violin','sax','harmonica','vibes'],GUIDE_SNDS=['flute','trumpet','clarinet','violin','sax','harmonica','vibes','piano','rhodes','organ'];
// melodic range centre per instrument (MIDI)
const LEAD_C={flute:79,trumpet:70,clarinet:70,violin:76,sax:63,piano:72,organ:72,harmonica:72,vibes:74,rhodes:72};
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
    const os=c.createOscillator();os.setPeriodicWave(regWave(R[1]));os.frequency.value=f/2;const g=c.createGain();const amp=.2*Math.pow(Math.max(1,v)/127,.6);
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
  const sndOf=tr=>{const B=ST.band||{};return tr==='piano'?(B.pianoSnd||'piano'):tr==='keys'?(B.keys||'organ'):tr==='lead'?(B.lead||'flute'):(B.guide||'flute')};
  function on(ch,n,v,T){const tr=CH_TRACK[ch],k=sndOf(tr),I=INSTS[k]||{};const z=k==='organ'?orgNote(n,v,T,ch):I.synth?synth(I.synth,n,v,T,ch,tr):smp(k,n,v,T,ch,tr);if(z)vo.push(z)}
  // ---------- synthesized electric pianos and pad ----------
  let epBus=null;
  function ep(){if(epBus)return epBus;const c=ctx(),inp=c.createGain(),trem=c.createGain(),lfo=c.createOscillator(),ld=c.createGain();lfo.frequency.value=4.6;ld.gain.value=.18;trem.gain.value=.82;lfo.connect(ld);ld.connect(trem.gain);lfo.start();
    inp.connect(trem);let node=trem;if(c.createStereoPanner){const p=c.createStereoPanner(),lp=c.createGain();lp.gain.value=.45;lfo.connect(lp);lp.connect(p.pan);trem.connect(p);node=p}
    epBus={inp,node,dest:{}};return epBus}
  function synth(kind,n,v,T,ch,tr){const c=ctx(),f=440*Math.pow(2,(n-69)/12),vv=Math.max(1,v)/127,out=c.createGain(),x={s:null,g:out,T,ch,n,rel:.18,extra:[]};
    let dest=SYN.bus[tr];if(kind!=='pad'){const b=ep();if(!b.dest[tr]){b.node.connect(SYN.bus[tr]);const w=c.createGain();w.gain.value=.28;b.node.connect(w);w.connect(SYN.rev);b.dest[tr]=1}dest=b.inp}
    if(kind==='pad'){x.rel=.9;const lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1400+f*.6;lp.Q.value=.6;
      [-7,7,0].forEach((d,i)=>{const o=c.createOscillator();o.type=i<2?'sawtooth':'triangle';o.frequency.value=f*(i===2?.5:1);o.detune.value=d;o.connect(lp);o.start(T);if(!x.s)x.s=o;else x.extra.push(o)});
      lp.connect(out);out.gain.setValueAtTime(0,T);out.gain.linearRampToValueAtTime(.07*vv,T+.45);out.connect(dest);const w=c.createGain();w.gain.value=.6;out.connect(w);w.connect(SYN.rev);return x}
    // FM electric piano: sine carrier, sine modulator (ratio 1) whose depth falls quickly = the "bark"; a faint high tine on top
    const car=c.createOscillator(),mod=c.createOscillator(),mg=c.createGain();car.frequency.value=f;mod.frequency.value=f*(kind==='wurli'?1:1);
    const I0=(kind==='wurli'?2.6:1.6+1.8*vv)*f,I1=(kind==='wurli'?.9:.25)*f;mg.gain.setValueAtTime(I0,T);mg.gain.setTargetAtTime(I1,T,kind==='wurli'?.25:.12);mod.connect(mg);mg.connect(car.frequency);
    const amp=(kind==='wurli'?.19:.23)*Math.pow(vv,1.2);out.gain.setValueAtTime(0,T);out.gain.linearRampToValueAtTime(amp,T+.003);out.gain.setTargetAtTime(amp*.45,T+.003,kind==='wurli'?.6:1.1);
    car.connect(out);car.start(T);mod.start(T);x.s=car;x.extra.push(mod);
    if(kind==='rhodes'){const t=c.createOscillator(),tg=c.createGain();t.frequency.value=f*7.1;tg.gain.setValueAtTime(amp*.12*vv,T);tg.gain.setTargetAtTime(0,T,.05);t.connect(tg);tg.connect(out);t.start(T);t.stop(T+.5)}
    if(kind==='wurli'){const ws=c.createWaveShaper(),cu=new Float32Array(256);for(let i=0;i<256;i++){const a=i/127.5-1;cu[i]=Math.tanh(2.2*a)/Math.tanh(2.2)}ws.curve=cu;car.disconnect();car.connect(ws);ws.connect(out)}
    out.connect(dest);return x}
  function rel(z,T){if(z.off)return;z.off=T;const t=Math.max(T,z.T+.01);try{z.g.gain.cancelScheduledValues(t);z.g.gain.setTargetAtTime(0,t,z.rel/3);z.s.stop(t+z.rel*3+.05);z.extra.forEach(e=>{try{e.stop(t+z.rel*3)}catch(_){}})}catch(e){}
    if(!z.s.onended){const s=z.s;s.onended=()=>{const i=vo.indexOf(z);if(i>=0)vo.splice(i,1)}}}
  function off(ch,n,T){let best=null;for(const z of vo)if(z.ch===ch&&z.n===n&&!z.off&&z.T<=T+.001&&(!best||z.T>best.T))best=z;if(best)rel(best,T)}
  function midi(ch,isOn,n,v,T){if(isOn)on(ch,n,v,T);else off(ch,n,T)}
  function clear(now){vo.slice().forEach(z=>{if(z.T>now+.002){try{z.s.stop()}catch(e){}z.extra.forEach(e=>{try{e.stop()}catch(_){}});const i=vo.indexOf(z);if(i>=0)vo.splice(i,1)}else{z.off=null;z.rel=Math.min(z.rel,.25);rel(z,now)}})}
  function releaseAll(T){vo.slice().forEach(z=>rel(z,T||ctx().currentTime))}
  function needed(){const B=ST.band||{},L=[];if(B.piano!==0)L.push(B.pianoSnd||'piano');if(B.keys&&B.keysOn!==0)L.push(B.keys);if(B.leadOn!==0)L.push(B.lead||'flute');if(B.guideOn&&ST.mel)L.push(B.guide||'flute');return L.filter(k=>INSTS[k]&&!INSTS[k].synth)}
  function prepare(){if(SND.mode==='midi'||!ST)return null;const L=needed().filter(k=>!ready(k));if(!L.length)return null;return Promise.all(L.map(load))}
  // Export: keep the live organ and voices aside while rendering offline
  let kept=null;function swap(on){if(on){if(kept)return;kept={org,wave,epBus,vo:vo.splice(0)};org=null;wave={};epBus=null}else if(kept){org=kept.org;wave=kept.wave;epBus=kept.epBus;vo.length=0;vo.push(...kept.vo);kept=null}}
  return{load,ready,midi,clear,releaseAll,leslie,prepare,needed,swap,get org(){return org},organ}})();

// ---------- arrangement: comping, pads, melodic lines, guide melody ----------
Object.assign(OPTS,{piano:null,keys:[['on','On'],['off','Off']],lead:[['off','Off'],['fills','Fills into next part'],['melody','Melody + fills']],guide:[['on','On'],['off','Off']]});
function pianoOpts(r){return[['auto','Style pattern'],...COMP_LIB.filter(c=>compFits(c,r)).map(c=>[c.id,c.name]),['off','Off']]}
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
  const trans=(opt.seg?opt.seg==='fill':nbP<song.order.length)&&nb!=null&&secOf(nb)!==sec;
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
    if(B.keysOn!==0&&S.keys==='on')voicing(c,VOX.keys,B.keys==='organ'?69:66).forEach(n=>NT('keys',n,70,t0,L));
    if(B.leadOn!==0&&S.lead!=='off')NT('lead',nearPc(rootPc(c),LEAD_C[B.lead]||76),72,t0,L);
    guide();return ev}
  // ---- piano and keys: patterns from the comping library (style) or the section override ----
  const ORGC=69;
  const comp=(tr,over,ctr,baseV)=>{const P=compPat(sty,tr,over),nb=P.bars.length,str=P.bars[(((bar-sec.a)%nb)+nb)%nb]||'';const k2=nW/nS;
    let H=[];for(let i=0;i<Math.min(str.length,nS);i++){const ch=str[i];if(ch==='.'||ch===' '||ch==='-')continue;const s2=Math.round(i*k2);if(s2>=nW)continue;H.push({s:s2,ch})}
    if(P.play!=='arp')changes.forEach(c=>{if(!H.some(h=>h.s===c&&h.ch!=='L'&&h.ch!=='5'))H.push({s:c,ch:'c'})});
    H.sort((x,y)=>x.s-y.s);const nextAfter=j=>{for(let q=j+1;q<H.length;q++)if(H[q].s>H[j].s)return H[q].s;return nW};let k=0;
    H.forEach((h,j)=>{if(h.s>=cut)return;const c=chAt(h.s);if(!c)return;const gap=Math.min(nextAfter(j),cut)-h.s,l=P.len==='legato'?gap:Math.min(gap,1.6);
      const v=(h.ch==='C'?baseV+8:h.ch==='c'?baseV-6:baseV);
      if(h.ch==='L'||h.ch==='5'){const pc=h.ch==='L'?bassPcOf(c):chordTones(c)[2];N(tr,nearPc(pc,tr==='piano'?45:48),baseV,h.s,Math.max(l,1.6));return}
      const vc=voicing(c,VOX[tr],ctr);VOX[tr]=vc;
      if(P.play==='arp'){const seq=[vc[0]-12,vc[0],vc[1],vc[2],vc[vc.length-1]+(vc.length>3?0:12),vc[2],vc[1],vc[0]];N(tr,seq[k%seq.length],v-4,h.s,Math.max(l,2));k++;return}
      vc.forEach(n=>N(tr,n,v,h.s,l))});
    if(fr){const c=chAt(lastB);if(c)voicing(c,VOX[tr],ctr).forEach(n=>NT(tr,n,baseV,t0+W(lastB),holdLen))}};
  if(B.piano!==0&&S.piano&&S.piano!=='off'&&cl.length)comp('piano',S.piano==='auto'?null:S.piano,64,64);
  const keysOn=sty.keys==='on'?true:sty.keys==='off'?false:S.keys==='on';
  if(B.keysOn!==0&&keysOn&&cl.length){comp('keys',null,B.keys==='organ'?ORGC:66,B.keys==='organ'?84:70);
    if(B.keys==='strings'){const c=chAt(0);if(c)N('keys',nearPc(rootPc(c),50),62,0,Math.min(cut,nW))}}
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
  if(B.keysOn!==0&&S.keys==='on')vc(B.keys==='organ'?69:66).forEach(n=>NT('keys',n,74));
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

// ---------- Comping library (piano + keys patterns, like the rhythm library) ----------
// One bar per string, '|' between bars. Each character is one grid step (16th, or 8th in /8 meters):
//  C = chord (accent)  c = chord (soft)  L = left hand root  5 = left hand fifth  . = nothing
// len: short = detached hits, legato = held until the next hit.  play: chords | arp (one note of the chord per hit)
const COMP_LIB=[
  {id:'g_sustain',name:'Sustained chords',genre:'Any meter',gen:'sustain',len:'legato'},
  {id:'g_beats',name:'Chords on the beats / groups',genre:'Any meter',gen:'beats',len:'short'},
  {id:'g_oompah',name:'Oom-pah (bass + chords)',genre:'Any meter',gen:'oompah',len:'short'},
  {id:'g_off',name:'Off-beats (after the 1)',genre:'Any meter',gen:'off',len:'short'},
  {id:'g_arp',name:'Arpeggio',genre:'Any meter',gen:'arp',play:'arp',len:'legato'},
  {id:'pop8',name:'Pop eighths',genre:'Pop & Rock',slots:16,p:'C.c.c.c.C.c.c.c.',len:'short'},
  {id:'popballad',name:'Ballad arpeggio',genre:'Pop & Rock',slots:16,p:'C.c.c.c.C.c.c.c.',play:'arp',len:'legato'},
  {id:'rockback',name:'Rock backbeat stabs',genre:'Pop & Rock',slots:16,p:'C...C.......C...',len:'short'},
  {id:'halfpad',name:'Half notes',genre:'Pop & Rock',slots:16,p:'C.......C.......',len:'legato'},
  {id:'funk16',name:'Funk 16ths',genre:'Blues & Soul',slots:16,p:'C..c..C...c.C..c',len:'short'},
  {id:'gospel',name:'Gospel push',genre:'Blues & Soul',slots:16,p:'C.....c.C.....c.',len:'legato'},
  {id:'shuffle',name:'Shuffle triplets',genre:'Blues & Soul',slots:24,p:'C.c.c.C.c.c.C.c.c.C.c.c.',len:'short'},
  {id:'slow128',name:'12/8 ballad',genre:'Blues & Soul',slots:24,p:'C.c.c.c.c.c.C.c.c.c.c.c.',play:'arp',len:'legato'},
  {id:'country',name:'Boom-chick',genre:'Country & Folk',slots:16,p:'L...C...5...C...',len:'short'},
  {id:'charleston',name:'Charleston',genre:'Jazz',slots:16,p:'C.....c.........',len:'short'},
  {id:'jazz2',name:'Jazz comp (2 bars)',genre:'Jazz',slots:16,p:'C.....c.........|....c.......c...',len:'short'},
  {id:'jazzballad',name:'Jazz ballad',genre:'Jazz',slots:16,p:'C.......c.......',len:'legato'},
  {id:'bossa',name:'Bossa nova (2 bars)',genre:'Latin',slots:16,p:'C..c..c...c..c..|..c..c..c..c....',len:'short'},
  {id:'samba',name:'Samba (2 bars)',genre:'Latin',slots:16,p:'C.c..c.c.c..c.c.|.c.c..c.c.c..c.c',len:'short'},
  {id:'montuno',name:'Salsa montuno (2 bars)',genre:'Latin',slots:16,p:'C.c.c.c.c.c.c.c.|c.c.c.c.c.c.c.c.',play:'arp',len:'short'},
  {id:'chacha',name:'Cha-cha',genre:'Latin',slots:16,p:'C...c...C...c.c.',len:'short'},
  {id:'rumba',name:'Rumba 3+3+2',genre:'Latin',slots:16,p:'C..c..C.C..c..C.',len:'short'},
  {id:'tango',name:'Tango marcato',genre:'Tango',slots:16,p:'C...C...C...C...',len:'short'},
  {id:'milonga',name:'Milonga 3+3+2',genre:'Tango',slots:16,p:'C..c..c.C..c..c.',len:'short'},
  {id:'maqsum',name:'Maqsum',genre:'Middle Eastern',slots:16,p:'C.c...c.C...c...',len:'short'},
  {id:'baladi',name:'Baladi',genre:'Middle Eastern',slots:16,p:'C.C...c.C...c...',len:'short'},
  {id:'klezoom',name:'Klezmer oom-pah',genre:'Klezmer & European',slots:16,p:'L...c...5...c...',len:'short'},
  {id:'waltz',name:'Waltz oom-pah-pah',genre:'Waltz',slots:12,p:'L...c...c...',len:'short'},
  {id:'jazzwaltz',name:'Jazz waltz',genre:'Waltz',slots:12,p:'C.....c.....',len:'short'},
  {id:'waltzpad',name:'Waltz sustained',genre:'Waltz',slots:12,p:'C...........',len:'legato'},
  {id:'polka',name:'2/4 oom-pah',genre:'Balkan',slots:8,p:'L...c...',len:'short'},
  {id:'balkanoff',name:'2/4 off-beats',genre:'Balkan',slots:8,p:'..c...c.',len:'short'}];
const COMP_ALIAS={pad:'g_sustain',beats:'g_beats',off2:'g_off',arp:'g_arp',back:'auto',eighth:'pop8'};
const compById=id=>COMP_LIB.find(x=>x.id===(COMP_ALIAS[id]||id));
const compFits=(c,r)=>!c.slots||c.slots===r.slots;
function compGen(c,r){const n=r.slots,bt=r.beats,a=Array(n).fill('.');
  if(c.gen==='sustain')a[0]='C';
  else if(c.gen==='beats')bt.forEach((b,i)=>a[b]=i?'c':'C');
  else if(c.gen==='off')bt.forEach((b,i)=>{if(i)a[b]='c'});
  else if(c.gen==='oompah'){bt.forEach((b,i)=>a[b]=i?'c':'L');if(bt.length>=4&&bt.length%2===0)a[bt[bt.length/2]]='5'}
  else if(c.gen==='arp'){const st=r.meter.endsWith('/8')?1:2;for(let i=0;i<n;i+=st)a[i]=i?'c':'C'}
  return a.join('')}
function defaultCompId(r,tr){if(tr==='keys')return 'g_sustain';const n=((r.name||'')+' '+(r.id||'')).toLowerCase(),g=genreOf(r),s=r.slots;
  const pick=id=>{const c=compById(id);return c&&compFits(c,r)?id:null};
  const byName=[[/bossa/,'bossa'],[/samba/,'samba'],[/salsa|son\b|mambo|montuno/,'montuno'],[/cha/,'chacha'],[/rumba/,'rumba'],[/ballad|slow/,s===24?'slow128':'popballad'],[/half/,'halfpad'],[/shuffle/,'shuffle'],[/funk/,'funk16'],[/gospel/,'gospel'],
    [/country|two.?step|train/,'country'],[/milonga/,'milonga'],[/tango/,'tango'],[/maqsum/,'maqsum'],[/baladi/,'baladi'],[/jazz.?waltz/,'jazzwaltz'],[/swing|jazz/,'charleston']];
  for(const[re,id]of byName)if(re.test(n)&&pick(id))return id;
  const byGenre={'Pop & Rock':'pop8','Jazz':'charleston','Blues & Soul':s===24?'shuffle':'funk16','Country & Folk':'country','Latin':'chacha','Tango':'tango','Waltz':'waltz','Klezmer & European':'klezoom','Balkan':'polka'}[g];
  if(byGenre&&pick(byGenre))return byGenre;if(s===12&&pick('waltz'))return 'waltz';if(s===8)return 'polka';return 'g_beats'}
// the pattern a track plays for a rhythm: {bars:[string...], len, play, id}
function compPat(r,tr,over){const o=(r.comp||{})[tr]||{};let id=over&&over!=='auto'?(COMP_ALIAS[over]||over):(o.steps?null:(o.lib||(tr==='piano'&&r.piano&&r.piano!=='auto'?(COMP_ALIAS[r.piano]||r.piano):null)||defaultCompId(r,tr)));
  if(id==='auto')id=defaultCompId(r,tr);
  if(!id&&o.steps)return{bars:o.steps.split('|'),len:o.len||'short',play:o.play||'chords',id:'custom'};
  let c=compById(id);if(!c||!compFits(c,r))c=compById(defaultCompId(r,tr));
  return{bars:(c.gen?compGen(c,r):c.p).split('|'),len:(over?null:o.len)||c.len,play:(over?null:o.play)||c.play||'chords',id:c.id}}

// ---------- Styles screen: Piano & keys card ----------
function buildCompCard(r,save){const box=$('compCard');if(!box)return;const nS=r.slots,bt=r.beats;r.comp=r.comp||{};
  const SYM={C:'●',c:'•',L:'B',5:'5'};
  let h='<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b class="mname">Piano &amp; keys</b><span class="hint" style="flex:1">What the piano and the keys (organ / strings) play in this style. Pick a ready pattern from the library or click the boxes to make your own. ● chord accent · • soft chord (Shift-click) · B bass note with the left hand (Alt-click, again = 5th).</span>'+
    '<label title="Hear the keys too when you press ▶ Preview">Keys in preview <input type="checkbox" id="pvKeys" '+(LS.get('pvKeys',true)?'checked':'')+'></label></div>';
  ['piano','keys'].forEach(tr=>{const P=compPat(r,tr),o=r.comp[tr]||{};const lib=COMP_LIB.filter(c=>compFits(c,r));
    h+='<div class="comprow"><div class="compctl"><b>'+(tr==='piano'?'Piano':'Keys')+'</b><select data-t="'+tr+'" class="cpLib">'+(P.id==='custom'?'<option value="custom" selected>My pattern (edited)</option>':'')+
      lib.map(c=>'<option value="'+c.id+'"'+(c.id===P.id?' selected':'')+'>'+c.name+(c.genre?' · '+c.genre:'')+'</option>').join('')+'</select>'+
      '<select data-t="'+tr+'" class="cpPlay"><option value="chords">Play chords</option><option value="arp"'+(P.play==='arp'?' selected':'')+'>Arpeggio</option></select>'+
      '<select data-t="'+tr+'" class="cpLen"><option value="short">Short</option><option value="legato"'+(P.len==='legato'?' selected':'')+'>Held</option></select>'+
      (tr==='keys'?'<select id="cpKeysOn" title="Keys in songs that use this style"><option value="">Keys: per song part</option><option value="on"'+(r.keys==='on'?' selected':'')+'>Keys: always on</option><option value="off"'+(r.keys==='off'?' selected':'')+'>Keys: always off</option></select>':'')+
      '<button data-t="'+tr+'" class="cpBars">'+(P.bars.length>1?'− 2nd bar':'＋ 2nd bar')+'</button>'+(P.id==='custom'?'<button data-t="'+tr+'" class="cpReset" title="Back to the pattern chosen for this style">↺ Default</button>':'')+'</div>'+
      '<table class="grid"><tr>'+P.bars.map((bs,k)=>(k?'<td class="bargap"></td>':'')+Array.from({length:nS},(_,i)=>(i&&bt.includes(i)?'<td class="gap"></td>':'')+'<th>'+(bt.includes(i)?(bt.indexOf(i)+1):'')+'</th>').join('')).join('')+'</tr><tr>'+
      P.bars.map((bs,k)=>(k?'<td class="bargap"></td>':'')+Array.from({length:nS},(_,i)=>{const ch=bs[i]||'.';return (i&&bt.includes(i)?'<td class="gap"></td>':'')+'<td><div class="c cp '+(bt.includes(i)?'bt ':'')+(ch==='C'?'v3':ch==='c'?'v2':ch==='L'||ch==='5'?'v1':'')+'" data-t="'+tr+'" data-k="'+k+'" data-i="'+i+'">'+(SYM[ch]||'')+'</div></td>'}).join('')).join('')+'</tr></table></div>'});
  box.innerHTML=h;
  const own=tr=>{const P=compPat(r,tr);r.comp[tr]={steps:P.bars.map(b=>b.padEnd(nS,'.').slice(0,nS)).join('|'),len:P.len,play:P.play};return r.comp[tr]};
  box.querySelectorAll('.cpLib').forEach(e=>e.onchange=()=>{if(e.value==='custom')return;r.comp[e.dataset.t]={lib:e.value};if(e.dataset.t==='piano')delete r.piano;save()});
  box.querySelectorAll('.cpPlay').forEach(e=>e.onchange=()=>{const t=e.dataset.t,o=r.comp[t]||{};if(o.steps)o.play=e.value;else r.comp[t]=Object.assign({lib:compPat(r,t).id},o,{play:e.value});save()});
  box.querySelectorAll('.cpLen').forEach(e=>e.onchange=()=>{const t=e.dataset.t,o=r.comp[t]||{};if(o.steps)o.len=e.value;else r.comp[t]=Object.assign({lib:compPat(r,t).id},o,{len:e.value});save()});
  box.querySelectorAll('.cpBars').forEach(e=>e.onclick=()=>{const o=own(e.dataset.t),b=o.steps.split('|');o.steps=(b.length>1?[b[0]]:[b[0],b[0]]).join('|');save()});
  box.querySelectorAll('.cpReset').forEach(e=>e.onclick=()=>{delete r.comp[e.dataset.t];if(e.dataset.t==='piano')delete r.piano;save()});
  if($('cpKeysOn'))$('cpKeysOn').onchange=()=>{r.keys=$('cpKeysOn').value;save()};
  $('pvKeys').onchange=()=>LS.set('pvKeys',$('pvKeys').checked);
  box.querySelectorAll('.cp').forEach(c=>{c.onclick=e=>{const t=c.dataset.t,k=+c.dataset.k,i=+c.dataset.i,o=own(t),b=o.steps.split('|'),a=b[k].split(''),cur=a[i];
      a[i]=e.altKey?(cur==='L'?'5':cur==='5'?'.':'L'):e.shiftKey?(cur==='c'?'.':'c'):(cur==='.'?'C':'.');b[k]=a.join('');o.steps=b.join('|');save()};
    c.oncontextmenu=e=>{e.preventDefault();const t=c.dataset.t,k=+c.dataset.k,i=+c.dataset.i,o=own(t),b=o.steps.split('|'),a=b[k].split('');a[i]='.';b[k]=a.join('');o.steps=b.join('|');save()}})}
