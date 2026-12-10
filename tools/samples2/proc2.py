import sys,glob;sys.path.insert(0,'/tmp/work')
exec(open('/tmp/work/proc.py').read().split("D='/tmp/dl/raw/'")[0])
import numpy as np
def strings():
  sel=[]
  for d,lo,hi in (('cello',0,54),('viola',55,64),('violin',65,127)):
    for f in sorted(glob.glob(f'/tmp/dl/raw/str_{d}/*.wav')):
      m=nm(f)+12
      if lo<=m<=hi:sel.append((m,f))
  sel.sort();print([m for m,f in sel])
  raw={}
  for m,f in sel:
    v=trim(load(f),5.0,.6,(1.2,),str(m));r=np.sqrt(np.mean(v[int(.5*SR):int(2*SR)]**2));raw[str(m)]=v*(.16/r)
  mx=max(np.abs(v).max() for v in raw.values());raw={k:v*min(1,.98/mx) for k,v in raw.items()}
  data={k:base64.b64encode(enc(v,'64k')).decode() for k,v in raw.items()}
  json.dump({'d':data,'loop':dict(LOOPS)},open(OUT+'/strings.json','w'),separators=(',',':'));print(os.path.getsize(OUT+'/strings.json')//1024)
strings()
