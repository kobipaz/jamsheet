import subprocess,urllib.parse,os,re,sys,concurrent.futures as cf
def ls(repo):return subprocess.run(['git','-C',f'/tmp/dl/{repo}','ls-tree','-r','--name-only','HEAD'],capture_output=True,text=True).stdout.split('\n')
R={'vcsl':'https://raw.githubusercontent.com/sgossner/VCSL/master/','vsco':'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/'}
jobs=[]
def want(repo,inst,pat):
  for f in ls(repo):
    if re.search(pat,f):jobs.append((repo,inst,f))
want('vcsl','piano',r'Steinway B/Sus/JHPiano_Sus_Close_([ACDEFG]#?)([1-6])_vl[24]_')
want('vsco','clarinet',r'Clarinet/susLong/.*_v2_rr1')
want('vsco','violin',r'Solo Violin/Arco Vib/.*_f\.wav')
want('vsco','flute',r'Flute/susvib/.*_1\.wav')
want('vsco','trumpet',r'Trumpet/susvib/.*_v2_rr1')
want('vcsl','sax',r'Tenor Saxophone/Vibrato/')
print(len(jobs))
def get(j):
  repo,inst,f=j;os.makedirs(f'/tmp/dl/raw/{inst}',exist_ok=True);o=f'/tmp/dl/raw/{inst}/'+f.split('/')[-1]
  if os.path.exists(o) and os.path.getsize(o)>1000:return
  subprocess.run(['curl','-sfL','--retry','3','-o',o,R[repo]+urllib.parse.quote(f)])
with cf.ThreadPoolExecutor(8) as ex:list(ex.map(get,jobs))
