import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { connectedPads, bloomState, FILL, EMPTY, MARK } from '../../src/engine.js';

const level = { n: 3, start: [0, 0], goal: [2, 2], anchors: [[0, 0], [0, 2], [2, 2]],
  regions: [[[0, 0], [0, 1], [0, 2]], [[1, 0], [1, 1], [1, 2]], [[2, 0], [2, 1], [2, 2]]] };
const apart = [[FILL, EMPTY, FILL], [EMPTY, EMPTY, EMPTY], [EMPTY, EMPTY, FILL]];
const joined = [[FILL, FILL, FILL], [EMPTY, EMPTY, EMPTY], [EMPTY, EMPTY, FILL]];
const diagonal = [[FILL, MARK, FILL], [EMPTY, FILL, EMPTY], [EMPTY, EMPTY, FILL]];
assert.deepEqual([...connectedPads(level, apart)], ['0,0']);
assert.ok(connectedPads(level, joined).has('0,2'));
assert.ok(!connectedPads(level, joined).has('2,2'));
assert.deepEqual([...connectedPads(level, diagonal)], ['0,0']);
assert.ok(!connectedPads(level, apart).has('0,2'), 'Removing the connecting pad relocks the clue');
const full = joined.map(row => [...row]); full[1][2] = FILL;
assert.equal(bloomState(level, full, { errors: new Set() }, [{ tip: '2,2', kind: 'goal' }]).open, 1);
assert.equal(bloomState(level, apart, { errors: new Set() }, [{ tip: '2,2', kind: 'goal' }]).open, 0);

const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
try {
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:5188/');
  const states = await page.evaluate(async ({ level, boards }) => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js');
    const { default: ReactDOMClient } = await import('/node_modules/.vite/deps/react-dom_client.js');
    const { default: ReactDOM } = await import('/node_modules/.vite/deps/react-dom.js');
    const { createRoot } = ReactDOMClient;
    const { flushSync } = ReactDOM;
    const { default: Board } = await import('/src/Board.jsx');
    const host = document.createElement('div'); host.className = 'app--game'; document.body.append(host);
    const root = createRoot(host), results = [];
    try {
      for (const board of boards) {
        flushSync(() => root.render(React.createElement(Board, {
          level, board, sculpted: true, report: { errors: new Set() },
        })));
        const cell = host.querySelectorAll('.cell')[2];
        // a closed padlock, and the one kept a moment to pop open (Board.jsx `opened`)
        results.push({ lock: !!cell.querySelector('.mosskip-lock:not(.mosskip-lock--open)'),
          opening: !!cell.querySelector('.mosskip-lock--open'),
          connected: cell.classList.contains('cell--connected'),
          filter: getComputedStyle(cell.querySelector('.cell__art--pad')).filter,
          fixed: cell.getAttribute('aria-disabled') });
      }
    } finally { root.unmount(); host.remove(); }
    return results;
  }, { level, boards: [apart, joined, apart] });
  assert.deepEqual(states.map(s => s.lock), [true, false, true]);
  assert.deepEqual(states.map(s => s.opening), [false, true, false], 'The padlock pops open only on the move that connects it');
  assert.deepEqual(states.map(s => s.connected), [false, true, false]);
  assert.equal(states[1].filter, 'none');
  assert.match(states[0].filter, /brightness/);
  assert.ok(states.every(s => s.fixed === 'true'), 'Clues remain fixed after visual unlocking');
  assert.deepEqual(errors, []);
  console.log('PASS: isolated/diagonal pads stay locked; connecting unlocks and brightens; removing route relocks; clue rules and flower connectivity preserved.');
} finally { await browser.close(); }
