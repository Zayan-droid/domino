/* The audition page for a foley round: one self-contained HTML file (every
 * clip embedded as base64 MP3) where each hook's options can be played, in
 * context too, and one picked. Picks and notes stay in the listener's browser
 * and come out through "Copy picks" as plain text to paste back.
 */
const CSS = `
/* layout: a mixing sheet, one row per moment in the game, options side by side */
:root {
  --bg: #FFF8EA; --surface: #FFFFFF; --ink: #2A2160; --ink-soft: #5D5596; --line: #E8E0F7;
  --pip: #74D2FB; --pip-ink: #0B5E85; --pick: #7A5CFF; --pick-soft: #EFEAFF; --gold: #FFC83D;
  --font-display: 'Fredoka', 'Nunito', ui-rounded, system-ui, sans-serif;
  --font: 'Nunito', ui-rounded, system-ui, -apple-system, 'Segoe UI', sans-serif;
  --font-code: ui-monospace, 'Cascadia Mono', Consolas, monospace;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
  --bg: #141130; --surface: #1F1A45; --ink: #F3F0FF; --ink-soft: #B6AEE0; --line: #322B66;
  --pip: #74D2FB; --pip-ink: #9FE1FF; --pick: #A88DFF; --pick-soft: #2C2463; --gold: #FFD46A; color-scheme: dark } }
:root[data-theme="dark"] {
  --bg: #141130; --surface: #1F1A45; --ink: #F3F0FF; --ink-soft: #B6AEE0; --line: #322B66;
  --pip: #74D2FB; --pip-ink: #9FE1FF; --pick: #A88DFF; --pick-soft: #2C2463; --gold: #FFD46A; color-scheme: dark }
* { box-sizing: border-box }
body { background: var(--bg); color: var(--ink); font-family: var(--font); font-size: 15px; line-height: 1.45;
  padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: 0 96px }
.wrap { max-width: 1080px; margin: 0 auto; display: grid; gap: 14px }
header { padding-block: 28px 8px; display: grid; gap: 10px }
h1 { font-family: var(--font-display); font-weight: 600; font-size: clamp(28px, 5vw, 40px); line-height: 1.05; margin: 0; text-wrap: balance }
h1 span { color: var(--pip-ink) }
.lede { margin: 0; color: var(--ink-soft); max-width: 66ch }
.refs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center }
.refs b { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-soft); margin-right: 4px }
.row { background: var(--surface); border: 1px solid var(--line); border-radius: 18px; padding: 16px; display: grid;
  grid-template-columns: minmax(0, 250px) minmax(0, 1fr); gap: 16px }
.meta { display: grid; gap: 6px; align-content: start; min-width: 0 }
.meta h2 { font-family: var(--font-display); font-weight: 600; font-size: 20px; margin: 0; line-height: 1.15 }
.meta p { margin: 0; color: var(--ink-soft); font-size: 14px }
.tags { display: flex; flex-wrap: wrap; gap: 6px; font-family: var(--font-code); font-size: 12px; color: var(--ink-soft) }
.tags span { border: 1px solid var(--line); border-radius: 6px; padding: 1px 6px }
.rowtools { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 4px }
.opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; min-width: 0 }
.opt { border: 2px solid var(--line); border-radius: 14px; padding: 12px; display: grid; gap: 8px; align-content: start; min-width: 0 }
.opt.is-picked { border-color: var(--pick); background: var(--pick-soft) }
.opthead { display: flex; gap: 10px; align-items: center; min-width: 0 }
.opthead h3 { margin: 0; font-size: 16px; font-weight: 800; line-height: 1.2 }
.brief { margin: 0; font-size: 13.5px; color: var(--ink-soft) }
.play { position: relative; flex: none; width: 46px; height: 46px; border-radius: 50%; border: 0; cursor: pointer; overflow: hidden;
  background: var(--pip); color: #0C2B4A; font: 700 18px/1 var(--font-display); display: grid; place-items: center }
.play::after { content: ""; position: absolute; inset: auto 0 0 0; height: 4px; background: #0C2B4A; opacity: .55; transform-origin: left; transform: scaleX(0) }
.play.is-playing::after { animation: run var(--dur, 1s) linear forwards }
@keyframes run { to { transform: scaleX(1) } }
.chips { display: flex; flex-wrap: wrap; gap: 6px }
.chip { border: 1px solid var(--line); background: transparent; color: var(--ink); border-radius: 999px; padding: 4px 10px;
  font: 600 12.5px/1.2 var(--font); cursor: pointer; position: relative; overflow: hidden }
.chip::before { content: "▶ "; color: var(--pip-ink) }
.chip.is-playing { border-color: var(--pip); background: color-mix(in srgb, var(--pip) 22%, transparent) }
.pickbtn, .nonebtn, .seqbtn, .copy { border-radius: 10px; font: 700 13px/1 var(--font); padding: 8px 12px; cursor: pointer }
.pickbtn { border: 2px solid var(--pick); background: transparent; color: var(--pick); justify-self: start }
.opt.is-picked .pickbtn { background: var(--pick); color: #fff }
.nonebtn, .seqbtn { border: 1px solid var(--line); background: transparent; color: var(--ink-soft) }
.nonebtn[aria-pressed="true"] { border-color: var(--ink-soft); color: var(--ink); background: var(--line) }
.note { width: 100%; border: 1px solid var(--line); border-radius: 10px; background: transparent; color: var(--ink); font: 13.5px var(--font); padding: 7px 10px }
.note::placeholder { color: var(--ink-soft); opacity: .8 }
button:focus-visible, .note:focus-visible { outline: 3px solid var(--gold); outline-offset: 2px }
.bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 5; background: var(--surface); border-top: 1px solid var(--line);
  padding: 10px max(16px, env(safe-area-inset-right, 0px)) calc(10px + env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px)) }
.bar .in { max-width: 1080px; margin: 0 auto; display: flex; gap: 12px; align-items: center; justify-content: space-between; flex-wrap: wrap }
.count { font-variant-numeric: tabular-nums; font-weight: 700 }
.copy { border: 0; background: var(--pick); color: #fff; padding: 10px 16px; font-size: 14px }
.status { color: var(--ink-soft); font-size: 13px }
@media (max-width: 720px) { .row { grid-template-columns: minmax(0, 1fr) } }
@media (prefers-reduced-motion: reduce) { .play.is-playing::after { animation: none; transform: scaleX(1) } }
`;

const SCRIPT = `
const KEY = 'pond-foley-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch {}
saved.picks ||= {}; saved.notes ||= {};
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {} };

let ctx = null, now = null, seq = 0;
const buffers = new Map();
function bufferFor(id) {
  if (!buffers.has(id)) {
    const bin = atob(DATA.audio[id]), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    buffers.set(id, new Promise((ok, bad) => ctx.decodeAudioData(bytes.buffer, ok, bad)));
  }
  return buffers.get(id);
}
function stop() {
  seq++;
  if (now) { try { now.src.stop(); } catch {} now.el.classList.remove('is-playing'); now = null; }
}
async function play(id, el, keep) {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') await ctx.resume();
  if (!keep) stop();
  const mine = seq, buf = await bufferFor(id);
  if (mine !== seq) return 0;
  const src = ctx.createBufferSource();
  src.buffer = buf; src.connect(ctx.destination); src.start();
  el.style.setProperty('--dur', buf.duration + 's');
  el.classList.remove('is-playing'); void el.offsetWidth; el.classList.add('is-playing');
  now = { src, el };
  src.onended = () => { el.classList.remove('is-playing'); if (now && now.src === src) now = null; };
  return buf.duration;
}
async function playRow(row, btn) {
  stop();
  const mine = seq;
  for (const b of row.querySelectorAll('.play')) {
    if (mine !== seq) return;
    const d = await play(b.dataset.clip, b, true);
    await new Promise((r) => setTimeout(r, Math.min(d, 1.2) * 1000 + 450));
  }
}

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
  }
  for (const k of kids) n.append(k);
  return n;
};

const refs = document.getElementById('refs');
for (const r of DATA.refs) refs.append(el('button', { class: 'chip', type: 'button', onclick: (e) => play(r.id, e.currentTarget) }, r.label));

const list = document.getElementById('list');
function paint() {
  for (const h of DATA.hooks) {
    const row = document.getElementById('row-' + h.id), pick = saved.picks[h.id];
    for (const o of row.querySelectorAll('.opt')) {
      const on = pick === o.dataset.key;
      o.classList.toggle('is-picked', on);
      o.querySelector('.pickbtn').textContent = on ? 'Picked' : 'Pick ' + o.dataset.key;
      o.querySelector('.pickbtn').setAttribute('aria-pressed', String(on));
    }
    row.querySelector('.nonebtn').setAttribute('aria-pressed', String(pick === 'none'));
  }
  const done = DATA.hooks.filter((h) => saved.picks[h.id]).length;
  document.getElementById('count').textContent = done + ' of ' + DATA.hooks.length + ' decided';
}
function choose(id, key) { saved.picks[id] = saved.picks[id] === key ? undefined : key; store(); paint(); }

for (const h of DATA.hooks) {
  const opts = el('div', { class: 'opts' });
  for (const o of h.options) {
    const chips = el('div', { class: 'chips' });
    for (const c of o.extra) chips.append(el('button', { class: 'chip', type: 'button', onclick: (e) => play(c.id, e.currentTarget) }, c.label));
    opts.append(el('div', { class: 'opt', 'data-key': o.key },
      el('div', { class: 'opthead' },
        el('button', { class: 'play', type: 'button', 'data-clip': o.main.id, 'aria-label': 'Play ' + h.name + ', option ' + o.key + ', ' + o.name + (o.main.label ? ' (' + o.main.label + ')' : ''), onclick: (e) => play(o.main.id, e.currentTarget) }, o.key),
        el('h3', {}, o.name)),
      el('p', { class: 'brief' }, o.brief + (o.main.label ? ' Plays: ' + o.main.label.toLowerCase() + '.' : '')),
      chips,
      el('button', { class: 'pickbtn', type: 'button', onclick: () => choose(h.id, o.key) }, 'Pick ' + o.key)));
  }
  const note = el('input', { class: 'note', id: 'note-' + h.id, type: 'text', placeholder: 'Note (louder, shorter, darker…)', 'aria-label': 'Note on ' + h.name });
  note.value = saved.notes[h.id] || '';
  note.addEventListener('input', () => { saved.notes[h.id] = note.value; store(); });
  const row = el('section', { class: 'row', id: 'row-' + h.id },
    el('div', { class: 'meta' },
      el('h2', {}, h.name),
      el('p', {}, h.when),
      el('div', { class: 'tags' }, el('span', {}, h.sfx), el('span', {}, h.hook)),
      el('div', { class: 'rowtools' },
        el('button', { class: 'seqbtn', type: 'button', onclick: (e) => playRow(opts, e.currentTarget) }, 'Play ' + h.options.map((o) => o.key).join(' → ')),
        el('button', { class: 'nonebtn', type: 'button', 'aria-pressed': 'false', onclick: () => choose(h.id, 'none') }, 'None of these')),
      note),
    opts);
  list.append(row);
}
paint();

document.getElementById('copy').addEventListener('click', async () => {
  const lines = ['Foley v1 picks'];
  const open = [];
  for (const h of DATA.hooks) {
    const p = saved.picks[h.id], n = (saved.notes[h.id] || '').trim();
    if (!p) { open.push(h.id); if (!n) continue; }
    const o = h.options.find((x) => x.key === p);
    lines.push(h.id + ': ' + (p === 'none' ? 'none of these' : o ? o.key + ' (' + o.name + ')' : 'not picked') + (n ? ' | ' + n : ''));
  }
  if (open.length) lines.push('not decided: ' + open.join(', '));
  const text = lines.join('\\n'), status = document.getElementById('status');
  try { await navigator.clipboard.writeText(text); status.textContent = 'Copied. Paste it into the chat.'; }
  catch { const box = document.getElementById('out'); box.hidden = false; box.value = text; box.select(); status.textContent = 'Select all and copy the text above.'; }
});
`;

export function auditionPage({ hooks, refs, audio }) {
  const data = JSON.stringify({ hooks, refs, audio });
  return `<meta charset="utf-8">
<title>Frog Pond Foley</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&family=Nunito:wght@400;600;700;800&display=swap">
<style>${CSS}</style>
<div class="wrap">
  <header>
    <h1>Frog Pond <span>Foley</span>, round 1</h1>
    <p class="lede">New sounds for the 16 moments that are silent in the game today. Each row has two or three options: tap a letter to hear it, or a ▶ chip to hear it in context. Every sound is set at the level the game would play it, against the approved pad sound, so compare at one volume. Pick one per row, or "None of these", and add a note if something is close but not right.</p>
    <div class="refs" id="refs"><b>Already in the game</b></div>
  </header>
  <main id="list" class="wrap"></main>
</div>
<div class="bar"><div class="in">
  <span class="count" id="count"></span>
  <span class="status" id="status" aria-live="polite">Picks stay on this device until you copy them.</span>
  <button class="copy" id="copy" type="button">Copy picks</button>
  <textarea id="out" class="note" rows="6" hidden aria-label="Picks as text"></textarea>
</div></div>
<script>const DATA = ${data};${SCRIPT}</script>
`;
}
