import subprocess,urllib.parse,os,re,concurrent.futures as cf
fs=subprocess.run(['git','-C','/tmp/dl/vsco','ls-tree','-r','--name-only','HEAD'],capture_output=True,text=True).stdout.split('\n')
jobs=[f for f in fs if re.search(r'(Violin|Viola|Cello) Section/sus.*_v1(_1)?\.wav',f)]
print(len(jobs))
def get(f):
  sub=f.split('/')[1].split()[0].lower();os.makedirs('/tmp/dl/raw/str_'+sub,exist_ok=True);o='/tmp/dl/raw/str_'+sub+'/'+f.split('/')[-1]
  subprocess.run(['curl','-sfL','--retry','3','-o',o,'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/'+urllib.parse.quote(f)])
with cf.ThreadPoolExecutor(8) as ex:list(ex.map(get,jobs))
