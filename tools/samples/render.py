import mido, subprocess, os, sys, json
SF='/usr/share/sounds/sf2/FluidR3_GM.sf2'
OUT='/tmp/render/out'; os.makedirs(OUT,exist_ok=True)
def render(name, ch, prog, note, vel, hold, tail):
    mid=mido.MidiFile(ticks_per_beat=480); tr=mido.MidiTrack(); mid.tracks.append(tr)
    tr.append(mido.MetaMessage('set_tempo',tempo=500000))
    if prog is not None: tr.append(mido.Message('program_change',channel=ch,program=prog))
    tr.append(mido.Message('note_on',channel=ch,note=note,velocity=vel,time=480))
    tr.append(mido.Message('note_off',channel=ch,note=note,velocity=0,time=int(hold*960)))
    tr.append(mido.Message('note_off',channel=ch,note=0,velocity=0,time=int(tail*960)))
    m=f'/tmp/render/{name}.mid'; mid.save(m); w=f'/tmp/render/{name}.wav'
    subprocess.run(['fluidsynth','-ni','-q','-R','0','-C','0','-g','0.8','-r','44100','-F',w,SF,m],check=True,capture_output=True)
    # cut leading 0.5s exactly, trim trailing silence, mono, mp3
    o=f'{OUT}/{name}.mp3'
    subprocess.run(['ffmpeg','-y','-v','error','-ss','0.5','-i',w,'-af','areverse,silenceremove=start_periods=1:start_threshold=-70dB,areverse','-ac','1','-ar','44100','-b:a',sys.argv[1] if len(sys.argv)>1 else '96k',o],check=True)
    return o
