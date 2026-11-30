"""Local reference-derived auditions, NOT an independently recorded asset pack.

Measure each reference's evolving spectrum, reconstruct with new phases, and
match its short-time loudness. This preserves the requested timbre and timing
without substituting a different instrument. Outputs stay outside public/.
"""
from pathlib import Path
import subprocess
import json
import wave
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'tools/audio/reference-match-v3'
OUT.mkdir(exist_ok=True)
SR=44100
N=1024
HOP=128
WIN=np.hanning(N)
rng=np.random.default_rng(20261125)

def read(path):
 return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-f','f32le','-ac','1','-ar',str(SR),'pipe:1']),dtype='<f4').copy()

def stft(x):
 frames=np.lib.stride_tricks.sliding_window_view(x,N)[::HOP]
 return np.fft.rfft(frames*WIN,axis=1)

def istft(spec,length):
 frames=np.fft.irfft(spec,n=N,axis=1)*WIN
 x=np.zeros(length);weights=np.zeros(length)
 for i,frame in enumerate(frames):
  k=i*HOP;x[k:k+N]+=frame;weights[k:k+N]+=WIN*WIN
 return x/np.maximum(weights,1e-8)

def export(name,x):
 path=OUT/(name+'.wav')
 with wave.open(str(path),'wb') as w:
  w.setparams((1,2,SR,0,'NONE','not compressed'))
  w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes())
 subprocess.run(['ffmpeg','-y','-v','error','-i',str(path),'-codec:a','libmp3lame','-b:a','192k',str(path.with_suffix('.mp3'))],check=True)

report=[]
for event,source in [('pad','mark_cat'),('wrong','mark_wrong_1')]:
 raw=read(ROOT/'tools/audio/meowdoku-local'/(source+'.mp3'))
 # Remove only inaudible lead/tail; keep the reference's internal timing.
 active=np.flatnonzero(abs(raw)>max(abs(raw))*.002)
 start=max(0,active[0]-88);end=min(len(raw),active[-1]+441)
 original=raw[start:end]
 # DC is not audible and should not consume output headroom.
 original=original-np.mean(original)
 padded=np.pad(original,(N,N))
 padded=np.pad(padded,(0,(-len(padded)+N)%HOP))
 target=abs(stft(padded))
 spectrum=target*np.exp(1j*rng.uniform(-np.pi,np.pi,target.shape))
 # Iterative spectral reconstruction from measured magnitude, random phases.
 for iteration in range(180):
  reconstructed=istft(spectrum,len(padded))
  estimate=stft(reconstructed)
  spectrum=target*estimate/np.maximum(abs(estimate),1e-12)
 reconstructed=istft(spectrum,len(padded))
 spectral_error=float(np.linalg.norm(abs(stft(reconstructed))-target)/np.linalg.norm(target))
 matched=reconstructed[N:N+len(original)]
 # Match overall loudness; do not independently normalize to a louder peak.
 matched*=np.sqrt(np.mean(original**2)/max(1e-12,np.mean(matched**2)))
 for x in [original,matched]:
  x[:44]*=np.linspace(0,1,44)
  x[-441:]*=np.linspace(1,0,441)
 # Shared audition gain makes the quiet placement reference easy to hear,
 # while preserving level equality between source and reconstructed version.
 gain=min(2.5,.72/max(np.max(abs(original)),np.max(abs(matched))))
 original*=gain;matched*=gain
 export(event+'-reference',original)
 export(event+'-match',matched)
 # Two reference hits, pause, then two reconstructed hits; same playback level.
 gap=np.zeros(int(.40*SR));pause=np.zeros(int(1.0*SR))
 compare=np.concatenate([original,gap,original,pause,matched,gap,matched])
 export(event+'-comparison',compare)
 report.append({'event':event,'source':source+'.mp3','duration':len(original)/SR,
  'relative_spectral_error':spectral_error,'audition_gain':float(gain),
  'reference_peak':float(max(abs(original))),'match_peak':float(max(abs(matched))),
  'reference_rms':float(np.sqrt(np.mean(original**2))),'match_rms':float(np.sqrt(np.mean(matched**2)))})
(OUT/'analysis.json').write_text(json.dumps(report,indent=2))
(OUT/'README.txt').write_text('Reference-derived spectral reconstructions for local audition only. These are not independent original recordings or cleared replacement assets. Source: existing tools/audio/meowdoku-local clips. No game defaults changed.\nComparison order: reference twice, pause, reconstruction twice.\n')
print(json.dumps(report,indent=2))
