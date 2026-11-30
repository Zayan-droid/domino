"""Original bright two-syllable cartoon 'eh-eh' audition.
Formant-shaped, band-limited harmonic synthesis; no reference audio, pitch
sweeps, bit reduction, wooden samples or reverberant low-frequency tail.
"""
from pathlib import Path
import json
import subprocess
import wave
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'tools/audio/reference-match-v3'
SR=48000
rng=np.random.default_rng(20261125)

def syllable(fundamental,duration,accent=1):
 t=np.arange(round(duration*SR))/SR
 # Fixed pitch with vowel formants gives an 'eh', rather than a gliding plop.
 phase=2*np.pi*fundamental*t
 x=np.zeros(len(t))
 for harmonic in range(1,int(11000/fundamental)+1):
  f=harmonic*fundamental
  formant=(1.05*np.exp(-.5*((f-680)/180)**2)
           +.85*np.exp(-.5*((f-1870)/280)**2)
           +.40*np.exp(-.5*((f-2900)/420)**2)
           +.16*np.exp(-.5*((f-4400)/650)**2))
  x+=(.07+formant)*harmonic**(-.35)*np.sin(harmonic*phase+.11*harmonic)
 x/=max(abs(x))
 # A little bright breath texture avoids a sterile alert-beep timbre.
 air=rng.standard_normal(len(t));air=np.r_[0,np.diff(air)]*.009
 envelope=np.minimum(t/.0015,1)*np.minimum((duration-t)/.014,1)
 envelope*=.88+.12*np.exp(-t*45)
 return (x+air)*envelope*accent

first=syllable(305,.105,.92)
second=syllable(305,.125,1)
cue=np.concatenate([first,np.zeros(round(.045*SR)),second,np.zeros(round(.025*SR))])
cue*=.72/max(abs(cue))

def save(name,x):
 wav=OUT/(name+'.wav')
 with wave.open(str(wav),'wb') as w:
  w.setparams((1,2,SR,0,'NONE','not compressed'))
  w.writeframes((x*32767).astype('<i2').tobytes())
 subprocess.run(['ffmpeg','-y','-v','error','-i',str(wav),'-codec:a','libmp3lame','-b:a','192k',str(wav.with_suffix('.mp3'))],check=True)

save('wrong-eh-eh-v5',cue)
save('wrong-eh-eh-v5-repeat',np.concatenate([np.concatenate([cue,np.zeros(round(.65*SR))])]*3))
report={'duration_seconds':len(cue)/SR,'peak':float(max(abs(cue))),
 'rms':float(np.sqrt(np.mean(cue**2))),'syllables':2,'gap_ms':45,
 'pitch_hz':305,'applied_to_game':False,'source':'original harmonic/formant synthesis'}
(OUT/'wrong-eh-eh-v5.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
