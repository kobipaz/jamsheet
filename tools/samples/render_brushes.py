# v25.8 acoustic mode: FluidR3 GM 'Brush' kit (bank 128, program 40) -> sounds.json keys bk<note>[s]
# 38 brush tap, 39 brush slap, 40 brush swirl; 's' = soft layer (velocity 60)
import mido, subprocess, os, sys
SF='/usr/share/sounds/sf2/FluidR3_GM.sf2'
OUT='/tmp/render/out'; os.makedirs(OUT,exist_ok=True)
def render(name, note, vel, hold=0.25, tail=2.5, prog=40):
    mid=mido.MidiFile(ticks_per_beat=480); tr=mido.MidiTrack(); mid.tracks.append(tr)
    tr.append(mido.MetaMessage('set_tempo',tempo=500000))
    tr.append(mido.Message('program_change',channel=9,program=prog))
    tr.append(mido.Message('note_on',channel=9,note=note,velocity=vel,time=480))
    tr.append(mido.Message('note_off',channel=9,note=note,velocity=0,time=int(hold*960)))
    tr.append(mido.Message('note_off',channel=9,note=0,velocity=0,time=int(tail*960)))
    m=f'/tmp/render/{name}.mid'; mid.save(m); w=f'/tmp/render/{name}.wav'
    subprocess.run(['fluidsynth','-ni','-q','-R','0','-C','0','-g','0.8','-r','44100','-F',w,SF,m],check=True,capture_output=True)
    o=f'{OUT}/{name}.mp3'
    subprocess.run(['ffmpeg','-y','-v','error','-ss','0.5','-i',w,'-af','areverse,silenceremove=start_periods=1:start_threshold=-70dB,areverse','-ac','1','-ar','44100','-b:a','96k',o],check=True)
    return w

if __name__=='__main__':
    import base64, json
    out={}
    for n in [35,36,38,39,40,49,51,53]:
        for sfx,v in (('',110),('s',60)):
            if sfx and n not in (36,38,40,51): continue
            render(f'bk{n}{sfx}',n,v)
            out[f'bk{n}{sfx}']=base64.b64encode(open(f'{OUT}/bk{n}{sfx}.mp3','rb').read()).decode()
    json.dump(out,open('/tmp/render/brush.json','w'))
