// ================= Export: MP3 / WAV / MIDI =================
// The song is generated the same way it plays live (same events, same mixer), but faster than real time:
// audio is rendered in an OfflineAudioContext, MIDI is written as a Standard MIDI File (format 1).
const EXP=(()=>{
  const TRK=['drums','bass','piano','keys','guitar','lead','guide','click'];
  const TRN={drums:'Drums',bass:'Bass',piano:'Piano',keys:'Keys',guitar:'Guitar',lead:'Melodic',guide:'Guide',click:'Click'};
  const SR=44100,LEAD=0,TAIL=3;
  const trackOf=(bytes,grp)=>{const ch=bytes[0]&15;if(grp==='click')return'click';if(ch===dch())return'drums';if(ch===bch())return'bass';if(ch<5)return CH_TRACK[ch];return'drums'};

  // ---------- 1. generate every event of the song (no sound, no UI) ----------
  function plan(opt){
    const sv={queue,genPos,genT,genBars,countLeft,jumpTo,ending,holding,holdFrom,segSwitch,SECP,VOX,ui,segNextIdx};
    const bars=[],extra=[];
    try{ui=()=>{};segNextIdx=()=>-1;
      queue=[];genBars=[];genPos=nextPlayable(0);jumpTo=null;ending=false;holding=false;segSwitch=null;countLeft=opt.count?ST.countIn:0;introLeft=0;if(ST.intro>0){setupIntro();if(introLeft)countLeft=0}genT=0;VOX={};
      for(let guard=0;guard<4000;guard++){const t0=genT,isCount=countLeft>0||introLeft>0,nb=genBars.length;
        if(!genNext())break;
        if(isCount)bars.push({t0,len:genT-t0,count:true});
        else if(genBars.length>nb){const b=genBars[genBars.length-1],pe=bars.length?bars[bars.length-1].t0+bars[bars.length-1].len:0,st=pickupAt(b.p)?Math.max(b.t0,pe):b.t0;bars.push({t0:st,len:genT-st,p:b.p})}
        if(holding){ // fermata "wait": hold 2 beats, then go on as if the pedal was pressed
          holding=false;const rt=holdFrom+2*60000/ST.bpm;bars[bars.length-1].len=rt+60-bars[bars.length-1].t0;
          extra.push({t:rt,p:-2,run:t=>{BND.releaseAll(SYN.at(t));for(let n=23;n<=88;n++)send([0x80|bch(),n,0],t)}});genT=rt+60}}
      const evs=queue.concat(extra).map((e,i)=>Object.assign(e,{i})).sort((a,b)=>a.t-b.t||a.i-b.i);
      const last=bars[bars.length-1];return{evs,bars,end:last?last.t0+last.len:0}}
    finally{({queue,genPos,genT,genBars,countLeft,jumpTo,ending,holding,holdFrom,segSwitch,SECP,VOX,ui,segNextIdx}=sv)}}

  // ---------- 2. play the events into a sink ----------
  // sink(bytes,t,track,p) gets every MIDI message; the engine is pointed at `oc` so direct calls (organ, Leslie) land there too.
  // Events are fed in small windows while the offline render runs (suspend/resume): the audio graph stays small, so a whole song renders in seconds.
  async function run(P,oc,sink,render){const keep=send;SYN.swap(oc,LEAD);BND.swap(true);let curP=0,i=0;
    const feed=upto=>{for(;i<P.evs.length&&P.evs[i].t<upto;i++){const e=P.evs[i];curP=e.p;try{e.run(Math.max(0,e.t))}catch(err){console.warn('export event',err)}}};
    try{send=(bytes,t)=>sink(bytes,t==null?0:t,trackOf(bytes,NOTE_GRP),curP);sendKit();sendTone();
      if(!render){feed(Infinity);return null}
      const W=2,dur=oc.length/oc.sampleRate;feed(2*W*1000);
      for(let s=W;s<dur-.1;s+=W){const at=s;oc.suspend(at).then(()=>{feed((at+2*W)*1000);oc.resume()})}
      return await oc.startRendering()}
    finally{send=keep;BND.swap(false);SYN.swap(null)}}

  function capture(P,opt){const msgs=[],used=new Set();
    run(P,new OfflineAudioContext(2,SR,SR),(b,t,tr,p)=>{if(tr==='click'&&!(opt.click||p===-1))return;msgs.push({b:b.slice(),t,tr});if((b[0]>>4)===9&&b[2]>0)used.add(tr)});
    return{msgs,used:TRK.filter(k=>used.has(k))}}

  function render(P,opt,only){const oc=new OfflineAudioContext(2,Math.ceil(SR*(P.end/1000+LEAD+TAIL)),SR);
    return run(P,oc,(b,t,tr,p)=>{if(tr==='click'&&!(opt.click||p===-1))return;if(only&&tr!==only&&(b[0]>>4)!==12)return;SYN.midi(b,t)},true)}

  // ---------- 3. files ----------
  function wav(ab,peak){const n=ab.length,L=ab.getChannelData(0),R=ab.getChannelData(1),bps=3,dv=new DataView(new ArrayBuffer(44+n*2*bps));
    const str=(o,s)=>{for(let i=0;i<s.length;i++)dv.setUint8(o+i,s.charCodeAt(i))};
    str(0,'RIFF');dv.setUint32(4,36+n*2*bps,true);str(8,'WAVE');str(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,2,true);
    dv.setUint32(24,ab.sampleRate,true);dv.setUint32(28,ab.sampleRate*2*bps,true);dv.setUint16(32,2*bps,true);dv.setUint16(34,8*bps,true);str(36,'data');dv.setUint32(40,n*2*bps,true);
    let o=44;for(let i=0;i<n;i++)for(const c of[L,R]){let v=Math.round(Math.max(-1,Math.min(1,c[i]/peak))*8388607);if(v<0)v+=16777216;dv.setUint8(o,v&255);dv.setUint8(o+1,(v>>8)&255);dv.setUint8(o+2,(v>>16)&255);o+=3}
    return new Blob([dv],{type:'audio/wav'})}
  let lameP=null;
  const lame=()=>lameP||(lameP=new Promise((res,rej)=>{if(window.lamejs)return res(window.lamejs);const s=document.createElement('script');s.src='lib/lame.min.js';s.onload=()=>res(window.lamejs);s.onerror=()=>{lameP=null;rej(new Error('MP3 encoder could not load (are you offline?)'))};document.head.appendChild(s)}));
  async function mp3(ab,peak,prog){const lj=await lame(),enc=new lj.Mp3Encoder(2,ab.sampleRate,256),L=ab.getChannelData(0),R=ab.getChannelData(1),n=ab.length,parts=[],B=1152*20;
    const l=new Int16Array(B),r=new Int16Array(B);
    for(let i=0;i<n;i+=B){const m=Math.min(B,n-i);for(let j=0;j<m;j++){l[j]=Math.max(-1,Math.min(1,L[i+j]/peak))*32767;r[j]=Math.max(-1,Math.min(1,R[i+j]/peak))*32767}
      const d=enc.encodeBuffer(m<B?l.subarray(0,m):l,m<B?r.subarray(0,m):r);if(d.length)parts.push(new Uint8Array(d));
      if((i/B)%25===0){prog&&prog(i/n);await new Promise(z=>setTimeout(z,0))}}
    const d=enc.flush();if(d.length)parts.push(new Uint8Array(d));return new Blob(parts,{type:'audio/mpeg'})}
  function peakOf(ab){let p=0;for(let c=0;c<ab.numberOfChannels;c++){const d=ab.getChannelData(c);for(let i=0;i<d.length;i++){const a=Math.abs(d[i]);if(a>p)p=a}}return p}

  // Standard MIDI File: track 1 = tempo / meter / section markers, then one track per instrument.
  const GM={piano:0,upright:1,rhodes:4,wurli:4,epfm:5,clav:7,vibes:11,organ:16,pipe:19,strings:48,pad:89,flute:73,trumpet:56,clarinet:71,violin:40,sax:66,harmonica:22};
  function midiFile(P,cap){const PPQ=480,sty=styleOf(),[mn,md]=(song.meter||sty.meter||'4/4').split('/').map(Number),barQ=mn*4/md;
    // bar map: real time (ms) -> ticks; each bar gets its own tempo, so rit./accel./fermatas line up with the DAW grid
    let tk=0;const firstP=P.bars.find(x=>!x.count),pk0=firstP?pickupAt(firstP.p):0;const map=P.bars.map((b,bi)=>{const bar=b.p!=null?song.order[b.p]:null,bm=b.count?(firstP?barMeter(song.order[firstP.p]):null):barMeter(bar),mm=bm?bm.split('|')[0].split('/').map(Number):null; // bars in their own meter (6/8, 3/8 ...)
      const bq=mm?mm[0]*4/mm[1]:barQ,sh=b.p!=null&&!mm&&song.short&&song.short[bar],pk=!b.count&&b.p!=null&&b===P.bars.find(x=>!x.count)?pickupAt(b.p):0;
      const cs=b.count&&pk0&&P.bars[bi+1]===firstP,q=pk?pk/4:cs?bq-pk0/4:sh?barQ*sh/sty.slots:bq;const m={t0:b.t0,len:b.len,tk,ticks:Math.round(q*PPQ),q,sh:sh||pk||cs,mm,p:b.p,count:b.count};tk+=m.ticks;return m});
    const tick=t=>{let m=map[0];for(const x of map){if(x.t0<=t+.01)m=x;else break}if(!m)return 0;return Math.max(0,Math.round(m.tk+(t-m.t0)/m.len*m.ticks))};
    const vlq=n=>{const o=[n&127];while(n>>=7)o.unshift((n&127)|128);return o};
    const txt=(type,s)=>{const u=[...new TextEncoder().encode(s)];return[0xFF,type,...vlq(u.length),...u]};
    const trk=evs=>{evs.sort((a,b)=>a.k-b.k||a.o-b.o);let last=0;const out=[];evs.forEach(e=>{out.push(...vlq(e.k-last),...e.d);last=e.k});out.push(0,0xFF,0x2F,0);
      return[0x4D,0x54,0x72,0x6B,(out.length>>>24)&255,(out.length>>16)&255,(out.length>>8)&255,out.length&255,...out]};
    const meta=[{k:0,o:0,d:txt(3,song.title)}];let ts='';
    let lastUs=0;map.forEach(m=>{const us=Math.round(m.len*1000/m.q);if(Math.abs(us-lastUs)>1){lastUs=us;meta.push({k:m.tk,o:1,d:[0xFF,0x51,3,(us>>16)&255,(us>>8)&255,us&255]})}
      let num=m.mm?m.mm[0]:mn,den=m.mm?m.mm[1]:md;if(m.sh){const x=Math.round(m.q*den/4);num=x>0?x:mn}const t=num+'/'+den;if(t!==ts){ts=t;meta.push({k:m.tk,o:2,d:[0xFF,0x58,4,num,Math.log2(den),24,8]})}
      if(m.count&&m===map[0])meta.push({k:m.tk,o:3,d:txt(6,'Count-in')});
      if(m.p!=null){const bar=song.order[m.p],sc=secOf(bar);if(sc&&bar===sc.a)meta.push({k:m.tk,o:3,d:txt(6,sc.n)})}});
    const B=bandEff(),prog={bass:(()=>{const p=BASS_PROG[toneEff()];return p==='mute'?33:p==='sine'?38:p})(),piano:GM[B.pianoSnd||'piano'],keys:GM[B.keys||'organ'],lead:GM[B.lead||'flute'],guide:GM[B.guide||'flute']};
    const tracks=[trk(meta)];
    cap.used.forEach(tr=>{const evs=[{k:0,o:0,d:txt(3,TRN[tr])}],held={};let ch=null;
      cap.msgs.forEach((m,i)=>{if(m.tr!==tr)return;const st=m.b[0]>>4;if(st!==8&&st!==9)return;let c=m.b[0]&15;if(tr==='drums'||tr==='click')c=9;if(ch==null)ch=c;
        const on=st===9&&m.b[2]>0,key=c*128+m.b[1],k=tick(m.t);
        if(on){held[key]=(held[key]||0)+1;evs.push({k,o:2+i*2,d:[0x90|c,m.b[1],m.b[2]]})}
        else if(held[key]){held[key]--;evs.push({k,o:1+i*2,d:[0x80|c,m.b[1],0]})}});
      if(ch!=null&&ch!==9&&prog[tr]!=null)evs.push({k:0,o:1,d:[0xC0|ch,prog[tr]&127]});
      tracks.push(trk(evs))});
    const hd=[0x4D,0x54,0x68,0x64,0,0,0,6,0,1,0,tracks.length,PPQ>>8,PPQ&255];
    return new Blob([new Uint8Array([...hd,...tracks.flat()])],{type:'audio/midi'})}

  // minimal ZIP (stored, no compression) for stems
  const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
  const crc32=u=>{let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CRC[(c^u[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0};
  async function zip(files){const parts=[],cd=[];let off=0;const D=new Date(),dt=(D.getHours()<<11)|(D.getMinutes()<<5)|(D.getSeconds()>>1),dd=((D.getFullYear()-1980)<<9)|((D.getMonth()+1)<<5)|D.getDate();
    for(const f of files){const data=new Uint8Array(await f.blob.arrayBuffer()),name=new TextEncoder().encode(f.name),crc=crc32(data);
      const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(10,dt,true);h.setUint16(12,dd,true);h.setUint32(14,crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,name.length,true);
      parts.push(h,name,data);const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(12,dt,true);c.setUint16(14,dd,true);c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,name.length,true);c.setUint32(42,off,true);
      cd.push(c,name);off+=30+name.length+data.length}
    const cdLen=cd.reduce((a,x)=>a+x.byteLength,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cdLen,true);e.setUint32(16,off,true);
    return new Blob([...parts,...cd,e],{type:'application/zip'})}

  // ---------- 4. the whole job ----------
  const safe=s=>s.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()||'song';
  async function make(opt,prog){prog=prog||(()=>{});if(!song||!ST)throw new Error('Open a song first');
    if(playing)stop(true);
    const base=safe(song.title)+' - '+ST.bpm+' bpm';
    prog('Preparing the song…');const P=plan(opt);if(!P.evs.length)throw new Error('Nothing to play in this song');
    const cap=capture(P,opt);
    if(opt.fmt==='mid')return{name:base+'.mid',blob:midiFile(P,cap),secs:P.end/1000,tracks:cap.used};
    prog('Loading sounds…');SYN.init();await SYN.ready();await SYN.loadBass();await Promise.all(BND.needed().map(k=>BND.load(k)));
    const enc=async(ab,peak,label)=>{if(opt.fmt==='wav')return wav(ab,peak);return mp3(ab,peak,f=>prog(label+' · MP3 '+Math.round(f*100)+'%'))};
    const ext=opt.fmt==='wav'?'.wav':'.mp3';
    prog('Rendering the mix…');const mixAb=await render(P,opt,null),mixPk=peakOf(mixAb),peak=Math.max(1,mixPk/.98);
    if(!opt.stems){prog('Encoding…');return{name:base+ext,blob:await enc(mixAb,peak,'Mix'),secs:mixAb.duration,peak:mixPk,tracks:cap.used}}
    const files=[{name:base+' - Mix'+ext,blob:await enc(mixAb,peak,'Mix')}];
    for(const tr of cap.used){prog('Rendering '+TRN[tr]+'…');const ab=await render(P,opt,tr);files.push({name:base+' - '+TRN[tr]+ext,blob:await enc(ab,peak,TRN[tr])})}
    prog('Packing ZIP…');return{name:base+' - stems ('+ext.slice(1).toUpperCase()+').zip',blob:await zip(files),secs:mixAb.duration,tracks:cap.used,files:files.map(f=>f.name)}}

  function download(r){const a=document.createElement('a');a.href=URL.createObjectURL(r.blob);a.download=r.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}

  // ---------- 5. UI ----------
  function dialog(){let m=$('expModal');
    if(!m){m=document.createElement('div');m.className='modal';m.id='expModal';
      m.innerHTML='<div class="box" style="max-width:480px"><div style="display:flex;align-items:center;gap:10px"><b style="font-size:20px;flex:1">⬇ Export</b><button id="expClose">✕</button></div>'+
        '<div class="hint" id="expSong"></div>'+
        '<div style="display:flex;gap:8px" id="expFmt">'+[['mp3','MP3','for phone, WhatsApp, rehearsal'],['wav','WAV','best quality, for recording'],['mid','MIDI','notes for Logic / Cubase / Dorico']].map(([k,n,h])=>'<button data-f="'+k+'" style="flex:1;display:flex;flex-direction:column;gap:2px;padding:10px"><b style="font-size:17px">'+n+'</b><small style="opacity:.75">'+h+'</small></button>').join('')+'</div>'+
        '<div id="expAudioOpts" style="display:flex;flex-direction:column;gap:6px">'+
        '<label style="display:flex;gap:8px;align-items:center;justify-content:flex-start;text-align:left"><input type="radio" name="expWhat" value="mix" checked> One file: the full band mix</label>'+
        '<label style="display:flex;gap:8px;align-items:center;justify-content:flex-start;text-align:left"><input type="radio" name="expWhat" value="stems"> Mix + every instrument on its own file (ZIP)</label></div>'+
        '<label style="display:flex;gap:8px;align-items:center;justify-content:flex-start;text-align:left"><input type="checkbox" id="expCount" checked> Count-in clicks at the start</label>'+
        '<label style="display:flex;gap:8px;align-items:center;justify-content:flex-start;text-align:left"><input type="checkbox" id="expClick"> Click (metronome) through the whole song</label>'+
        '<div class="hint">Uses this song\'s current settings: style, tempo, key, band and mixer levels.</div>'+
        '<div style="display:flex;gap:8px;align-items:center"><span class="hint" id="expMsg" style="flex:1"></span><button class="go" id="expGo">⬇ Export</button></div></div>';
      document.body.appendChild(m);
      let fmt=LS.get('expFmt','mp3');const setF=f=>{fmt=f;LS.set('expFmt',f);m.querySelectorAll('#expFmt button').forEach(b=>b.classList.toggle('go',b.dataset.f===f));$('expAudioOpts').style.display=f==='mid'?'none':'flex'};
      m.querySelectorAll('#expFmt button').forEach(b=>b.onclick=()=>setF(b.dataset.f));setF(fmt);
      $('expClose').onclick=()=>m.classList.remove('on');m.onclick=e=>{if(e.target===m&&!m.busy)m.classList.remove('on')};
      $('expGo').onclick=async()=>{if(m.busy)return;m.busy=true;$('expGo').disabled=true;const msg=$('expMsg');
        try{const r=await make({fmt,stems:m.querySelector('input[name=expWhat]:checked').value==='stems',count:$('expCount').checked,click:$('expClick').checked},t=>msg.textContent=t);
          download(r);const mm=Math.floor(r.secs/60),ss=Math.round(r.secs%60);msg.textContent='✓ '+r.name+' · '+mm+':'+String(ss).padStart(2,'0')+' · '+(r.blob.size/1048576).toFixed(1)+' MB'}
        catch(e){console.error(e);msg.textContent='⚠ '+(e.message||e)}
        finally{m.busy=false;$('expGo').disabled=false}}}
    $('expSong').textContent=song?song.title+' · ♩ '+ST.bpm+' · '+(song.meter||styleOf().meter):'';$('expMsg').textContent='';m.classList.add('on')}
  {const top=$('topBtn');if(top){const row=document.createElement('div');row.style.cssText='display:flex;gap:6px';const b=document.createElement('button');b.id='expBtn';b.style.flex='1';b.textContent='⬇ Export MP3 / WAV / MIDI';b.title='Save this song as an audio file or a MIDI file';b.onclick=dialog;row.appendChild(b);top.parentNode.parentNode.appendChild(row)}}
  return{plan,capture,render,make,midiFile,wav,dialog}})();
