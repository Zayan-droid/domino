"""Original, deterministic Mosskip SFX. No recordings or animal voices.
Run: python tools/audio/build-cartoon.py (numpy + ffmpeg).
"""
from pathlib import Path
import subprocess
import wave
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/sfx/cartoon'
OUT.mkdir(parents=True, exist_ok=True)
SR = 44100
rng = np.random.default_rng(251125)
rendered = {}

def tone(f, dur, decay=12, end=None, harmonics=(1,)):
    t = np.arange(int(SR * dur)) / SR
    freq = np.full(len(t), f) if end is None else end + (f-end)*np.exp(-t*22)
    phase = 2*np.pi*np.cumsum(freq)/SR
    sig = sum(a*np.sin((i+1)*phase) for i,a in enumerate(harmonics))
    return sig * (1-np.exp(-t*1200)) * np.exp(-t*decay) * np.minimum(1,(dur-t)*80)

def hiss(dur, decay=25, smooth=1):
    t = np.arange(int(SR*dur))/SR
    n = rng.uniform(-1,1,len(t))
    if smooth > 1: n = np.convolve(n, np.ones(smooth)/smooth, 'same')
    return n * np.exp(-t*decay) * np.minimum(1,t*1500) * np.minimum(1,(dur-t)*80)

def mix(seconds, parts, room=0):
    x = np.zeros(int(seconds*SR))
    for at, sig, level in parts:
        k=int(at*SR); n=min(len(sig),len(x)-k)
        x[k:k+n] += sig[:n]*level
    if room:
        dry=x.copy()
        for delay, gain in [(0.037,.19),(.071,.13),(.113,.09),(.173,.055)]:
            k=int(delay*SR); x[k:] += dry[:-k]*gain*room
    # Consistent headroom, with a gentle limiter for dense percussion accents.
    x=np.tanh(x*1.25)
    x *= .78/max(.001,np.max(np.abs(x)))
    return x

def save(name,x):
    rendered[name] = x
    wav=OUT/(name+'.wav')
    with wave.open(str(wav),'wb') as w:
        w.setparams((1,2,SR,0,'NONE','not compressed'))
        w.writeframes((x*32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',str(wav),'-codec:a','libmp3lame','-b:a','128k',str(OUT/(name+'.mp3'))],check=True)
    wav.unlink()
    print(name, 'duration',round(len(x)/SR,2),'peak',round(float(np.max(np.abs(x))),3))

save('pad-a',mix(.30,[(0,tone(1050,.19,27,end=490),.7),(0,tone(230,.12,35),.35),(.045,tone(1450,.23,25,harmonics=(1,.12)),.18),(0,hiss(.025,75),.18)]))
save('pad-b',mix(.36,[(0,tone(640,.22,23,harmonics=(1,.24,.07)),.8),(.055,tone(960,.26,21,harmonics=(1,.16)),.42),(0,hiss(.02,100,3),.2)],.25))
save('pad-c',mix(.30,[(0,tone(330,.14,35,end=215,harmonics=(1,.3,.13)),.65),(.025,tone(1800,.22,29,harmonics=(1,.08)),.3),(.055,tone(2250,.2,30),.13),(0,hiss(.035,70,2),.3)]))
save('wrong-a',mix(.48,[(0,tone(620,.18,19,end=440,harmonics=(1,.3,.1)),.6),(.13,tone(360,.32,14,end=220,harmonics=(1,.3,.1)),.65),(0,hiss(.035,55,3),.12)]))
save('wrong-b',mix(.45,[(0,tone(420,.3,13,end=145,harmonics=(1,.22,.08)),.8),(.095,tone(750,.28,20,end=280),.24),(0,hiss(.035,70,4),.15)]))
save('wrong-c',mix(.43,[(0,tone(740,.14,26,harmonics=(1,.22)),.55),(.12,tone(554,.25,18,harmonics=(1,.22)),.65),(.12,tone(277,.22,22),.26)],.25))

def drum(f=100, dur=.65):
    return tone(f*1.6,dur,7,end=f,harmonics=(1,.22,.07))

for variant in 'abc':
    parts=[]
    for i in range(5):
        at=i*.3
        parts += [(at,drum([88,117,98,131,65][i],.9), .8 if i==4 else .56),
                  (at,hiss(.19,22,2),.25)]
    # Marching snare grace notes crescendo into the last ceremonial downbeat.
    step={'a':.075,'b':.1,'c':.05}[variant]
    start={'a':.6,'b':.3,'c':.75}[variant]
    for at in np.arange(start,1.19,step):
        parts += [(at,hiss(.11,35),.15+.15*at), (at,tone(185,.12,28),.16)]
    if variant=='b':
        for at,f in [(0,131),(.3,196),(.6,147),(.9,196),(1.2,131)]:
            parts.append((at,tone(f,.8,5,harmonics=(1,.22)),.38))
    if variant=='c':
        for at in [.15,.45,.75,1.05]: parts.append((at,drum(155,.3),.4))
    # A restrained cymbal wash and warm harmonic crown.
    parts += [(1.2,hiss(1.3,4),.24)]
    for f in [523.25,659.25,783.99]:
        parts.append((1.22,tone(f,1.15,4,harmonics=(1,.10)),.07 if variant!='b' else .13))
    save('win-'+variant,mix(2.65,parts,.8))

# Chat audition reels: A, B, C, separated by one second of silence.
preview = ROOT / 'tools/audio/previews'
preview.mkdir(exist_ok=True)
for event in ['pad', 'wrong', 'win']:
    pieces = []
    for variant in 'abc':
        sound = rendered[event+'-'+variant] * .82 * .85
        # Repeat short cues three times so their feel is easy to compare.
        group = np.concatenate([np.concatenate([sound, np.zeros(int(.3*SR))])] * (1 if event=='win' else 3))
        pieces.extend([group, np.zeros(SR)])
    x = np.concatenate(pieces)
    wav = preview/(event+'-abc.wav')
    with wave.open(str(wav),'wb') as w:
        w.setparams((1,2,SR,0,'NONE','not compressed'))
        w.writeframes((x*32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',str(wav),'-codec:a','libmp3lame','-b:a','128k',str(preview/(event+'-abc.mp3'))],check=True)
    wav.unlink()
