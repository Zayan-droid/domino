"""Round-two auditions from CC0 acoustic recordings; no oscillator voices.
Sources and license are retained alongside the downloaded WAVs.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen, Request
from urllib.parse import quote
import json
import subprocess
import wave
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
SOURCE=ROOT/'tools/audio/vsco-source'
OUT=ROOT/'public/sfx/recorded-v2'
PREVIEW=ROOT/'tools/audio/previews'
for p in [SOURCE,OUT,PREVIEW]:p.mkdir(parents=True,exist_ok=True)
SR=44100
FILES={
 'wood':'Percussion/LogDrumHi_MedM_v2_rr1_Sum.wav',
 'lowwood':'Percussion/LogDrumLo_MedM_v2_rr1_Sum.wav',
 'click':'Percussion/Claves1_Hit_v2_rr1_Sum.wav',
 'skin':'Percussion/Quinto-HitN_v2_rr1_Sum.wav',
 'rattle':'Percussion/Ratchet1-Fast_v1_rr1_Sum.wav',
 'snare':'Percussion/Snare2-HitSN_v5_rr1_Sum.wav',
 'snare2':'Percussion/Snare2-HitSN_v5_rr2_Sum.wav',
 'bass':'Percussion/BDrumNewhit_v5_rr1_Sum.wav',
 'timp':'Percussion/Timpani/Timpani2_Hit_v3_rr1_Sum.wav',
 'timp2':'Percussion/Timpani/Timpani4_Hit_v3_rr1_Sum.wav',
 'crash':'Percussion/cymbal-crash1_mf_rr1.wav',
}
BASE='https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/'
def download(item):
 key,path=item
 dest=SOURCE/(key+'.wav')
 if not dest.exists():
  req=Request(BASE+quote(path),headers={'User-Agent':'Mosskip-sound-design'})
  dest.write_bytes(urlopen(req,timeout=60).read())
 return key,dest
with ThreadPoolExecutor(max_workers=5) as pool:
 paths=dict(pool.map(download,FILES.items()))
if not (SOURCE/'LICENSE').exists():
 (SOURCE/'LICENSE').write_bytes(urlopen(BASE+'LICENSE',timeout=30).read())
(SOURCE/'sources.json').write_text(json.dumps({key:BASE+quote(path) for key,path in FILES.items()},indent=2))

def read(path):
 data=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-f','f32le','-ar',str(SR),'-ac','1','pipe:1'])
 x=np.frombuffer(data,dtype='<f4').copy()
 x-=np.mean(x)
 peak=max(abs(x))
 active=np.flatnonzero(abs(x)>peak*.012)
 x=x[max(0,active[0]-44):]
 return x/max(abs(x))
sounds={key:read(path) for key,path in paths.items()}

def hit(key,seconds,level=1):
 x=sounds[key][:int(seconds*SR)].copy()*level
 # Preserve the recording's natural attack; smooth only the cut tail.
 n=min(len(x),int(.035*SR))
 x[-n:]*=np.linspace(1,0,n)
 x[:44]*=np.linspace(0,1,min(44,len(x)))
 return x

def arrange(seconds,parts):
 x=np.zeros(int(seconds*SR))
 for at,key,length,gain in parts:
  y=hit(key,length,gain);start=int(at*SR);n=min(len(y),len(x)-start)
  x[start:start+n]+=y[:n]
 x-=np.mean(x)
 x*=.80/max(abs(x))
 x[-int(.02*SR):]*=np.linspace(1,0,int(.02*SR))
 return x

def export(path,x):
 wav=path.with_suffix('.wav')
 with wave.open(str(wav),'wb') as w:
  w.setparams((1,2,SR,0,'NONE','not compressed'))
  w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes())
 subprocess.run(['ffmpeg','-y','-loglevel','error','-i',str(wav),'-codec:a','libmp3lame','-b:a','192k',str(path)],check=True)
 wav.unlink()
 print(path.name,round(len(x)/SR,2),'seconds')

clips={}
clips['pad-a']=arrange(.24,[(0,'wood',.24,.8),(0,'click',.075,.22),(0,'skin',.12,.3)])
clips['pad-b']=arrange(.20,[(0,'skin',.20,.85),(.008,'click',.11,.32)])
clips['wrong-a']=arrange(.37,[(0,'wood',.13,.65),(.115,'lowwood',.25,.9),(.115,'skin',.17,.24)])
clips['wrong-b']=arrange(.36,[(0,'rattle',.09,.38),(.075,'lowwood',.28,.85),(.075,'click',.08,.16)])
for variant in ['a','b']:
 parts=[]
 for i in range(5):
  at=i*.3
  parts.extend([(at,'bass',1.3,.6 if i<4 else .85),
                (at,'timp' if i%2==0 else 'timp2',1.6,.60),
                (at,'snare' if i%2==0 else 'snare2',.35,.44)])
 if variant=='a':
  for i,at in enumerate(np.arange(.66,1.2,.06)):
   parts.append((at,'snare' if i%2 else 'snare2',.21,.14+i*.027))
 else:
  for at in [.15,.45,.75,.9,1.05]:
   parts.append((at,'timp2',.8,.38))
  for i,at in enumerate(np.arange(.84,1.2,.04)):
   parts.append((at,'snare' if i%2 else 'snare2',.20,.14+i*.022))
 parts.append((1.2,'crash',1.65,.38 if variant=='a' else .48))
 clips['win-'+variant]=arrange(2.85,parts)
for name,x in clips.items():export(OUT/(name+'.mp3'),x)
for event in ['pad','wrong','win']:
 parts=[]
 for variant in ['a','b']:
  x=clips[event+'-'+variant]*.82*.85
  for i in range(1 if event=='win' else 3):parts.extend([x,np.zeros(int(SR*.32))])
  parts.append(np.zeros(SR))
 export(PREVIEW/(event+'-recorded-ab.mp3'),np.concatenate(parts))
(OUT/'CREDITS.txt').write_text('Acoustic recordings: VSCO 2 Community Edition, Versilian Studios / Sam Gossner and Ivy Audio / Simon Dalzell. CC0 1.0.\nhttps://github.com/sgossner/VSCO-2-CE\nMosskip edits: transient trimming, layering, original percussion arrangements, gain matching and tail fades. No Meowdoku recordings used in these files.\n')
