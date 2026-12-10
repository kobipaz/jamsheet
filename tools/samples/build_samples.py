import sys;sys.argv=['x','96k'];exec(open('/tmp/render/render.py').read())
import numpy as np, subprocess, json
man={'drums':{},'bass':{}}
for n in range(35,82):
    render(f'd{n}',9,None,n,120,0.25,2.5); man['drums'][n]=[f'd{n}']
for n in (36,38,40,37,42,44,46,51):
    render(f'd{n}s',9,None,n,60,0.25,2.5); man['drums'][n].append(f'd{n}s')
sys.argv=['x','64k']
for prog in (32,33,34,35,36,38):
    man['bass'][prog]=[]
    for n in range(24,76,4):
        render(f'b{prog}_{n}',0,prog,n,105,2.6,0.5); man['bass'][prog].append(n)
json.dump(man,open('/tmp/render/out/manifest.json','w'))
