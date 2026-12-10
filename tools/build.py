import sys
src,pages,sounds,out=sys.argv[1:5]
band=sys.argv[5] if len(sys.argv)>5 else src.rsplit('/',1)[0]+'/band-engine.js'
s=open(src).read()
assert s.count('/*PAGES*/{}')==1 and s.count('/*SOUNDS*/{}')==1 and s.count('/*BAND_ENGINE*/')==1
s=s.replace('/*BAND_ENGINE*/',open(band).read()).replace('/*PAGES*/{}',open(pages).read().strip()).replace('/*SOUNDS*/{}',open(sounds).read().strip())
open(out,'w').write(s);print(out,len(s))
