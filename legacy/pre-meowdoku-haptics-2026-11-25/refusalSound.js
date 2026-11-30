/* The wrong-pad sound, v7 "bwop-bip": a rubbery leaf thump that drops in
 * pitch, then a smaller, higher bounce, as if the pad bounced off. Struck and
 * left to ring out: the held, voiced eh-eh it replaced read as a buzzer.
 *
 * Plain data, so tools/audio/build-wrong-v7.mjs renders the same sound in Node
 * for auditions. Each partial is a sine whose gain rises over ATTACK and then
 * falls with setTargetAtTime; a bend is an exponential ramp down onto the
 * pitch; the click is noise through a band-pass with the same fall. */
const ATTACK = 0.0008;

// partials: [ratio to f, amplitude, tau s]; bend: [start multiple, seconds]
const HITS = [
  {
    at: 0, f: 560, gain: 1, bend: [1.6, 0.022],
    partials: [[1, 1, 0.06], [2.3, 0.4, 0.026], [3.7, 0.18, 0.013], [5.2, 0.08, 0.008]],
    click: { gain: 0.35, hz: 5000, q: 0.9, tau: 0.0012 },
  },
  {
    at: 0.1, f: 780, gain: 0.75, bend: [1.5, 0.018],
    partials: [[1, 1, 0.05], [2.3, 0.36, 0.022], [3.7, 0.15, 0.011], [5.2, 0.07, 0.007]],
    click: { gain: 0.3, hz: 5000, q: 0.9, tau: 0.0011 },
  },
];

export const REFUSAL = Object.freeze({
  level: 0.442,   // through the master bus: 1 dB over the approved pad (tools/audio/build-wrong-v7.mjs)
  attack: ATTACK,
  hits: HITS,
  // until the last partial has fallen 61 dB (seven time constants)
  duration: Math.max(...HITS.map((h) => h.at + ATTACK + 7 * Math.max(...h.partials.map((p) => p[2])))) + 0.01,
  // a heavy thump, then a lighter one on the bounce
  haptics: Object.freeze([0, 40, 60, 25]),
});

const noises = new WeakMap();
function noiseFor(context) {
  let buffer = noises.get(context);
  if (!buffer) {
    buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.02), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(context, buffer);
  }
  return buffer;
}

export function scheduleRefusal(context, output, start = context.currentTime) {
  for (const hit of HITS) {
    const t = start + hit.at;
    const level = REFUSAL.level * hit.gain;
    for (const [ratio, amp, tau] of hit.partials) {
      const f = hit.f * ratio;
      const oscillator = context.createOscillator();
      oscillator.frequency.setValueAtTime(f * hit.bend[0], t);
      oscillator.frequency.exponentialRampToValueAtTime(f, t + hit.bend[1]);
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0, t);
      envelope.gain.linearRampToValueAtTime(level * amp, t + ATTACK);
      envelope.gain.setTargetAtTime(0, t + ATTACK, tau);
      oscillator.connect(envelope);
      envelope.connect(output); // deliberately no echo send
      oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
      oscillator.start(t);
      oscillator.stop(t + ATTACK + 7 * tau);
    }
    const { gain, hz, q, tau } = hit.click;
    const noise = context.createBufferSource();
    noise.buffer = noiseFor(context);
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = hz;
    band.Q.value = q;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(level * gain, t);
    envelope.gain.setTargetAtTime(0, t, tau);
    noise.connect(band);
    band.connect(envelope);
    envelope.connect(output);
    noise.onended = () => { noise.disconnect(); band.disconnect(); envelope.disconnect(); };
    noise.start(t);
    noise.stop(t + 8 * tau);
  }
}
