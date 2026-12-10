import numpy as np,subprocess,sys
def load(p,sr=44100):return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True).stdout,np.float32)
def f0(x,sr=44100):
  pk=np.abs(x).max();on=np.argmax(np.abs(x)>pk*.05);seg=x[on+int(.15*sr):on+int(.65*sr)]
  seg=seg*np.hanning(len(seg));n=1<<18;sp=np.abs(np.fft.rfft(seg,n))
  # harmonic product spectrum
  h=sp.copy()
  for k in (2,3):h[:len(sp)//k]*=sp[::k][:len(sp)//k]
  lo=int(25*n/sr);i=lo+np.argmax(h[lo:len(sp)//3]);return i*sr/n
if __name__=='__main__':
  for p in sys.argv[1:]:
    f=f0(load(p));print(p.split('/')[-1],round(f,1),round(69+12*np.log2(f/440),2))
