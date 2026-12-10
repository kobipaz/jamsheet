import mido,subprocess,json,base64,os
SF='/usr/share/sounds/sf2/FluidR3_GM.sf2'
def render(name,prog,note,vel,hold,tail):
    mid=mido.MidiFile(ticks_per_beat=480);tr=mido.MidiTrack();mid.tracks.append(tr)
    tr.append(mido.MetaMessage('set_tempo',tempo=500000));tr.append(mido.Message('program_change',channel=0,program=prog))
    tr.append(mido.Message('note_on',channel=0,note=note,velocity=vel,time=480))
    tr.append(mido.Message('note_off',channel=0,note=note,velocity=0,time=int(hold*960)))
    tr.append(mido.Message('note_off',channel=0,note=0,velocity=0,time=int(tail*960)))
    m=f'/tmp/render/{name}.mid';mid.save(m);w=f'/tmp/render/{name}.wav'
    subprocess.run(['fluidsynth','-ni','-q','-R','0','-C','0','-g','0.8','-r','44100','-F',w,SF,m],check=True,capture_output=True)
    o=f'/tmp/render/out/{name}.mp3'
    subprocess.run(['ffmpeg','-y','-v','error','-ss','0.5','-i',w,'-af','areverse,silenceremove=start_periods=1:start_threshold=-60dB,areverse','-ac','1','-ar','44100','-b:a','64k',o],check=True)
    return o
for nm,prog,hold in [('nylon',24,2.2),('steel',25,2.2),('elecgtr',26,2.0)]:
    d={}
    for n in range(40,80,3):
        o=render(f'{nm}_{n}',prog,n,100,hold,.4);d[str(n)]=base64.b64encode(open(o,'rb').read()).decode()
    json.dump({'d':d,'loop':{}},open(f'/tmp/render/out/{nm}.json','w'))
    print(nm,os.path.getsize(f'/tmp/render/out/{nm}.json'))
