import sys
src,pages,sounds,out=sys.argv[1:5]
s=open(src).read()
assert s.count('/*PAGES*/{}')==1 and s.count('/*SOUNDS*/{}')==1
s=s.replace('/*PAGES*/{}',open(pages).read().strip()).replace('/*SOUNDS*/{}',open(sounds).read().strip())
open(out,'w').write(s);print(out,len(s))
