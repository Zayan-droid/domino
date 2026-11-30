"""Short wrong-pad audition: remove the late bloop and low pitch sweep.
Reference-derived, kept local until chosen. Does not modify approved placement.
"""
from pathlib import Path
import subprocess
import numpy as np
import wave
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'tools/audio/reference-match-v3'
src=OUT/'wrong-match.wav'
raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(src),'-f','f32le','-ac','1','-ar','44100','pipe:1'])
x=np.frombuffer(raw,dtype='<f4').copy()
SR=44100
# Keep only the stable upper impact, before the second bubbling gesture.
x=x[int(.045*SR):int(.285*SR)]
padded=np.pad(x,(2048,2048))
freq=np.fft.rfftfreq(len(padded),1/SR)
hp=1/np.sqrt(1+(450/np.maximum(freq,1))**8)
lp=1/np.sqrt(1+(freq/5500)**8)
y=np.fft.irfft(np.fft.rfft(padded)*hp*lp,n=len(padded))[2048:2048+len(x)]
y-=np.mean(y)
y[:88]*=np.linspace(0,1,88)
y[-1764:]*=np.linspace(1,0,1764)
y*=.60/max(abs(y))
def save(name,data):
 wav=OUT/(name+'.wav')
 with wave.open(str(wav),'wb') as w:
  w.setparams((1,2,SR,0,'NONE','not compressed'))
  w.writeframes((data*32767).astype('<i2').tobytes())
 subprocess.run(['ffmpeg','-y','-v','error','-i',str(wav),'-codec:a','libmp3lame','-b:a','192k',str(wav.with_suffix('.mp3'))],check=True)
save('wrong-tight-v4',y)
save('wrong-tight-v4-repeat',np.concatenate([np.concatenate([y,np.zeros(int(.5*SR))])]*3))
print('Wrong-pad audition: 240 ms; late bloop removed; low pitch sweep attenuated; peak',max(abs(y)))
