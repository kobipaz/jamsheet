import sys,glob;sys.path.insert(0,'/tmp/work')
exec(open('/tmp/work/proc.py').read().split("D='/tmp/dl/raw/'")[0])
D='/tmp/dl/raw/'
inst('upright',sorted(glob.glob(D+'upright/*.wav')),3.5,.6,layer=lambda f:'s' if '_vl2_' in f else '')
inst('epfm',sorted(glob.glob(D+'epfm/*.wav')),3.5,.6,layer=lambda f:'s' if '_vl2' in f else '')
inst('clav',sorted(glob.glob(D+'clav/*.wav')),1.6,.3)
inst('vibes',sorted(glob.glob(D+'vibes/*.wav')),3.5,.6)
inst('pipe',sorted(glob.glob(D+'pipe/*.wav')),3.5,.4,mode='rms',loop=(1.0,))
inst('harmonica',sorted(glob.glob(D+'harmonica/*.wav')),3.0,.4,mode='rms',loop=(.8,))
