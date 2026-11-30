/* Run the built page in a minimal fake DOM and press everything.
   Run:  node tools/tracer-player/build.mjs && node tools/tracer-player/test/smoke.mjs [--full]

   Loads dist/pond-tracer-player.html, switches ponds, walks every move forward at
   every detail level, uses the jump buttons, the timeline and Play. Any script
   error throws. Quick by default (small ponds, about 10 s); --full adds a 7×7,
   an 8×8 and a 9×9 R5 (about 10 minutes). It checks that the player script runs,
   not how the page looks. */

import { readFileSync } from 'node:fs';

const all = [];
class El {
  constructor(tag) {
    this.tag = tag; this.children = []; this.style = { setProperty() {} }; this.dataset = {}; this.handlers = {};
    this._cls = new Set(); this.textContent = ''; this._html = ''; this.value = ''; this.options = [];
    this.offsetTop = 0; this.scrollTop = 0; this.clientHeight = 300;
    all.push(this);
  }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() { const s = this._cls; return { toggle: (c, on) => { if (on === undefined) on = !s.has(c); if (on) s.add(c); else s.delete(c); } }; }
  set innerHTML(v) { this._html = v; this.children = []; if (this.tag === 'select') this.options = []; }
  get innerHTML() { return this._html; }
  append(...cs) { for (const c of cs) { this.children.push(c); c.parent = this; if (this.tag === 'select') this.options.push(c); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); }
  // static markup in the page (the counters' <b>) does not exist here; make it on demand
  querySelector(sel) {
    if (sel === 'b') { let b = this.children.find((c) => c.tag === 'b'); if (!b) { b = new El('b'); this.append(b); } return b; }
    if (sel === 'i') return this.children.find((c) => c.tag === 'i') || null;
    return this.children.find((c) => c._cls.has(sel.replace('.', ''))) || null;
  }
  querySelectorAll(sel) { return this.children.filter((c) => c._cls.has(sel.replace('.', ''))); }
  closest() { return null; }
  addEventListener(t, f) { (this.handlers[t] ||= []).push(f); }
  set onclick(f) { this.handlers.click = [f]; }
  set onchange(f) { this.handlers.change = [f]; }
  set oninput(f) { this.handlers.input = [f]; }
  fire(t, ev = {}) { (this.handlers[t] || []).forEach((f) => f({ target: this, preventDefault() {}, ...ev })); }
}
const ids = {};
const SELECTS = new Set(['cls', 'pidx', 'detail', 'speed']);
globalThis.document = {
  getElementById: (id) => (ids[id] ||= Object.assign(new El(SELECTS.has(id) ? 'select' : 'div'), { id, value: id === 'speed' ? '40' : id === 'detail' ? '3' : '0' })),
  createElement: (t) => new El(t),
  querySelectorAll: (sel) => all.filter((e) => e._cls.has(sel.replace('.', ''))),
  addEventListener() {},
};
globalThis.Option = class { constructor(text, value) { this.text = text; this.value = String(value); } };
globalThis.localStorage = { getItem: () => null, setItem() {} };
const timers = [];
globalThis.setTimeout = (f) => { timers.push(f); return timers.length; };
globalThis.clearTimeout = () => {};
const flush = () => { while (timers.length) timers.shift()(); };

const html = readFileSync(new URL('../dist/pond-tracer-player.html', import.meta.url), 'utf8');
for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) (0, eval)(code);
flush();

const $ = (id) => document.getElementById(id);
const C = globalThis.POND_CLASSES;
const text = (id) => $(id)._html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const PONDS = [['5_1', 0], ['6_3', 0], ['6_4', 0]];
if (process.argv.includes('--full')) PONDS.push(['7_4', 3], ['8_5', 1], ['L9_5', 0]);

let walked = 0;
for (const [cid, pi] of PONDS) {
  const ci = C.findIndex((c) => c.id === cid);
  $('cls').value = String(ci); $('cls').fire('change'); flush();
  $('pidx').value = String(pi); $('pidx').fire('change'); flush();
  for (const lv of ['0', '1', '2', '3']) {
    $('detail').value = lv; $('detail').fire('change', { target: { value: lv } });
    $('first').fire('click');
    for (let guard = 0; guard < 500000; guard++) {
      const before = $('pos').textContent;
      $('next').fire('click');
      walked++;
      if ($('pos').textContent === before) break;
    }
  }
  $('first').fire('click'); $('jstuck').fire('click'); $('jdec').fire('click'); $('prev').fire('click');
  $('scrub').fire('input', { target: { value: '5' } });
  $('play').fire('click');
  for (let k = 0; k < 50 && timers.length; k++) timers.shift()();
  $('play').fire('click');
  console.log(`${cid} #${pi}: ${+$('scrub').max + 1} moves, ok | ${text('say').slice(0, 80)}`);
}
console.log(`walked ${walked} moves with no errors`);
