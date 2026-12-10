import numpy as np,subprocess,glob,re,json,base64,os,sys,collections
sys.path.insert(0,'/tmp/work');from pitch import load,f0
SR=44100;NM={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def nm(f):
  m=re.search(r'_([A-G])(#?)(\d)_',f.split('/')[-1]+'_') or re.search(r'_([A-G])(#?)(\d)',f.split('/')[-1]);return 12*(int(m.group(3))+1)+NM[m.group(1)]+(1 if m.group(2) else 0)
def enc(x,br='64k'):
  return subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-c:a','libmp3lame','-b:a',br,'-f','mp3','-'],input=x.astype(np.float32).tobytes(),capture_output=True).stdout
LOOPS={}
def trim(x,L,fade,loop=None,key=None):
  pk=np.abs(x).max();on=max(0,np.argmax(np.abs(x)>pk*.01)-40);x=x[on:on+int(L*SR)].copy()
  if loop:
    a,b=int(loop[0]*SR),int((L-fade-.08)*SR);X=int(.25*SR);Y=int(.06*SR)
    w=np.linspace(0,1,X);seg=x[b-X:b]*(1-w)+x[a-X:a]*w
    x[b-X:b]=seg;x[b:b+Y]=x[a:a+Y]
    LOOPS[key]=[round(a/SR,4),round(b/SR,4)]
  n=int(fade*SR);x[-n:]*=np.linspace(1,0,n)**2;return x
OUT='/home/user/jamsheet/public/snd';os.makedirs(OUT,exist_ok=True)
def inst(name,files,L,fade,layer=None,mode='peak',br='64k',loop=None):
  LOOPS.clear()
  offs=collections.Counter();items=[]
  for f in files:
    x=load(f);d=69+12*np.log2(f0(x)/440);offs[round(d)-nm(f)]+=1;items.append((f,x))
  off=offs.most_common(1)[0][0];print(name,'octave offset',off,dict(offs))
  data={};raw={}
  for f,x in items:
    k=str(nm(f)+off)+(layer(f) if layer else '');raw[k]=trim(x,L,fade,loop,k)
  if mode=='peak':g=.95/max(np.abs(v).max() for v in raw.values());raw={k:v*g for k,v in raw.items()}
  else:
    for k,v in raw.items():
      r=np.sqrt(np.mean(v[int(.3*SR):int(1.2*SR)]**2));raw[k]=v*(.18/r)
    m=max(np.abs(v).max() for v in raw.values())
    if m>.98:raw={k:v*.98/m for k,v in raw.items()}
  for k,v in raw.items():data[k]=base64.b64encode(enc(v,br)).decode()
  json.dump({'d':data,'loop':dict(LOOPS)},open(f'{OUT}/{name}.json','w'),separators=(',',':'))
  print(name,len(data),sorted(data)[:6],os.path.getsize(f'{OUT}/{name}.json')//1024,'KB')
D='/tmp/dl/raw/'
inst('piano',sorted(glob.glob(D+'piano/*.wav')),4.0,.7,layer=lambda f:'s' if '_vl2_' in f else '')
inst('clarinet',sorted(glob.glob(D+'clarinet/*.wav')),3.0,.4,mode='rms',loop=(.9,))
inst('violin',sorted(glob.glob(D+'violin/*.wav')),3.0,.4,mode='rms',loop=(.9,))
inst('flute',[f for f in sorted(glob.glob(D+'flute/*.wav'))],3.0,.4,mode='rms',loop=(.9,))
inst('trumpet',sorted(glob.glob(D+'trumpet/*.wav')),3.0,.4,mode='rms',loop=(.9,))
inst('sax',sorted(glob.glob(D+'sax/*.wav')),3.0,.4,mode='rms',loop=(.9,))
