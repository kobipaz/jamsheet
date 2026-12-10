import subprocess,urllib.parse,os,re,concurrent.futures as cf
fs=subprocess.run(['git','-C','/tmp/dl/vcsl','ls-tree','-r','--name-only','HEAD'],capture_output=True,text=True).stdout.split('\n')
W={'upright':r'Upright Piano, Yamaha/Sustains/Upright1_Sus_[CG][1-6]_vl[23]_rr1','epfm':r'TX81Z/FM Piano/FMPiano_.[#]?[1-6]_vl[23]','clav':r'TX81Z/Clavisynth/Clavisynth_.[#]?[1-5]_vl3',
 'vibes':r'Vibraphone/Soft Mallets/.*_v2_','pipe':r'Pipe Organ/Quiet/','harmonica':r'Special20-C/Sustains/Normal/'}
jobs=[(k,f) for k,pat in W.items() for f in fs if re.search(pat,f) and f.endswith('.wav')]
print(len(jobs))
def get(j):
  k,f=j;os.makedirs('/tmp/dl/raw/'+k,exist_ok=True);o='/tmp/dl/raw/'+k+'/'+f.split('/')[-1]
  if not os.path.exists(o):subprocess.run(['curl','-sfL','--retry','3','-o',o,'https://raw.githubusercontent.com/sgossner/VCSL/master/'+urllib.parse.quote(f)])
with cf.ThreadPoolExecutor(8) as ex:list(ex.map(get,jobs))
