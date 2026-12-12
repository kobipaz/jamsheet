// ================= Band instruments: piano, keys (Hammond / strings), melodic, guide =================
// Samples (all CC0): VCSL Steinway B grand piano + tenor sax; VSCO 2 CE strings section, flute, trumpet, clarinet, solo violin.
// They live in snd/*.json and load only when a track needs them; the service worker keeps them for offline use.
// Hammond organ is pure synthesis: 9 drawbars as one PeriodicWave per note, percussion, key click, overdrive and a Leslie.
const BAND_CH={piano:0,keys:1,lead:2,guide:3,guitar:4},CH_TRACK=['piano','keys','lead','guide','guitar'];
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
  harmonica:{name:'Harmonica',file:'harmonica',rel:.12,att:.03,wet:.35,gain:1.3,pan:.22},
  nylon:{name:'Nylon guitar',file:'nylon',rel:.22,att:0,wet:.3,gain:1.25,pan:-.28},
  steel:{name:'Acoustic guitar (steel)',file:'steel',rel:.2,att:0,wet:.28,gain:1.05,pan:-.28},
  elecgtr:{name:'Electric guitar (jazz / clean)',file:'elecgtr',rel:.12,att:0,wet:.25,gain:1.2,pan:-.28}};
const GUITAR_SNDS=['nylon','steel','elecgtr'];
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
        let on=0;while(on<d.length&&Math.abs(d[on])<pk*.01)on++;
        // slow-swelling samples (flute, clarinet, harmonica…) reach their sound 50-250 ms after the onset: start where it is heard, so the line sits on the beat with the band
        let hr=on;const B=64,lim=Math.min(d.length,on+Math.round(ab.sampleRate*.3));for(let i=on;i<lim;i+=B){let m=0;for(let j=i;j<i+B&&j<lim;j++){const a=Math.abs(d[j]);if(a>m)m=a}if(m>=pk*.25){hr=i;break}}
        const st=Math.max(on-40,hr-Math.round(ab.sampleRate*.012));o.buf[key]={b:ab,off0:Math.max(0,on-40)/ab.sampleRate,off:Math.max(0,st)/ab.sampleRate};res()},()=>res())})))})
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
    const L=o.loop[String(best)];if(L){s.loop=true;s.loopStart=x.off0+L[0];s.loopEnd=x.off0+L[1]}
    const g=c.createGain(),amp=vg(v)*I.gain*(I.layers&&key.endsWith('s')?1.25:1);
    if(I.att){g.gain.setValueAtTime(0,T);g.gain.linearRampToValueAtTime(amp,T+I.att)}else g.gain.setValueAtTime(amp,T);
    let node=g;if(c.createStereoPanner){const p=c.createStereoPanner();p.pan.value=track==='guide'?-.12:I.pan;g.connect(p);node=p}
    s.connect(g);node.connect(SYN.bus[track]);if(I.wet){const w=c.createGain();w.gain.value=I.wet*(track==='piano'?IFX().piano.space/50:1);node.connect(w);w.connect(SYN.rev)}
    s.start(T,x.off);const z={s,g,T,ch,n,rel:I.rel,extra:[]};s.onended=()=>{const i=vo.indexOf(z);if(i>=0)vo.splice(i,1)};return z}
  const sndOf=tr=>{const B=bandEff();return tr==='guitar'?(B.guitar||'steel'):tr==='piano'?(B.pianoSnd||'piano'):tr==='keys'?(B.keys||'organ'):tr==='lead'?(B.lead||'flute'):(B.guide||'flute')};
  function on(ch,n,v,T){const tr=CH_TRACK[ch],k=sndOf(tr),I=INSTS[k]||{};const z=k==='organ'?orgNote(n,v,T,ch):I.synth?synth(I.synth,n,v,T,ch,tr):smp(k,n,v,T,ch,tr);if(z)vo.push(z)}
  // ---------- synthesized electric pianos and pad ----------
  let epBus=null;
  function ep(){if(epBus)return epBus;const c=ctx(),inp=c.createGain(),trem=c.createGain(),lfo=c.createOscillator(),ld=c.createGain();lfo.frequency.value=4.6;ld.gain.value=.18;trem.gain.value=.82;lfo.connect(ld);ld.connect(trem.gain);lfo.start();
    inp.connect(trem);let node=trem;if(c.createStereoPanner){const p=c.createStereoPanner(),lp=c.createGain();lp.gain.value=.45;lfo.connect(lp);lp.connect(p.pan);trem.connect(p);node=p}
    epBus={inp,node,dest:{}};return epBus}
  function synth(kind,n,v,T,ch,tr){const c=ctx(),f=440*Math.pow(2,(n-69)/12),vv=Math.max(1,v)/127,out=c.createGain(),x={s:null,g:out,T,ch,n,rel:.18,extra:[]};
    let dest=SYN.bus[tr];if(kind!=='pad'){const b=ep();if(!b.dest[tr]){b.node.connect(SYN.bus[tr]);const w=c.createGain();w.gain.value=.28;b.node.connect(w);w.connect(SYN.rev);b.dest[tr]=w}if(tr==='piano')b.dest[tr].gain.value=.28*IFX().piano.space/50;dest=b.inp}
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
  function needed(){const B=bandEff(),L=[];if(B.piano!==0)L.push(B.pianoSnd||'piano');if(B.keys&&B.keysOn!==0)L.push(B.keys);if(B.leadOn!==0)L.push(B.lead||'flute');if(B.guideOn&&ST.mel)L.push(B.guide||'flute');if(B.guitarOn)L.push(B.guitar||'steel');return L.filter(k=>INSTS[k]&&!INSTS[k].synth)}
  function prepare(){if(SND.mode==='midi'||!ST)return null;const L=needed().filter(k=>!ready(k));if(!L.length)return null;return Promise.all(L.map(load))}
  // Export: keep the live organ and voices aside while rendering offline
  let kept=null;function swap(on){if(on){if(kept)return;kept={org,wave,epBus,vo:vo.splice(0)};org=null;wave={};epBus=null}else if(kept){org=kept.org;wave=kept.wave;epBus=kept.epBus;vo.length=0;vo.push(...kept.vo);kept=null}}
  return{load,ready,midi,clear,releaseAll,leslie,prepare,needed,swap,get org(){return org},organ}})();

// ---------- arrangement: comping, pads, melodic lines, guide melody ----------
Object.assign(OPTS,{gtr:null,piano:null,keys:[['on','On'],['off','Off']],lead:[['off','Off'],['fills','Fills into next part'],['melody','Melody + fills']],guide:[['on','On'],['off','Off']]});
function pianoOpts(r){return[['auto','Style pattern'],...COMP_LIB.filter(c=>compFits(c,r)).map(c=>[c.id,c.name]),['off','Off']]}
// the band as it sounds: the song's choices, or their acoustic version (v25.8): acoustic piano, acoustic guitar, no organ / synth keys
function bandEff(){const B=(ST&&ST.band)||{};if(!ACO())return B;let r;try{r=styleOf()}catch(e){return B}const k=Object.assign({},B);
  if(!['piano','upright','vibes'].includes(k.pianoSnd||'piano'))k.pianoSnd='piano';
  if((k.keys||'organ')!=='strings')k.keysOn=0;
  const lat=/Latin|Tango/.test(genreOf(r))||/bossa|samba|tango|flamenc|bolero/i.test((r.id||'')+' '+(r.name||''));
  if(defaultGtrId(r)||acoGtr(r)){if(B.guitarOn===0||!k.guitar||(k.guitar==='elecgtr'&&famOf(r)!=='swing'))k.guitar=lat?'nylon':'steel';k.guitarOn=1}
  return k}
function bandDefaults(s){const sty=STYLES[s.style]||{},g=genreOf(sty);
  return{piano:1,keysOn:1,keys:['Pop & Rock','Blues & Soul','Jazz','Latin','Country & Folk'].includes(g)?'organ':'strings',reg:/Jazz|Blues/.test(g)?'jazz':g==='Pop & Rock'?'rock':'ballad',leslie:'auto',
    leadOn:1,lead:['Greek','Balkan','Klezmer & European','Middle Eastern'].includes(g)?'clarinet':g==='Tango'?'violin':g==='Jazz'?'sax':g==='Latin'?'trumpet':'flute',guideOn:1,guide:'flute',
    guitarOn:defaultGtrId(sty)?1:0,guitar:defaultGtrSnd(sty)}}
function secBandDef(x,i,d){const intro=/intro|interlude|outro|pre-?intro/i.test(x.n);
  return{gtr:'auto',piano:'auto',keys:(d.feel==='full'||d.back==='snare'||/^(B|C|D|Coda|Chorus)/.test(x.n))?'on':'off',lead:intro?'melody':'off',guide:'on'}}
let VOX={};
function hashR(a,b){let h=2166136261^a;h=Math.imul(h^b,16777619);h=Math.imul(h^(h>>>13),3266489909);return()=>{h=Math.imul(h^(h>>>15),2246822507);h=Math.imul(h^(h>>>13),3266489909);return((h^=h>>>16)>>>0)/4294967296}}
function voicing(c,prev,center,n4){let pcs=chordTones(c);if(!n4&&pcs.length>3&&/9|11|13/.test(c)===false)pcs=pcs;const T=pcs.slice(0,4);let best=null;
  for(let r=0;r<T.length;r++){const rot=T.slice(r).concat(T.slice(0,r));let lo=center-7;let a=lo+((rot[0]-lo)%12+12)%12;const v=[a];for(let j=1;j<rot.length;j++){let x=v[j-1]+1;x+=((rot[j]-x)%12+12)%12;v.push(x)}
    const sc=(prev&&prev.length===v.length?v.reduce((s,x,j)=>s+Math.abs(x-prev[j]),0):Math.abs(v.reduce((s,x)=>s+x,0)/v.length-center)*1.5)+Math.max(0,v[v.length-1]-(center+11))*3+Math.max(0,(center-8)-v[0])*3;
    if(!best||sc<best.sc)best={v,sc}}
  return best.v}
function scaleNotes(sec,c,lo,hi){const sc=keyScale(sec,c),o=[];for(let n=lo;n<=hi;n++)if(sc.includes(((n%12)+12)%12))o.push(n);return o}
const nearPc=(pc,center)=>{let n=center-6+((pc-(center-6))%12+12)%12;return n};
// broken chords in eighths: bass, 5th, octave, 10th, top (5th or 7th), 10th, octave, 5th
function brokenNote(c,k){const t=chordTones(c),r0=t[0],iv=x=>((x-r0)%12+12)%12,R=nearPc(r0,45),B=nearPc(bassPcOf(c),45),th=iv(t[1]),fi=t[2]!=null?iv(t[2]):7,top=t[3]!=null?iv(t[3]):fi;
  const seq=[B,R+fi,R+12,R+12+th,R+12+top,R+12+th,R+12,R+fi];return seq[k%seq.length]}
function bandEvents(p,t0,opt={}){SECP=p;if(!ST.band)return[];const tm=opt.tm||barTiming(p),bar=song.order[p],sec=secOf(bar),S=sec&&secS(sec,opt),B=bandEff(),IN=opt.intro;if(!S||S.drums==='skip')return[];
  const sty=styleOf(),nS=sty.slots,bt=sty.beats,FX=FEELX(),kx={double:2,half:.5}[FX]||1,SH=barShort(bar),nW=SH||nS;
  const W=i=>{const x=i*kx,a=Math.floor(x),f=x-a;return tm.T(a)+(f?f*(tm.T(a+1)-tm.T(a)):0)};
  const nbP=IN?IN.to:nextPlayable(p+1),last=!IN&&nbP>=song.order.length&&!opt.noEnd,nb=song.order[nbP],lvl=vlv(S.feel);
  const trans=IN?IN.last:(opt.seg?opt.seg==='fill':nbP<song.order.length)&&nb!=null&&secOf(nb)!==sec;
  const EF=ENDON()&&!opt.noEnd&&!IN&&!opt.seg&&jumpTo==null?endFig(sty):null,preCut=EF&&!last&&/[xVH]/.test(EF.pre)&&nextPlayable(nbP+1)>=song.order.length?[...EF.pre].findIndex(c=>c!=='.'):-1;
  const span=sec.b-sec.a+1,kk=(bar-sec.a)/Math.max(1,span-1),dl=S.dyn==='cresc'?.78+kk*.22:S.dyn==='dim'?1-kk*.22:(DYN[S.dyn]||.9),fv={light:.88,normal:1,full:1.08,max:1.12}[S.feel]||1;
  const ev=[],fr=opt.noEnd?null:tm.ferm,lastB=bt.filter(b=>b<nW).slice(-1)[0],cut=opt.cutAt!=null?opt.cutAt:preCut>=0?preCut:fr?lastB:nW;
  const N=(tr,n,v,i,l)=>{const t=t0+W(i),len=Math.max(40,W(i+l)-W(i)-8);ev.push({t,v:v*dl*fv,len,slot:i,fn:(tt,vv,ll)=>note(BAND_CH[tr],Math.round(n),vv,tt,ll,tr)})};
  const NT=(tr,n,v,t,len)=>ev.push({t,v:v*dl*fv,len,fn:(tt,vv,ll)=>note(BAND_CH[tr],Math.round(n),vv,tt,ll,tr)});
  const cl=chordList0(bar),chAt=i=>{let c=cl.length?cl[0].c:null;cl.forEach(x=>{if(x.slot<=i)c=x.c});return c};
  const changes=cl.filter(x=>x.slot>0&&x.slot<cut).map(x=>x.slot);
  const holdLen=fr?(fr.hold>0?(tm.T(nS)-tm.T(lastB))+fr.hold*tm.beat:60000):0;
  const RD=rdPhase(sty,(sty.bars||1)>1?(((bar-sec.a)%sty.bars)+sty.bars)%sty.bars:0);
  // Leslie: fast in full sections when on Auto
  if(B.keys==='organ'&&S.keys==='on'&&B.keysOn!==0&&sndOn()){const fast=B.leslie==='fast'||(B.leslie==='auto'&&lvl>=2);ev.push({t:t0,v:1,fn:tt=>{BND.organ();if(BND.org&&BND.org.fast!==fast)BND.leslie(fast,SYN.at(tt))}})}
  // ---- final bar of the song: one long chord ----
  const VS=sty.vars&&sty.vars[S.feel],styC=VS&&VS.dcomp?Object.assign({},sty,{dcomp:Object.assign({},sty.dcomp,VS.dcomp),comp:null}):sty;
  // ---- style ending: short hits, then the held last chord ----
  const stabs=(fig,fc)=>{[...fig].forEach((ch,i)=>{if(ch==='.'||i>=nW)return;let c=chAt(i);if(!c)return;const H=ch==='H',len=H?Math.max(2400,tm.T(nS)-tm.T(i)+1200):Math.max(90,tm.s16*1.5);
      if(ch==='V'){const f=fc||c,d=NOTES[(rootPc(f)-(ST.transpose||0)+7+120)%12];c=d+'7'}
      const T=t0+tm.T(i);
      if(B.piano!==0&&S.piano!=='off'){voicing(c,VOX.piano,64).forEach(n=>NT('piano',n,H?78:86,T,len));NT('piano',nearPc(bassPcOf(c),46),H?72:80,T,len)}
      if(B.keysOn!==0&&S.keys==='on')voicing(c,VOX.keys,B.keys==='organ'?69:66).forEach(n=>NT('keys',n,H?72:80,T,len));
      if(B.guitarOn!==0&&S.gtr!=='off'&&gtrPat(styC,S.gtr))gtrVoice(c).forEach((n,q)=>NT('guitar',n,H?80:88,T+q*10,len));
      if(H&&B.leadOn!==0&&S.lead!=='off')NT('lead',nearPc(rootPc(c),LEAD_C[B.lead]||76),72,T,len)})};
  if(last&&EF){stabs(EF.fin,null);guide();return ev}
  if(preCut>=0)stabs(EF.pre,(chordList0(nb)[0]||{}).c);
  if(last){const c=cl.length?cl[0].c:null;if(!c)return ev;const L=Math.max(2500,tm.T(nS)*1.3);
    if(B.piano!==0&&S.piano!=='off'){const v=voicing(c,VOX.piano,64);v.forEach(n=>NT('piano',n,74,t0,L));NT('piano',nearPc(rootPc(c),46),70,t0,L)}
    if(B.keysOn!==0&&S.keys==='on')voicing(c,VOX.keys,B.keys==='organ'?69:66).forEach(n=>NT('keys',n,70,t0,L));
    if(B.leadOn!==0&&S.lead!=='off')NT('lead',nearPc(rootPc(c),LEAD_C[B.lead]||76),72,t0,L);
    guide();return ev}
  // ---- band hits (accented rhythm slashes) and held chords (long slashes) written in the chart ----
  const HT=!IN&&song.hits&&song.hits[bar],HD=!IN&&song.hold&&song.hold[bar];
  if(HT||HD){const HV=(HT||[]).map(hitOf),qs=HV.map(h=>h.q*4),hs=(HD||[]).map(([q,d])=>[q*4,d*4]),ends=qs.concat(hs.map(h=>h[0]),[nW]).sort((a,b)=>a-b),nxt=s=>ends.find(x=>x>s+.01)||nW;
    qs.forEach((s,i)=>{const c=chAt(Math.round(s));if(!c)return;const g=nxt(s)-s,d=HV[i].d*4,L=d?Math.min(g,d):Math.min(2,g),k=L>2?.95:.8,a=HV[i].a,vp=a?96:84;
      if(B.piano!==0&&S.piano!=='off'){const v=voicing(c,VOX.piano,64);VOX.piano=v;v.forEach(n=>N('piano',n,vp,s,L*k));N('piano',nearPc(rootPc(c),46),vp-6,s,L*k)}
      if(B.keysOn!==0&&S.keys==='on')voicing(c,VOX.keys,B.keys==='organ'?69:66).forEach(n=>N('keys',n,a?84:74,s,L*k));
      if(B.guitarOn!==0&&S.gtr!=='off'&&gtrPat(styC,S.gtr)){const sp=Math.min(14,tm.beat/28);gtrVoice(c).forEach((n,q)=>NT('guitar',n,(a?86:74)-q*1.5,t0+W(s)+q*sp,Math.max(90,W(s+L*k)-W(s))))}});
    hs.forEach(([s,d])=>{const c=chAt(s);if(!c)return;const L=fr&&s+d>=nW-.01?holdLen/Math.max(1,W(1)-W(0)):d*.97;
      if(B.piano!==0&&S.piano!=='off'){const v=voicing(c,VOX.piano,64);VOX.piano=v;v.forEach(n=>N('piano',n,78,s,L));N('piano',nearPc(rootPc(c),46),74,s,L)}
      if(B.keysOn!==0&&S.keys==='on')voicing(c,VOX.keys,B.keys==='organ'?69:66).forEach(n=>N('keys',n,70,s,L))});
    written();guide();return ev}
  // ---- piano and keys: patterns from the comping library (style) or the section override ----
  const ORGC=69;
  const comp=(tr,over,ctr,baseV)=>{const P=compPat(styC,tr,over),nb=P.bars.length,str0=P.bars[(((bar-sec.a)%nb)+nb)%nb]||'',pb=p>0?song.order[p-1]:null,pl=pb!=null?chordList0(pb):[],str=str0[0]==='5'&&(!pl.length||!cl.length||pl[pl.length-1].c!==cl[0].c)?'L'+str0.slice(1):str0;const k2=nW/nS; // alternating bass: a fifth on beat 1 plays the root when the chord just changed
    let H=[];for(let i=0;i<Math.min(str.length,nS);i++){const ch=str[i];if(ch==='.'||ch===' '||ch==='-')continue;const s2=Math.round(i*k2);if(s2>=nW)continue;H.push({s:s2,ch})}
    if(P.play!=='arp'&&P.play!=='broken')changes.forEach(c=>{if(!H.some(h=>h.s===c&&h.ch!=='L'&&h.ch!=='5')&&!H.some(h=>h.ch==='A'&&h.s<c&&c-h.s<=2))H.push({s:c,ch:'c'})});
    H.sort((x,y)=>x.s-y.s);const nextAfter=j=>{for(let q=j+1;q<H.length;q++)if(H[q].s>H[j].s)return H[q].s;return nW};let k=0,kc=null;
    H.forEach((h,j)=>{if(h.s>=cut)return;let c=chAt(h.s);if(!c)return;
      if(P.play==='broken'){if(c!==kc){k=0;kc=c}const gap=Math.min(nextAfter(j),cut)-h.s;N(tr,brokenNote(c,k),k?baseV-6:baseV+4,h.s,Math.max(gap*1.6,2));k++;return}const gap=Math.min(nextAfter(j),cut)-h.s;let l=P.len==='legato'?gap:Math.min(gap,1.6);
      const v=(h.ch==='C'||h.ch==='A'?baseV+8:h.ch==='c'?baseV-6:baseV);
      if(h.ch==='A'){const nx=cl.find(x=>x.slot>h.s&&x.slot<nW);const nc=nx?nx.c:(nbP<song.order.length&&song.order[nbP]!=null?((chordList0(song.order[nbP])[0]||{}).c):null);if(nc)c=nc;l=Math.max(l,gap+2)}
      if(h.ch==='L'||h.ch==='5'||h.ch==='X'||h.ch==='Y'){const rn=nearPc(bassPcOf(c),tr==='piano'?41:48),n5=(h.ch==='L'||h.ch==='X')?rn:rn+((chordTones(c)[2]-bassPcOf(c)+12)%12);N(tr,n5,baseV,h.s,Math.max(l,1.6));if(h.ch==='L'||h.ch==='5')return}
      const vc=voicing(c,VOX[tr],ctr);VOX[tr]=vc;
      if(P.play==='arp'){const seq=[vc[0]-12,vc[0],vc[1],vc[2],vc[vc.length-1]+(vc.length>3?0:12),vc[2],vc[1],vc[0]];N(tr,seq[k%seq.length],v-4,h.s,Math.max(l,2));k++;return}
      vc.forEach(n=>N(tr,n,v,h.s,l));if(lvl>=3&&tr==='piano')N(tr,vc[vc.length-1]+12,v-8,h.s,l)});
    if(fr){const c=chAt(lastB);if(c)voicing(c,VOX[tr],ctr).forEach(n=>NT(tr,n,baseV,t0+W(lastB),holdLen))}};
  if(B.piano!==0&&S.piano&&S.piano!=='off'&&cl.length)comp('piano',S.piano==='auto'?(B.pianoPat||null):S.piano,64,64);
  const keysOn=sty.keys==='on'?true:sty.keys==='off'?false:S.keys==='on';
  if(B.keysOn!==0&&keysOn&&cl.length){comp('keys',null,B.keys==='organ'?ORGC:66,B.keys==='organ'?84:70);
    if(B.keys==='strings'){const c=chAt(0);if(c)N('keys',nearPc(rootPc(c),50),62,0,Math.min(cut,nW))}}
  // ---- guitar ----
  if(B.guitarOn!==0&&S.gtr!=='off'&&cl.length){const GP=gtrPat(styC,S.gtr);if(GP)guitarPart(GP)}
  function guitarPart(GP){const nb2=GP.bars.length,str=GP.bars[(((bar-sec.a)%nb2)+nb2)%nb2]||'',k2=nW/nS,sp=Math.min(14,tm.beat/28);let H=[];
    for(let i=0;i<Math.min(str.length,nS);i++){const ch=str[i];if(ch==='.'||ch===' ')continue;const s2=Math.round(i*k2);if(s2<nW)H.push({s:s2,ch})}
    if(GP.play!=='arp')changes.forEach(c=>{if(!H.some(h=>h.s===c))H.push({s:c,ch:'d'})});H.sort((a,b)=>a.s-b.s);let k=0;
    H.forEach((h,j)=>{if(h.s>=cut)return;let c=chAt(h.s);if(!c)return;const nx=Math.min(j+1<H.length?H[j+1].s:nW,cut),gap=nx-h.s;
      if(h.ch==='A'){const nx2=cl.find(x=>x.slot>h.s&&x.slot<nW);const nc=nx2?nx2.c:(nbP<song.order.length&&song.order[nbP]!=null?((chordList0(song.order[nbP])[0]||{}).c):null);if(nc)c=nc}
      const gv=gtrVoice(c),T0=t0+W(h.s),lenMs=GP.len==='short'?Math.min(W(nx)-W(h.s),tm.beat*.55):Math.max(120,W(nx)-W(h.s)+(nx>=nW?60:20));
      if(GP.play==='arp'&&!'L5XY'.includes(h.ch)){const seq=[gv[2],gv[3],gv[4]||gv[3],gv[3]];N('guitar',seq[k%seq.length],58,h.s,Math.max(gap,3));k++;return}
      if('L5XY'.includes(h.ch)){const b=(h.ch==='5'||h.ch==='Y')?(gv[1]-gv[0]===7?gv[1]:gv[0]+7-12<40?gv[0]+7:gv[0]+7-12):gv[0];NT('guitar',b,h.ch==='L'||h.ch==='X'?78:70,T0,GP.play==='arp'?Math.max(lenMs,tm.beat*2):Math.max(lenMs,tm.beat*.9));if(h.ch==='L'||h.ch==='5')return}
      if('cCXY'.includes(h.ch)){gv.slice(-3).forEach(n=>NT('guitar',n,h.ch==='C'?72:64,T0+2,lenMs));return}
      if(h.ch==='x'){gv.slice(1).forEach((n,q)=>NT('guitar',n,52,T0+q*5,55));return}
      const up=h.ch==='U',strs=up?gv.slice(-4).reverse():gv,vb=h.ch==='D'||h.ch==='A'?84:up?62:66;
      strs.forEach((n,q)=>NT('guitar',n,vb-q*(up?3:1.5),T0+q*(up?sp*.75:sp),Math.max(60,lenMs-q*(up?sp*.75:sp))))})}
  // ---- melodic instrument ----
  const hasW=!IN&&!!(song.wn&&song.wn[bar]);
  if(B.leadOn!==0&&S.lead&&S.lead!=='off'&&cl.length&&!hasW){const L=B.lead||'flute',ctr=LEAD_C[L]||76,sc=scaleNotes(sec,chAt(0),ctr-9,ctr+9);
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
  written();guide();
  // notes written in the chart (intro lines, fills, interludes): the melodic instrument plays them as written
  function written(){const Wn=!IN&&song.wn&&song.wn[bar];if(!Wn||B.leadOn===0||S.lead==='mute')return;const tr=ST.transpose||0;
    const lo=12*(B.leadOct|0);Wn.forEach(([q,d,m,v,k])=>{const s=q*4;if(s>=nW+.01)return;const L=Math.max(.5,Math.min(d*4,nW-s)*.95);if(k===2||k===3){if(B.piano!==0&&S.piano!=='off')N('piano',m+tr,(v||86)*(k===3?.8:.9),s,L)}else N('lead',m+tr+lo,v||86,s,L)}); // 3 = a second written voice (counter line): piano
    // a written chord also sounds on the piano
    Wn.filter(e=>e[4]===2).length&&B.piano!==0&&S.piano!=='off'&&Wn.forEach(([q,d,m,v,k])=>{if(k===1){const s=q*4;if(Wn.some(e=>e[4]===2&&e[0]===q))N('piano',m+tr,(v||86)*.9,s,Math.max(.5,Math.min(d*4,nW-s)*.95))}})}
  function guide(){if(!B.guideOn||!ST.mel||S.guide==='off')return;const M=ST.mel.bars[bar];if(!M)return;const tr=(ST.transpose||0)+12*(B.guideOct|0);
    M.forEach(([q,d,m])=>{const s=q*4;if(s>=nW+.01)return;N('guide',m+tr,80,s,Math.max(.5,d*4*.97))})}
  return ev}
function bandEnding(p,t0,tm){const sty=styleOf(),nS=sty.slots,bar=song.order[p],sec=secOf(bar),S=secS(sec),B=bandEff(),ev=[];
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
  {id:'g_broken',name:'Broken chords (8ths)',genre:'Any meter',gen:'arp8',play:'broken',len:'legato'},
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
  {id:'bossa',name:'Bossa nova (bass 1, 2&, 3, 4&)',genre:'Latin',slots:16,p:'X...c.L.5.c...Y.|L.c...X.5...c.5.',len:'short'},
  {id:'bossa2',name:'Bossa nova (chords only)',genre:'Latin',slots:16,p:'c...c.....c...c.|..c...c.....c...',len:'short'},
  {id:'bossaold',name:'Bossa – busy 16ths',genre:'Latin',slots:16,p:'C..c..c...c..c..|..c..c..c..c....',len:'short'},
  {id:'samba_ct',name:'Samba – cut time (with the cut-time drums)',genre:'Latin',slots:16,p:'C...c.....c...c.|c...c.....c...c.',len:'short'},
  {id:'samba',name:'Samba (2 bars)',genre:'Latin',slots:16,p:'C.c..c.c.c..c.c.|.c.c..c.c.c..c.c',len:'short'},
  {id:'montuno',name:'Salsa montuno (2 bars)',genre:'Latin',slots:16,p:'C.c.c.c.c.c.c.c.|c.c.c.c.c.c.c.c.',play:'arp',len:'short'},
  {id:'chacha',name:'Cha-cha',genre:'Latin',slots:16,p:'C...c...C...c.c.',len:'short'},
  {id:'rumba',name:'Rumba 3+3+2',genre:'Latin',slots:16,p:'C..c..C.C..c..C.',len:'short'},
  {id:'tango',name:'Tango marcato',genre:'Tango',slots:16,p:'C...C...C...C...',len:'short'},
  {id:'milonga',name:'Milonga 3+3+2 (bass + chords)',genre:'Tango',slots:16,p:'L.....c.....c...',len:'short'},
  {id:'milonga2',name:'Milonga 3+3+2 (chords)',genre:'Tango',slots:16,p:'C.....c.....c...',len:'short'},
  {id:'milonga16',name:'Milonga fast (3+3+2 in each half bar)',genre:'Tango',slots:16,p:'C..c..c.C..c..c.',len:'short'},
  {id:'maqsum',name:'Maqsum',genre:'Middle Eastern',slots:16,p:'C.c...c.C...c...',len:'short'},
  {id:'baladi',name:'Baladi',genre:'Middle Eastern',slots:16,p:'C.C...c.C...c...',len:'short'},
  {id:'klezoom',name:'Klezmer oom-pah',genre:'Klezmer & European',slots:16,p:'L...c...5...c...',len:'short'},
  {id:'waltz',name:'Waltz oom-pah-pah',genre:'Waltz',slots:12,p:'L...c...c...',len:'short'},
  {id:'jazzwaltz',name:'Jazz waltz',genre:'Waltz',slots:12,p:'C.....c.....',len:'short'},
  {id:'waltzpad',name:'Waltz sustained',genre:'Waltz',slots:12,p:'C...........',len:'legato'},
  {id:'polka',name:'2/4 oom-pah',genre:'Balkan',slots:8,p:'L...c...',len:'short'},
  {id:'balkanoff',name:'2/4 off-beats',genre:'Balkan',slots:8,p:'..c...c.',len:'short'},
  // style-specific patterns (style audit)
  {id:'skank',name:'Reggae skank (2 & 4)',genre:'Pop & Rock',slots:16,p:'....C.......C...',len:'short'},
  {id:'shufflels',name:'Shuffle (long-short)',genre:'Blues & Soul',slots:24,p:'C...c.C...c.C...c.C...c.',len:'short'},
  {id:'arp68',name:'6/8 arpeggio',genre:'Pop & Rock',slots:12,meter:'6/8',p:'C.c.c.c.c.c.',play:'arp',len:'legato'},
  {id:'jig68',name:'6/8 bass + chords',genre:'Country & Folk',slots:12,meter:'6/8',p:'L.c.c.5.c.c.',len:'short'},
  {id:'habanera',name:'Habanera',genre:'Tango',slots:16,p:'C.....c.c...c...',len:'short'},
  {id:'dembow',name:'Dembow (3+3+2 twice)',genre:'Latin',slots:16,p:'C..c..c.C..c..c.',len:'short'},
  {id:'cumbia',name:'Cumbia (bass + off-beats)',genre:'Latin',slots:16,p:'L.c...c.5.c...c.',len:'short'},
  {id:'polka8',name:'2/4 oom-pah (off-beat chords)',genre:'Klezmer & European',slots:8,p:'L.c.5.c.',len:'short'},
  {id:'malfuf',name:'Malfuf 3+3+2',genre:'Middle Eastern',slots:8,p:'C..c..c.',len:'short'},
  {id:'ayoub',name:'Ayoub',genre:'Middle Eastern',slots:8,p:'C..cC.c.',len:'short'},
  {id:'saidi',name:'Saidi',genre:'Middle Eastern',slots:16,p:'C.c...C.C...c...',len:'short'},
  {id:'chifte',name:'Çiftetelli (2 bars)',genre:'Middle Eastern',slots:16,p:'C.....c.....c...|C...C...c.......',len:'short'},
  {id:'bulgar',name:'Bulgar (bass 1 & 3, chords 3+3+2)',genre:'Klezmer & European',slots:16,p:'L.....c.5...c...',len:'short'},
  {id:'cocek',name:'Čoček',genre:'Balkan',slots:16,p:'L..c..c.5...c...',len:'short'},
  {id:'zhok',name:'Hora / zhok (limping)',genre:'Klezmer & European',slots:12,p:'L.....c.c...',len:'short'},
  {id:'tsamiko',name:'Tsamiko (long-short)',genre:'Greek',slots:12,p:'L.......c...',len:'short'},
  {id:'waltz2',name:'Waltz oom-pah-pah (alternating bass, 2 bars)',genre:'Waltz',slots:12,p:'L...c...c...|5...c...c...',len:'short'},
  {id:'bolero',name:'Bolero',genre:'Latin',slots:16,p:'L.....c.c...5.c.',len:'short'},
  {id:'merengue',name:'Merengue',genre:'Latin',slots:8,p:'c.c.cc.c',len:'short'},
  // Israeli and Middle Eastern (v24.2)
  {id:'wahda',name:'Wahda (chords on 1, 3, 4)',genre:'Middle Eastern',slots:16,p:'C.......c...c...',len:'short'},
  {id:'masmoudi',name:'Masmoudi (2 bars)',genre:'Middle Eastern',slots:16,p:'C...C.......c...|C.......c...c...',len:'short'},
  {id:'zaffa',name:'Zaffa',genre:'Middle Eastern',slots:16,p:'C.c.c.c.C.c.c...',len:'short'},
  {id:'sombati',name:'Sombati',genre:'Middle Eastern',slots:16,p:'C..c..c.C...c...',len:'short'},
  {id:'dabke',name:'Dabke (bass + off-beats)',genre:'Israeli',slots:16,p:'L.c.5.c.L.c.5.c.',len:'short'},
  {id:'fallahi',name:'Fallahi',genre:'Middle Eastern',slots:8,p:'C.c.C.c.',len:'short'},
  {id:'khaleeji',name:'Khaleeji 3+3+2',genre:'Middle Eastern',slots:8,p:'C..C..c.',len:'short'}];
// ---------- guitar: strum patterns (D down strum, U up strum, d soft down, x muted chop, L/5 thumb bass root/fifth, c/C finger pinch, X/Y thumb + pinch, A anticipation of the next chord) ----------
const GTR_LIB=[
  {id:'gt_beats',name:'Strum on the beats / groups',gen:'beats',len:'ring'},
  {id:'gt_strum8',name:'Folk strum D-DU-UDU',slots:16,p:'D...D.U...U.D.U.',len:'ring'},
  {id:'gt_strum8b',name:'Pop 8ths D-DU-DU-DU',slots:16,p:'D...D.U.d.U.D.U.',len:'ring'},
  {id:'gt_ballad',name:'Ballad (let ring)',slots:16,p:'D.......D...d.U.',len:'ring'},
  {id:'gt_bossa',name:'Bossa nova (thumb + pinch, as the piano)',slots:16,p:'X...c.L.5.c...Y.|L.c...X.5...c.5.',len:'short'},
  {id:'gt_freddie',name:'Four to the bar (jazz)',slots:16,p:'d...D...d...D...',len:'short'},
  {id:'gt_skank',name:'Reggae chop on 2 and 4',slots:16,p:'....x.......x...',len:'short'},
  {id:'gt_bolero',name:'Bolero (thumb + pinch)',slots:16,p:'L.....c.c...5.c.',len:'short'},
  {id:'gt_oompah',name:'Oom-pah: thumb + off-beat strums',slots:16,p:'L...d...5...d...',len:'short'},
  {id:'gt_waltz',name:'Waltz: thumb + 2 strums',slots:12,p:'L...d...d...',len:'short'},
  {id:'gt_arp68',name:'6/8 fingerpicking',slots:12,meter:'6/8',p:'L.c.c.5.c.c.',play:'arp',len:'ring'},
  {id:'gt_arp',name:'Fingerpicking arpeggio',gen:'arp',play:'arp',len:'ring'}];
const gtrById=id=>GTR_LIB.find(x=>x.id===id);
function gtrOpts(r){return[['auto','Style pattern'],...GTR_LIB.filter(c=>compFits(c,r)).map(c=>[c.id,c.name]),['off','Off']]}
function defaultGtrId(r){if(!r||!r.id)return null;if(r.gtr)return r.gtr==='off'?null:r.gtr;const n=((r.id||'')+' '+(r.name||'')).toLowerCase(),g=r.genre||'';
  const pick=id=>{const c=gtrById(id);return c&&compFits(c,r)?id:null};
  if(/bossa/.test(n))return pick('gt_bossa');if(/reggae/.test(n))return pick('gt_skank');if(/ballad|half/.test(n)&&!/jazz/.test(n))return pick(r.slots===12?'gt_arp68':'gt_ballad');
  if(/swing/.test(n))return pick('gt_freddie');if(/6\/8|folk68/.test(n))return pick('gt_arp68');if(/country.?waltz/.test(n))return pick('gt_waltz');
  if(/israfolk|rock8|pop16|two.?step|train/.test(n))return pick('gt_strum8');return null}
function defaultGtrSnd(r){const n=((r&&r.id)||'')+' '+((r&&r.name)||'');return /bossa|samba|latin|tango|flamenca/i.test(n)?'nylon':/swing|jazz|reggae|funk/i.test(n)?'elecgtr':'steel'}
function gtrPat(r,over){let id=over&&over!=='auto'?over:defaultGtrId(r);if(!id)return null;let c=gtrById(id);if(!c||!compFits(c,r))return null;
  const str=c.gen?compGen({gen:c.gen},r).replace(/C|c/g,m=>c.gen==='beats'?(m==='C'?'D':'d'):m):c.p;return{bars:str.split('|'),len:c.len,play:c.play||'strum',id:c.id}}
// guitar chord shape: bass string = chord root (or slash bass) from E2, then chord tones upward, at least a minor 3rd apart, up to 6 strings
function gtrVoice(c){const lowPc=bassPcOf(c),T=chordTones(c);let n=40+((lowPc-40)%12+12)%12;const v=[n];
  while(v.length<6){let m=v[v.length-1]+3;while(m<=71&&!T.includes(((m%12)+12)%12))m++;if(m>71)break;v.push(m)}return v}
const COMP_ALIAS={pad:'g_sustain',beats:'g_beats',off2:'g_off',arp:'g_arp',back:'auto',eighth:'pop8'};
const compById=id=>COMP_LIB.find(x=>x.id===(COMP_ALIAS[id]||id));
const compFits=(c,r)=>(!c.slots||c.slots===r.slots)&&(!c.meter||c.meter===r.meter)&&!(c.slots===12&&c.genre==='Waltz'&&/\/8$/.test(r.meter||''));
function compGen(c,r){const n=r.slots,bt=r.beats,a=Array(n).fill('.');
  if(c.gen==='sustain')a[0]='C';
  else if(c.gen==='beats')bt.forEach((b,i)=>a[b]=i?'c':'C');
  else if(c.gen==='off')bt.forEach((b,i)=>{if(i)a[b]='c'});
  else if(c.gen==='oompah'){bt.forEach((b,i)=>a[b]=i?'c':'L');if(bt.length>=4&&bt.length%2===0)a[bt[bt.length/2]]='5'}
  else if(c.gen==='arp8'){const m=(r.meter||'4/4').split('/'),e=(+m[0]||4)*(m[1]==='8'?1:m[1]==='2'?4:2),st=Math.max(1,Math.round(n/e));for(let i=0;i<n;i+=st)a[i]=i?'c':'C'}
  else if(c.gen==='arp'){const st=r.meter.endsWith('/8')?1:2;for(let i=0;i<n;i+=st)a[i]=i?'c':'C'}
  return a.join('')}
function defaultCompId(r,tr){if(r.dcomp&&r.dcomp[tr]){const c=compById(r.dcomp[tr]);if(c&&compFits(c,r))return c.id}if(tr==='keys')return 'g_sustain';const n=((r.name||'')+' '+(r.id||'')).toLowerCase(),g=genreOf(r),s=r.slots;
  const pick=id=>{const c=compById(id);return c&&compFits(c,r)?id:null};
  const byName=[[/cut.?time|samba2/,'samba_ct'],[/bossa/,'bossa'],[/samba/,'samba'],[/salsa|son\b|mambo|montuno/,'montuno'],[/cha/,'chacha'],[/rumba/,'rumba'],[/ballad|slow/,s===24?'slow128':'popballad'],[/half/,'halfpad'],[/shuffle/,'shuffle'],[/funk/,'funk16'],[/gospel/,'gospel'],
    [/country|two.?step|train/,'country'],[/milonga/,'milonga'],[/tango/,'tango'],[/maqsum/,'maqsum'],[/baladi/,'baladi'],[/jazz.?waltz/,'jazzwaltz'],[/swing|jazz/,'charleston']];
  for(const[re,id]of byName)if(re.test(n)&&pick(id))return id;
  const byGenre={'Pop & Rock':'pop8','Jazz':'charleston','Blues & Soul':s===24?'shuffle':'funk16','Country & Folk':'country','Latin':'chacha','Tango':'tango','Waltz':'waltz','Klezmer & European':'klezoom','Balkan':'polka'}[g];
  if(byGenre&&pick(byGenre))return byGenre;if(s===12&&/\/8$/.test(r.meter)&&pick('jig68'))return 'jig68';if(s===12&&pick('waltz'))return 'waltz';if(s===8)return 'polka';return 'g_beats'}
// the pattern a track plays for a rhythm: {bars:[string...], len, play, id}
function compPat(r,tr,over){const o=(r.comp||{})[tr]||{};let id=over&&over!=='auto'?(COMP_ALIAS[over]||over):(o.steps?null:(o.lib||(tr==='piano'&&r.piano&&r.piano!=='auto'?(COMP_ALIAS[r.piano]||r.piano):null)||defaultCompId(r,tr)));
  if(id==='auto')id=defaultCompId(r,tr);
  if(!id&&o.steps)return{bars:o.steps.split('|'),len:o.len||'short',play:o.play||'chords',id:'custom'};
  let c=compById(id);if(!c||!compFits(c,r))c=compById(defaultCompId(r,tr));
  return{bars:(c.gen?compGen(c,r):c.p).split('|'),len:(over?null:o.len)||c.len,play:(over?null:o.play)||c.play||'chords',id:c.id}}

// ---------- piano notation (Styles screen) ----------
function pianoLine(r,chs){const tr=(ST&&ST.transpose)||0,P=compPat(r,'piano'),nS=r.slots,NB=Math.max(P.bars.length,Math.min(4,chs.length)),K=pvKey(chs),out=[];let prev=null,k2=0;
  const sp=(m,c)=>{const pc=((m%12)+12)%12;let deg=null;try{const t=chordTones(c).map(x=>((x-tr)%12+12)%12),ix=t.indexOf(pc);deg=['R','3','5','7'][ix]||null;if(ix===0&&/\/[A-G]/.test(c))deg='5'}catch(e){}return spellPc(pc,c,deg,K)};
  for(let b=0;b<NB;b++){const c=chs[b%chs.length],str=P.bars[b%P.bars.length]||'',H=[];
    for(let i=0;i<Math.min(str.length,nS);i++){const ch=str[i];if(ch==='.'||ch===' '||ch==='-')continue;H.push({s:i,ch})}
    H.forEach((h,j)=>{const nx=j+1<H.length?H[j+1].s:nS,gap=nx-h.s,shortL=nS>=12?2:1,d=P.len==='legato'||P.play==='arp'||P.play==='broken'?gap:Math.min(gap,shortL);let ms,staff;
      const cc=h.ch==='A'?chs[(b+1)%chs.length]:c;
      if('L5XY'.includes(h.ch)){let m;try{const rn=nearPc(bassPcOf(c),41);m=(h.ch==='L'||h.ch==='X')?rn:rn+((chordTones(c)[2]-bassPcOf(c)+12)%12)}catch(e){return}out.push({s:b*nS+h.s,d:Math.min(6,(H.slice(j+1).find(q=>'L5XY'.includes(q.ch))||{s:nS}).s-h.s),staff:'b',kind:h.ch,chord:c,notes:[m-tr].map(m=>({midi:m,sp:sp(m,c)}))});if(h.ch==='L'||h.ch==='5')return}
      {const c=cc;let vc;try{vc=voicing(c,prev,64)}catch(e){return}prev=vc;vc=vc.map(x=>x-tr);
        if(P.play==='broken'){if(j===0)k2=0;ms=[brokenNote(c,k2)-tr];k2++}else if(P.play==='arp'){const seq=[vc[0]-12,vc[0],vc[1],vc[2],vc[vc.length-1]+(vc.length>3?0:12),vc[2],vc[1],vc[0]];ms=[seq[k2%seq.length]];k2++}else ms=vc;staff=ms[0]<57&&ms.length===1?'b':'t';
      out.push({s:b*nS+h.s,d:h.ch==='A'?gap:d,staff,kind:h.ch==='A'?'C':h.ch,chord:c,notes:ms.map(m=>({midi:m,sp:sp(m,c)}))})}})}
  return{line:out,bars:NB,name:(compById(P.id)||{}).name||'My pattern'}}
function drawPianoNotation(r,box,pl,opt){opt=opt||{};const nS1=r.slots,NB=pl.bars,nS=nS1*NB,bt1=r.beats,bt=[].concat(...Array.from({length:NB},(_,k)=>bt1.map(b=>b+k*nS1)));
  const sp=10,U=sp/250,FS=4*sp,ink='#111';
  const minW=nS<=8?3.4*sp:nS<=16?2.6*sp:2.1*sp,W16=Math.max(minW,Math.min(4.4*sp,(NB>1?1100:720)/nS)),BG=NB>1?1.6*sp:0;
  const [mn,md]=r.meter.split('/');const tsw=Math.max(...[mn,md].map(t=>[...t].reduce((a,c)=>a+TSW[+c],0)))*U;
  const left=14+1.6*sp+1.2*sp+tsw+1.4*sp,right=2.6*sp,width=left+nS*W16+BG*(NB-1)+right,topT=6.5*sp,topB=topT+4*sp+7.5*sp,H=topB+4*sp+5.5*sp;
  const ST2={t:{top:topT,yb:topT+4*sp,base:4*7+2},b:{top:topB,yb:topB+4*sp,base:2*7+4}};
  const svg=svgEl('svg',{viewBox:`0 0 ${width} ${H}`,class:'notation',style:'width:100%;max-width:'+Math.round(width*1.3)+'px;font-family:GDBravura;margin-top:6px'},box);
  const T=(g,ch,x,y)=>{const e=svgEl('text',{x,y,'font-size':FS,fill:ink,'font-family':'GDBravura'},g);e.textContent=ch;return e};
  const g0=svgEl('g',{},svg);svgEl('rect',{x:0,y:0,width,height:H,fill:'#fdfcf8',rx:8},g0);
  const xe=width-1.2*sp,X=s=>left+s*W16+Math.floor(s/nS1)*BG,HW=295*U,isEighthMeter=md==='8';
  {const e=svgEl('text',{x:14,y:topT-4.4*sp,style:'font:700 12px Georgia,serif;fill:#444'},g0);e.textContent='Piano · '+pl.name}
  svgEl('rect',{x:14,y:topT,width:.16*sp,height:topB+4*sp-topT,fill:ink},g0);
  svgEl('rect',{x:xe-.5*sp,y:topT,width:.5*sp,height:topB+4*sp-topT,fill:ink},g0);svgEl('rect',{x:xe-1.2*sp,y:topT,width:.16*sp,height:topB+4*sp-topT,fill:ink},g0);
  for(let k=1;k<NB;k++)svgEl('rect',{x:X(k*nS1)-BG*.55,y:topT,width:.16*sp,height:topB+4*sp-topT,fill:ink},g0);
  Object.entries(ST2).forEach(([key,S])=>{const Y=pos=>S.yb-pos*sp/2;
    for(let i=0;i<5;i++)svgEl('rect',{x:14,width:width-14-1.2*sp,y:S.top+i*sp-.065*sp,height:.13*sp,fill:ink},g0);
    T(g0,key==='t'?'':'',14+.6*sp,Y(key==='t'?2:6));
    const tx=14+.6*sp+382*U+1.2*sp;[[mn,Y(6)],[md,Y(2)]].forEach(([t,y])=>{const w=[...t].reduce((a,c)=>a+TSW[+c],0)*U;T(g0,[...t].map(c=>String.fromCharCode(0xE080+ +c)).join(''),tx+(tsw-w)/2,y)});
    [1.5,2.5].forEach(k=>svgEl('circle',{cx:xe-1.85*sp,cy:S.top+k*sp,r:.25*sp,fill:ink},g0))});
  for(let k=0;k<NB;k++){const e=svgEl('text',{x:X(k*nS1),y:topT-2*sp,style:'font:700 15px Georgia,serif;fill:#222'},g0);e.textContent=(opt.chs||[])[k%((opt.chs||[1]).length)]||''}
  const groups=bt.map((b,i)=>[b,bt[i+1]||nS]);
  Object.entries(ST2).forEach(([key,S])=>{const Y=pos=>S.yb-pos*sp/2,posOf=n=>{const oc=Math.floor((n.midi-n.sp.acc)/12)-1;return oc*7+n.sp.li-S.base};
    const g=svgEl('g',{},svg),accSeen={},ons={};pl.line.filter(e=>e.staff===key).forEach(e=>{if(!ons[e.s])ons[e.s]=e});
    const rest=(x,dur)=>{const ch=dur>=16?'':dur>=8?'':dur>=4?'':dur>=2?'':'';const y=dur>=16?Y(6):dur>=8?Y(4):dur>=4?Y(4):Y(3);T(g,ch,x,y);
      if(dur===3||dur===6||dur===12)T(g,'',x+(dur>=4?270:250)*U+.3*sp,Y(5))};
    const fillRest=(from,to)=>{groups.forEach(([a,b])=>{let p=Math.max(a,from);const e=Math.min(b,to);while(p<e){const rel=p-a;let d=1;if(rel===0&&e-p>=b-a&&b-a>=3)d=b-a;else if(rel%4===0&&e-p>=4)d=4;else if(rel%2===0&&e-p>=2)d=2;rest(X(p),d);p+=d}})};
    const keys=Object.keys(ons).map(Number).sort((a,b)=>a-b);if(!keys.length)fillRest(0,nS);else fillRest(0,keys[0]);
    const notes=[];
    keys.forEach((s,k)=>{const barEnd=(Math.floor(s/nS1)+1)*nS1,nx=Math.min(k+1<keys.length?keys[k+1]:nS,barEnd),gap=Math.min(nx-s,Math.max(1,ons[s].d)),rel=s%nS1;let d;
      const gi=groups.findIndex(([a,b])=>s>=a&&s<b),[ga,gb]=groups[gi];
      if(!isEighthMeter&&nS1===16&&rel%8===0&&gap>=6&&gap<8)d=6;else if(!isEighthMeter&&s===ga&&gap>=8&&nS1===16&&(rel===0||rel===8)){d=gap>=16&&rel===0?16:gap>=12&&rel===0?12:8}
      else if(!isEighthMeter&&s===ga&&gap>=8&&nS1===12&&rel===0){d=gap>=12?12:8}
      else{const lim=gb-s;const gg=Math.min(gap,lim);d=gg>=6&&(gb-ga)>=6&&s===ga?6:gg>=4&&(s-ga)%4===0?4:gg>=3?3:gg>=2?2:1}
      notes.push({s,d,e:ons[s],g:gi});if(d<nx-s)fillRest(s+d,nx)});
    const head=n=>{const x=X(n.s);n.x=x;const ps=n.e.notes.map(m=>({m,pos:posOf(m)})).sort((a,b)=>a.pos-b.pos);n.ps=ps;n.lo=ps[0].pos;n.hi=ps[ps.length-1].pos;
      for(let L=-2;L>=n.lo;L-=2)svgEl('rect',{x:x-.4*sp,y:Y(L)-.08*sp,width:HW+.8*sp,height:.16*sp,fill:ink},g);
      for(let L=10;L<=n.hi;L+=2)svgEl('rect',{x:x-.4*sp,y:Y(L)-.08*sp,width:HW+.8*sp,height:.16*sp,fill:ink},g);
      const bar=Math.floor(n.s/nS1);let ai=0,lastPos=-99,shifted=false;
      ps.forEach(({m,pos})=>{const key2=bar+':'+m.sp.li+':'+Math.floor((m.midi-m.sp.acc)/12),prev=accSeen[key2]||0;
        if(m.sp.acc!==prev){T(g,m.sp.acc>0?'':m.sp.acc<0?'':'',x-1.25*sp-ai*1.05*sp,Y(pos));accSeen[key2]=m.sp.acc;ai++}
        const sh=pos-lastPos===1&&!shifted;shifted=sh;lastPos=pos;
        T(g,n.d>=16?'':n.d>=8?'':'',x+(sh?HW-.1*sp:0),Y(pos));
        if(n.d===3||n.d===6||n.d===12)T(g,'',x+HW*(sh?2:1)+.35*sp,Y(pos%2===0?pos+1:pos))})};
  const byG={};notes.forEach(n=>{(byG[n.g]=byG[n.g]||[]).push(n)});
  Object.values(byG).forEach(L=>{L.forEach(head);const beam=L.filter(n=>n.d<4);const avg=L.reduce((a,n)=>a+(n.lo+n.hi)/2,0)/L.length,up=avg<4;
    const tipOf=n=>up?Y(n.hi)-3.5*sp:Y(n.lo)+3.5*sp;let by=null;if(beam.length>1)by=up?Math.min(...beam.map(tipOf)):Math.max(...beam.map(tipOf));
    L.forEach(n=>{if(n.d>=16)return;const isB=beam.length>1&&n.d<4,tip=isB?by:tipOf(n),root=up?Y(n.lo):Y(n.hi),sx=up?n.x+HW-.06*sp:n.x+.06*sp;n.sx=sx;
      svgEl('rect',{x:sx-.06*sp,y:Math.min(root,tip),width:.12*sp,height:Math.abs(tip-root),fill:ink},g);
      if(!isB&&n.d<4)T(g,up?(n.d===1?'':''):(n.d===1?'':''),sx-.06*sp,tip);
      if(n.e.kind==='C'&&key==='t'){const ay=up?Math.max(Y(-3),Y(n.lo)+2.2*sp):Math.min(Y(9),Y(n.hi)-1.4*sp);const e=svgEl('text',{x:n.x+HW/2,y:ay,'font-size':FS,'font-family':'GDBravura',fill:ink,'text-anchor':'middle'},g);e.textContent=''}});
    if(beam.length>1){const bw=.5*sp;svgEl('rect',{x:beam[0].sx-.06*sp,y:up?by:by-bw,width:beam[beam.length-1].sx-beam[0].sx+.12*sp,height:bw,fill:ink},g);
      beam.forEach((n,k)=>{if(n.d!==1)return;const nx=beam[k+1],pv=beam[k-1];const y2=up?by+.75*sp:by-.75*sp-bw;
        if(nx&&nx.d===1)svgEl('rect',{x:n.sx-.06*sp,y:y2,width:nx.sx-n.sx+.12*sp,height:bw,fill:ink},g);
        else if(!(pv&&pv.d===1)){const Lw=1.1*sp;const toR=!pv;svgEl('rect',{x:toR?n.sx:n.sx-Lw,y:y2,width:Lw,height:bw,fill:ink},g)}})}})});
  return svg}

// ---------- Styles screen: Piano & keys card ----------
function buildCompCard(r,save){const box=$('compCard');if(!box)return;const nS=r.slots,bt=r.beats;r.comp=r.comp||{};
  const SYM={C:'●',c:'•',L:'B',5:'5',X:'B●',Y:'5●',A:'→●'};
  let h='<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b class="mname">Piano &amp; keys</b><span class="hint" style="flex:1">What the piano and the keys (organ / strings) play in this style. Pick a ready pattern from the library or click the boxes to make your own. ● chord accent · • soft chord (Shift-click) · B bass note with the left hand (Alt-click; again = 5th, then bass + chord). → anticipation: the next chord played early (Shift-click twice).</span>'+
    '<label title="Hear the keys too when you press ▶ Preview">Keys in preview <input type="checkbox" id="pvKeys" '+(LS.get('pvKeys',true)?'checked':'')+'></label></div>';
  ['piano','keys'].forEach(tr=>{const P=compPat(r,tr),o=r.comp[tr]||{};const lib=COMP_LIB.filter(c=>compFits(c,r));
    h+='<div class="comprow"><div class="compctl"><b>'+(tr==='piano'?'Piano':'Keys')+'</b><select data-t="'+tr+'" class="cpLib">'+(P.id==='custom'?'<option value="custom" selected>My pattern (edited)</option>':'')+
      lib.map(c=>'<option value="'+c.id+'"'+(c.id===P.id?' selected':'')+'>'+c.name+(c.genre?' · '+c.genre:'')+'</option>').join('')+'</select>'+
      '<select data-t="'+tr+'" class="cpPlay"><option value="chords">Play chords</option><option value="arp"'+(P.play==='arp'?' selected':'')+'>Arpeggio</option></select>'+
      '<select data-t="'+tr+'" class="cpLen"><option value="short">Short</option><option value="legato"'+(P.len==='legato'?' selected':'')+'>Held</option></select>'+
      (tr==='keys'?'<select id="cpKeysOn" title="Keys in songs that use this style"><option value="">Keys: per song part</option><option value="on"'+(r.keys==='on'?' selected':'')+'>Keys: always on</option><option value="off"'+(r.keys==='off'?' selected':'')+'>Keys: always off</option></select>':'')+
      '<button data-t="'+tr+'" class="cpBars">'+(P.bars.length>1?'− 2nd bar':'＋ 2nd bar')+'</button>'+(P.id==='custom'?'<button data-t="'+tr+'" class="cpReset" title="Back to the pattern chosen for this style">↺ Default</button>':'')+'</div>'+
      '<table class="grid"><tr>'+P.bars.map((bs,k)=>(k?'<td class="bargap"></td>':'')+Array.from({length:nS},(_,i)=>(i&&bt.includes(i)?'<td class="gap"></td>':'')+'<th>'+(bt.includes(i)?(bt.indexOf(i)+1):'')+'</th>').join('')).join('')+'</tr><tr>'+
      P.bars.map((bs,k)=>(k?'<td class="bargap"></td>':'')+Array.from({length:nS},(_,i)=>{const ch=bs[i]||'.';return (i&&bt.includes(i)?'<td class="gap"></td>':'')+'<td><div class="c cp '+(bt.includes(i)?'bt ':'')+(ch==='C'||ch==='A'?'v3':ch==='c'||ch==='X'||ch==='Y'?'v2':ch==='L'||ch==='5'?'v1':'')+'" data-t="'+tr+'" data-k="'+k+'" data-i="'+i+'">'+(SYM[ch]||'')+'</div></td>'}).join('')).join('')+'</tr></table></div>'});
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
      a[i]=e.altKey?({L:'5',5:'X',X:'Y',Y:'.'}[cur]||'L'):e.shiftKey?({c:'A',A:'.'}[cur]||'c'):(cur==='.'?'C':'.');b[k]=a.join('');o.steps=b.join('|');save()};
    c.oncontextmenu=e=>{e.preventDefault();const t=c.dataset.t,k=+c.dataset.k,i=+c.dataset.i,o=own(t),b=o.steps.split('|'),a=b[k].split('');a[i]='.';b[k]=a.join('');o.steps=b.join('|');save()}})}

// ---------- Instruments module: Piano and Bass panels ----------
const PIANO_CARDS={piano:['Grand','Concert grand (Steinway B)'],upright:['Upright','Home upright, warmer and softer'],rhodes:['Rhodes','Electric piano, bell tone + tremolo'],wurli:['Wurlitzer','Electric piano, reedy bark'],epfm:['FM piano','80s digital electric piano'],clav:['Clavinet','Funky and percussive'],vibes:['Vibraphone','Mallets, soft bell']};
const BASS_CARDS=[[16,'Tuba','Brass-band tuba (Balkan, oom-pah)'],[0,'Fingered','Round, warm electric bass'],[4,'Picked','Played with a pick, punchy'],[3,'Fretless','Smooth and singing'],[2,'Muted','Short, palm-muted notes'],[6,'Upright','Acoustic double bass'],[8,'Slap','Funky slap bass'],[11,'Synth','Analog synth bass'],[15,'Sub','Pure deep sine']];
const BASS_STR=[43,38,33,28],BASS_FRETS=15;let IPV={key:{},dot:{},hand:5};
function knob(label,val,min,max,def,fmt,onch){const w=document.createElement('div');w.className='knob';w.title=label+' · drag up/down · double-click = default';
  w.innerHTML='<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="29" class="kr"/><path class="ka"/><circle cx="32" cy="32" r="21" class="kb"/><line class="kp" x1="32" y1="32" x2="32" y2="14"/></svg><div class="kv"></div><div class="kl">'+label+'</div>';
  const arc=w.querySelector('.ka'),pl=w.querySelector('.kp'),kv=w.querySelector('.kv');
  const pt=a=>{const r=(a-90)*Math.PI/180;return[32+27*Math.cos(r),32+27*Math.sin(r)]};
  const draw=()=>{const f=(val-min)/(max-min),a=-135+270*f,[x0,y0]=pt(-135),[x1,y1]=pt(a);arc.setAttribute('d','M'+x0+' '+y0+' A27 27 0 '+(270*f>180?1:0)+' 1 '+x1+' '+y1);pl.setAttribute('transform','rotate('+a+' 32 32)');kv.textContent=fmt(val)};
  const set=v=>{v=Math.max(min,Math.min(max,Math.round(v)));if(v===val)return;val=v;draw();onch(v)};
  w.onpointerdown=e=>{e.preventDefault();w.setPointerCapture(e.pointerId);const y0=e.clientY,v0=val;w.onpointermove=ev=>set(v0+(y0-ev.clientY)*(max-min)/160)};
  w.onpointerup=()=>{w.onpointermove=null};w.ondblclick=()=>set(def);w.onwheel=e=>{e.preventDefault();set(val-Math.sign(e.deltaY)*Math.max(1,(max-min)/40))};
  draw();return w}
function pianoArt(k){const body={piano:'#0c0c0e',upright:'#5a3622',rhodes:'#1b1b1d',wurli:'#c0392b',epfm:'#3a2a1e',clav:'#8a5a32',vibes:'#2b2b2b'}[k]||'#111';
  if(k==='piano')return '<svg viewBox="0 0 240 120" class="iart"><defs><linearGradient id="gpL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a40"/><stop offset="1" stop-color="#050506"/></linearGradient></defs>'+
    '<path d="M30 70 L60 22 L200 8 L214 18 L120 70 Z" fill="url(#gpL)" stroke="#555" stroke-width=".8"/><line x1="120" y1="70" x2="196" y2="14" stroke="#777" stroke-width="1.4"/>'+
    '<path d="M22 70 H170 Q214 70 220 84 V96 H22 Z" fill="'+body+'" stroke="#444"/><rect x="26" y="76" width="92" height="8" fill="#f2eee4"/>'+Array.from({length:15},(_,i)=>'<rect x="'+(30+i*6)+'" y="76" width="3" height="5" fill="#111"/>').join('')+
    '<rect x="30" y="96" width="6" height="20" fill="#111"/><rect x="196" y="96" width="6" height="20" fill="#111"/><rect x="110" y="96" width="5" height="16" fill="#111"/><ellipse cx="120" cy="118" rx="100" ry="2.5" fill="rgba(0,0,0,.35)"/></svg>';
  if(k==='upright')return '<svg viewBox="0 0 240 120" class="iart"><rect x="50" y="10" width="140" height="78" rx="4" fill="'+body+'" stroke="#2a180e"/><rect x="62" y="20" width="116" height="40" rx="3" fill="#6d4329" stroke="#3a2214"/>'+
    '<rect x="44" y="64" width="152" height="10" fill="#3a2214"/><rect x="52" y="66" width="136" height="7" fill="#f2eee4"/>'+Array.from({length:22},(_,i)=>'<rect x="'+(55+i*6)+'" y="66" width="3" height="4" fill="#111"/>').join('')+
    '<rect x="56" y="88" width="8" height="26" fill="'+body+'"/><rect x="176" y="88" width="8" height="26" fill="'+body+'"/><rect x="50" y="110" width="140" height="5" fill="#2a180e"/></svg>';
  if(k==='vibes')return '<svg viewBox="0 0 240 120" class="iart"><rect x="20" y="46" width="200" height="8" fill="#555"/>'+Array.from({length:18},(_,i)=>'<rect x="'+(24+i*11)+'" y="'+(30+i*.8)+'" width="8" height="'+(40-i*.9)+'" rx="2" fill="#c9ccd2" stroke="#888"/>').join('')+
    Array.from({length:18},(_,i)=>'<rect x="'+(26+i*11)+'" y="76" width="4" height="'+(30-i)+'" fill="#999"/>').join('')+'<rect x="24" y="104" width="4" height="12" fill="#333"/><rect x="212" y="104" width="4" height="12" fill="#333"/></svg>';
  const top={rhodes:'#2b2b2e',wurli:'#d9483a',epfm:'#1f1f22',clav:'#a87444'}[k]||body;
  return '<svg viewBox="0 0 240 120" class="iart"><path d="M18 44 L222 44 L230 78 L10 78 Z" fill="'+top+'" stroke="#000"/><rect x="10" y="78" width="220" height="12" fill="'+body+'" stroke="#000"/><rect x="26" y="66" width="188" height="11" fill="#f2eee4"/>'+
    Array.from({length:30},(_,i)=>'<rect x="'+(29+i*6.2)+'" y="66" width="3" height="6" fill="#111"/>').join('')+(k==='rhodes'?'<text x="120" y="58" style="font:700 10px Georgia;fill:#ddd;text-anchor:middle">Rhodes</text>':k==='wurli'?'<text x="120" y="58" style="font:italic 700 10px Georgia;fill:#fff;text-anchor:middle">Wurli</text>':'')+
    '<rect x="26" y="90" width="5" height="26" fill="#333"/><rect x="209" y="90" width="5" height="26" fill="#333"/><path d="M26 116 L60 90 M214 116 L180 90" stroke="#333" stroke-width="3"/></svg>'}
function keyboardSvg(lo,hi){const W=22,blk=[1,3,6,8,10],whites=[];for(let n=lo;n<=hi;n++)if(!blk.includes(n%12))whites.push(n);
  let h='<svg viewBox="0 0 '+(whites.length*W+2)+' 112" class="ikeys">';const xOf={};whites.forEach((n,i)=>{xOf[n]=1+i*W;h+='<rect class="wk" data-n="'+n+'" x="'+(1+i*W)+'" y="1" width="'+(W-1)+'" height="108" rx="3"/>'+(n%12===0?'<text x="'+(1+i*W+W/2)+'" y="100">C'+(n/12-1)+'</text>':'')});
  for(let n=lo;n<=hi;n++)if(blk.includes(n%12)){const x=xOf[n-1]+W-7;h+='<rect class="bk" data-n="'+n+'" x="'+x+'" y="1" width="13" height="68" rx="2"/>'}
  return h+'</svg>'}
function fretX(f){const L=1000;return 70+L*(1-Math.pow(2,-f/12))}
function fretboardSvg(){const W=fretX(BASS_FRETS)+90,y0=22,gap=22,yS=s=>y0+s*gap;let h='<svg viewBox="0 0 '+W+' 112" class="ifret"><defs><linearGradient id="nkG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a2a17"/><stop offset=".5" stop-color="#6b3d22"/><stop offset="1" stop-color="#3b2010"/></linearGradient></defs>';
  h+='<path d="M0 26 Q20 8 60 12 L70 12 L70 100 L60 100 Q20 104 0 86 Z" fill="#2a2a2d"/>'+'<rect x="66" y="12" width="'+(fretX(BASS_FRETS)-66+30)+'" height="88" fill="url(#nkG)"/>'+'<path d="M'+(fretX(BASS_FRETS)+30)+' 4 Q'+(W-10)+' 0 '+W+' 20 V92 Q'+(W-10)+' 112 '+(fretX(BASS_FRETS)+30)+' 108 Z" fill="#7a1f1f"/>';
  h+='<rect x="66" y="12" width="5" height="88" fill="#efe9da"/>';for(let f=1;f<=BASS_FRETS;f++)h+='<rect x="'+(fretX(f)-1.2)+'" y="12" width="2.4" height="88" fill="#c9c9c9"/>';
  [3,5,7,9,15].forEach(f=>h+='<circle cx="'+((fretX(f)+fretX(f-1))/2)+'" cy="56" r="4.5" fill="#efe9da" opacity=".85"/>');[12].forEach(f=>{const x=(fretX(f)+fretX(f-1))/2;h+='<circle cx="'+x+'" cy="40" r="4.5" fill="#efe9da" opacity=".85"/><circle cx="'+x+'" cy="72" r="4.5" fill="#efe9da" opacity=".85"/>'});
  for(let f=1;f<=BASS_FRETS;f+=2)if(f!==1)h+='<text x="'+((fretX(f)+fretX(f-1))/2)+'" y="110">'+f+'</text>';
  BASS_STR.forEach((o,s)=>{h+='<rect x="10" y="'+(yS(s)+11-.8-s*.4)+'" width="'+(W-30)+'" height="'+(1.6+s*.8)+'" fill="#d8d4cc"/>'+'<text x="40" y="'+(yS(s)+15)+'" class="sn">'+['G','D','A','E'][s]+'</text>'});
  BASS_STR.forEach((o,s)=>{for(let f=0;f<=BASS_FRETS;f++){const x=f?(fretX(f)+fretX(f-1))/2:58;h+='<g class="fd" data-s="'+s+'" data-f="'+f+'"><circle cx="'+x+'" cy="'+(yS(s)+11)+'" r="9"/><text x="'+x+'" y="'+(yS(s)+15)+'">'+['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][(o+f)%12]+'</text></g>'}});
  return h+'</svg>'}
function fretPos(n){let best=null;BASS_STR.forEach((o,s)=>{const f=n-o;if(f<0||f>BASS_FRETS)return;const sc=Math.abs(f-IPV.hand)+(f===0?-1:0);if(!best||sc<best.sc)best={s,f,sc}});return best}
function instFlash(g,n,t,len){const box=$('kitBox');if(!box||!box.open||LS.get('view','pads')!==g)return;const d=Math.max(0,t-performance.now()),L=Math.max(110,Math.min(900,(len||200)-20));
  let el;if(g==='piano'){el=IPV.key[n]}else{const p=fretPos(n);if(!p)return;el=IPV.dot[p.s+':'+p.f];IPV.hand=p.f?p.f:IPV.hand}
  if(!el)return;uiTimers.push(setTimeout(()=>{el.classList.add('on');setTimeout(()=>el.classList.remove('on'),L)},d))}
function setInstFx(k,key,v){INSTFX[k]=Object.assign(IFX()[k],{[key]:v});LS.set('instfx',INSTFX);SYN.applyFx()}
function buildInstPanel(k){const box=$(k==='piano'?'viewPiano':'viewBass');if(!box)return;if(!ST||!ST.band){box.innerHTML='<div class="hint">Open a song first.</div>';return}
  const F=IFX()[k],B=ST.band,cur=k==='piano'?(B.pianoSnd||'piano'):ST.tone;
  const cards=k==='piano'?PIANO_SNDS.map(x=>[x].concat(PIANO_CARDS[x]||[INSTS[x].name,''])):BASS_CARDS;
  let curName=k==='piano'?(PIANO_CARDS[cur]||[INSTS[cur].name])[0]:((BASS_CARDS.find(c=>c[0]===cur)||[0,TONES[cur]||'Bass'])[1]);
  box.innerHTML='<div class="ihead"><div class="iname"><span class="lbl">'+(k==='piano'?'PIANO':'BASS')+'</span><b>'+curName+'</b><span class="hint">'+(k==='piano'?'Plays the Piano track. Saved with this song.':'Saved with this song. In MIDI mode this also picks the DR-670 bass tone.')+'</span></div>'+
    (k==='piano'?'<div class="iartbox">'+pianoArt(cur)+'</div>':'')+'<div class="iknobs"></div><button class="itry">▶ Try</button></div>'+
    '<div class="icards">'+cards.map(c=>'<button class="icard'+(c[0]===cur?' on':'')+'" data-k="'+c[0]+'"><b>'+c[1]+'</b><span>'+c[2]+'</span></button>').join('')+'</div>'+
    '<div class="iplay">'+(k==='piano'?keyboardSvg(36,96):fretboardSvg())+'</div><div class="hint">'+(k==='piano'?'Click a key to hear it. Keys light up while the song plays.':'Click the neck to hear a note. Notes light up on the neck while the song plays.')+'</div>';
  const kn=box.querySelector('.iknobs'),tf=v=>v===0?'Flat':v<0?'Dark '+(-v):'Bright '+v;
  kn.appendChild(knob('Volume',MIX[k].lvl,0,150,100,v=>v+'%',v=>{MIX[k].lvl=v;saveMix();buildMixer()}));
  kn.appendChild(knob('Tone',F.tone,-100,100,0,tf,v=>setInstFx(k,'tone',v)));
  kn.appendChild(knob('Space',F.space,0,100,k==='piano'?50:0,v=>v?v+'%':'Dry',v=>{setInstFx(k,'space',v);if(k==='piano'&&BND.epw)BND.epw()}));
  kn.appendChild(knob('Dynamics',F.dyn,0,100,50,v=>v<25?'Even':v>75?'Wide':v===50?'Natural':v<50?'Gentle':'Strong',v=>setInstFx(k,'dyn',v)));
  if(k==='piano'){const PP=['','g_broken','g_arp'];kn.appendChild(knob('Pattern',Math.max(0,PP.indexOf(B.pianoPat||'')),0,2,0,v=>['Style','Broken 8ths','Arpeggio'][v],v=>{B.pianoPat=PP[v]||'';if(!B.pianoPat)delete B.pianoPat;saveSong();BND.prepare();if($('bPianoPat'))$('bPianoPat').value=B.pianoPat||''}))}
  if(k==='bass')kn.appendChild(knob('Octave',ST.oct,0,2,1,v=>['Low','Mid','High'][v],v=>{if(typeof setBassOct==='function')setBassOct(v);else{ST.oct=v;saveSong()}}));
  box.querySelectorAll('.icard').forEach(b=>b.onclick=()=>{if(k==='piano'){B.pianoSnd=b.dataset.k;saveSong();BND.prepare();buildBand();buildMixer()}
    else{ST.tone=+b.dataset.k;saveSong();sendTone();SYN.loadBass();['toneSel','stTone'].forEach(id=>{if($(id))$(id).value=ST.tone})}buildInstPanel(k)});
  const play=(n,v,t,l)=>{if(sndOn())SYN.unlock();if(k==='piano')note(BAND_CH.piano,n,v,t,l,'piano');else note(bch(),n,v,t,l)};
  if(k==='piano'){IPV.key={};box.querySelectorAll('.ikeys rect').forEach(r=>{IPV.key[+r.dataset.n]=r;r.onpointerdown=()=>{BND.prepare();play(+r.dataset.n,100,performance.now()+15,700)}})}
  else{IPV.dot={};box.querySelectorAll('.fd').forEach(g=>{const s=+g.dataset.s,f=+g.dataset.f;IPV.dot[s+':'+f]=g;g.onpointerdown=()=>{IPV.hand=f||IPV.hand;play(BASS_STR[s]+f,100,performance.now()+15,600)}})}
  box.querySelector('.itry').onclick=()=>{if(k==='piano')BND.prepare();const t0=performance.now()+120,q=60000/96;
    if(k==='piano')[[0,[48,60,64,67]],[2,[45,60,64,69]],[4,[41,60,65,69]],[6,[43,59,62,67]],[8,[36,55,60,64]]].forEach(([b,ns])=>ns.forEach(n=>play(n,b===8?84:96,t0+b*q,b===8?1500:q*1.9)));
    else{const o=12*(ST.oct-1);[[0,36],[1,43],[2,45],[3,40],[4,41],[5,45],[6,43],[7,35],[8,36]].forEach(([b,n])=>play(n+o,100,t0+b*q,q*.9))}}}
