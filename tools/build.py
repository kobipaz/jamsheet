import sys
src,pages,sounds,out=sys.argv[1:5]
band=sys.argv[5] if len(sys.argv)>5 else src.rsplit('/',1)[0]+'/band-engine.js'
ci=src.rsplit('/',1)[0]+'/chart-import.js'
s=open(src).read()
assert s.count('/*PAGES*/{}')==1 and s.count('/*SOUNDS*/{}')==1 and s.count('/*BAND_ENGINE*/')==1 and s.count('/*CHART_IMPORT*/')==1
import os
exp=os.path.join(os.path.dirname(band),'export.js')
if '/*EXPORT*/' in s:s=s.replace('/*EXPORT*/',open(exp).read())
demo=os.path.join(os.path.dirname(band),'demo-songs.json')
if '/*DEMO_SONGS*/[]' in s:s=s.replace('/*DEMO_SONGS*/[]',open(demo).read().strip() if os.path.exists(demo) else '[]')
s=s.replace('/*BAND_ENGINE*/',open(band).read()).replace('/*CHART_IMPORT*/',open(ci).read()).replace('/*PAGES*/{}',open(pages).read().strip()).replace('/*SOUNDS*/{}',open(sounds).read().strip())
open(out,'w').write(s);print(out,len(s))
