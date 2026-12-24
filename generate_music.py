"""Original instrumental waltzes written for this chronicle. Generates WAV, then uses ffmpeg."""
import numpy as np, wave, subprocess, pathlib
ROOT=pathlib.Path(__file__).resolve().parent
SR=32000
def compose(name,bpm,melody,harmony,twinkles=False):
 beat=60/bpm; bars=len(harmony); dur=bars*3*beat
 arr=np.zeros((int((dur+2)*SR),2),np.float32)
 def note(midi,start,length,amp,kind,pan):
  if midi is None: return
  f=440*2**((midi-69)/12); n=int((length+0.35)*SR); t=np.arange(n)/SR
  if kind=='piano':
   env=(1-np.exp(-t*145))*np.exp(-t/(0.35+length*.8))*np.minimum(1,np.maximum(0,(length+.3-t)/.22))
   sig=(np.sin(2*np.pi*f*t)+.28*np.sin(2*np.pi*f*2*t)+.09*np.sin(2*np.pi*f*3.01*t)+.06*np.sin(2*np.pi*f*4.02*t))*env
  elif kind=='bell':
   env=(1-np.exp(-t*180))*np.exp(-t/(length*.55+.15))*np.minimum(1,np.maximum(0,(length+.3-t)/.24))
   sig=(np.sin(2*np.pi*f*t)+.2*np.sin(2*np.pi*f*2.01*t)+.1*np.sin(2*np.pi*f*3.98*t))*env
  else:
   env=np.minimum(1,t/.20)*np.minimum(1,np.maximum(0,(length+.25-t)/.5))
   sig=(np.sin(2*np.pi*f*t+.25*np.sin(2*np.pi*4.1*t))+.16*np.sin(2*np.pi*f*2*t))*env
  i=int(start*SR); e=min(i+n,len(arr)); s=sig[:e-i]*amp
  arr[i:e,0]+=s*(1-pan)**.5; arr[i:e,1]+=s*pan**.5
 for j,ch in enumerate(harmony):
  pos=j*3*beat
  note(ch[0]-12,pos,beat*.89,.125,'piano',.34)
  for b in [1,2]:
   for k,v in enumerate(ch[1:]):
    note(v,pos+b*beat+k*.015,beat*.57,.040,'piano',.56)
  for k,v in enumerate(ch[1:]):
   note(v-12,pos,2.9*beat,.025,'string',.25+.22*k)
  at=0
  for midi,beats in melody[j]:
   note(midi,pos+at*beat,beats*beat*.94,.13,'piano',.55)
   if twinkles and midi and at==0: note(midi+12,pos,beat*.55,.035,'bell',.73)
   at+=beats
 # a soft, cross-channel room tail
 dry=arr.copy()
 for delay,amp in [(.085,.14),(.17,.09),(.31,.05),(.47,.028)]:
  sh=int(delay*SR); arr[sh:]+=dry[:-sh,::-1]*amp
 arr[:int(.18*SR)]*=np.linspace(0,1,int(.18*SR))[:,None]
 arr[-int(.8*SR):]*=np.linspace(1,0,int(.8*SR))[:,None]
 arr*=.87/max(.01,np.abs(arr).max())
 path=ROOT/'assets'/f'{name}.wav'
 with wave.open(str(path),'wb') as w:
  w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((arr*32767).astype('<i2').tobytes())
 subprocess.run(['ffmpeg','-v','error','-y','-i',str(path),'-b:a','96k',str(path.with_suffix('.mp3'))],check=True);path.unlink()
C=(48,60,64,67); Am=(45,60,64,69); F=(41,60,65,69); G=(43,59,62,67); Dm=(50,62,65,69); Em=(52,59,64,67); E=(52,59,64,68)
mel=[[(72,1),(76,1),(79,1)],[(81,2),(76,1)],[(77,1),(76,.5),(74,.5),(72,1)],[(71,2),(74,1)],[(76,1),(79,1),(84,1)],[(83,1),(81,1),(79,1)],[(77,2),(76,1)],[(74,2),(72,1)],[(69,1),(72,1),(76,1)],[(77,1),(81,1),(84,1)],[(83,2),(79,1)],[(76,1.5),(74,.5),(72,1)],[(74,1),(77,1),(81,1)],[(79,2),(76,1)],[(74,1),(71,1),(74,1)],[(72,3)]]
compose('background',102,mel+mel,[C,Am,F,G,C,Em,F,G,Am,F,G,C,Dm,Em,G,C]*2,True)
mel2=[[(76,1.5),(74,.5),(72,1)],[(71,2),(69,1)],[(72,1),(74,1),(77,1)],[(76,3)],[(81,1),(79,1),(76,1)],[(77,2),(74,1)],[(72,1),(71,1),(68,1)],[(69,3)],[(72,1),(76,1),(79,1)],[(81,1.5),(79,.5),(77,1)],[(76,2),(74,1)],[(72,3)],[(74,1),(77,1),(81,1)],[(80,2),(76,1)],[(74,1),(72,1),(71,1)],[(69,3)]]
compose('audio4',86,mel2+mel2,[Am,Em,Dm,Am,Am,F,E,Am,C,F,Em,C,Dm,E,E,Am]*2,True)
