import numpy as np,subprocess
def load(p):return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar','44100','-f','f32le','-'],capture_output=True).stdout,np.float32)
ref=np.abs(load('out/d63.mp3')).max(); print('conga peak',ref, 'tamb54',np.abs(load('out/d54.mp3')).max())
D='/tmp/vcsl/Membranophones/Struck Membranophones/Darbuka/'
T='/tmp/vcsl/Idiophones/Struck Idiophones/Tambourine 1/'
items={'dk_doum1':D+'Darbuka_1_hit_vl2_rr1.wav','dk_doum2':D+'Darbuka_1_hit_vl2_rr2.wav','dk_tek1':D+'Darbuka_2_hit_vl2_rr1.wav','dk_tek2':D+'Darbuka_2_hit_vl2_rr2.wav','dk_ka1':D+'Darbuka_4_hit_vl2_rr1.wav','dk_ka2':D+'Darbuka_4_hit_vl2_rr2.wav',
 'riq_hit1':T+'Tamb1_Hit_v2_rr1_Mid.wav','riq_hit2':T+'Tamb1_Hit_v1_rr1_Mid.wav'}
tgt={'dk_doum':1.0,'dk_tek':0.9,'dk_ka':0.55,'riq_hit':0.6}
for k,p in items.items():
  x=load(p); g=ref*tgt[k[:-1]]/np.abs(x).max()
  on=max(0,np.argmax(np.abs(x)>0.01*np.abs(x).max())-20)
  subprocess.run(['ffmpeg','-y','-v','error','-f','f32le','-ar','44100','-ac','1','-i','-','-af','areverse,silenceremove=start_periods=1:start_threshold=-70dB,areverse','-b:a','96k','out/'+k+'.mp3'],input=(x[on:]*g).astype(np.float32).tobytes(),check=True)
  print(k,'ok')
