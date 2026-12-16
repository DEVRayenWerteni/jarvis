// The drag step of act_in_app: both ends come off the screenshot as screen points, the helper receives them as a
// global plan, and the helpers check both ends against the never-touch apps (pinned in source: no compiler here).
// A fake hands helper stands in for the screen and mouse, and askShell answers the Linux screenshot; nothing
// touches the real screen. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-drag-test-')));
const log = path.join(tmp, 'hands.jsonl'), fake = path.join(tmp, 'hands.mjs');
// One window at (100, 50), 800x600, captured at its own pixel size: screenshot pixel (10, 20) is screen (110, 70).
// The same numbers come back whichever way the platform screenshots (helper on macOS/Windows, askShell on Linux).
fs.writeFileSync(fake, `import fs from 'node:fs'; const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + String.fromCharCode(10));
const win = { id: 7, app: 'Premiere', title: 'Montage', bounds: [100, 50, 800, 600] };
let o = { ok: true, window: win };
if (a[0] === 'capture') { fs.writeFileSync(a[1], 'x'); o = { ok: true, file: a[1], window: win, pixels: [800, 600] }; }
if (a[0] === 'locate') o = { ok: true, window: win };
if (a[0] === 'front') o = { ok: true, app: win.app, title: win.title };
if (a[0] === 'windows') o = { ok: true, windows: [{ id: 7, app: win.app, title: win.title, frontApp: true }] };
if (a[0] === 'act') { const p = JSON.parse(a[1]); o = { ok: true, done: p.steps.map((s) => s.do), window: win }; }
console.log(JSON.stringify(o));
`);
process.env.JARVIS_HANDS = fake;
const { createTools } = await import('../tools.mjs');
const calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));

const made = createTools({
  allowActions: () => true, ask: async () => true, openUrl: async () => {}, onCommitments: () => {},
  showList: () => {}, fmtWhen: String, commitmentsText: () => '', userName: 'Test', ui: () => {}, workdir: tmp,
  // Linux screenshots come from the app: the same window and pixels the fake helper reports.
  askShell: async (msg) => {
    if (msg?.type === 'screenshot') { fs.writeFileSync(msg.file, 'x'); return { ok: true, pixels: [800, 600], bounds: [100, 50, 800, 600] }; }
    return { ok: false, error: 'not in this test' };
  },
});
const tool = (n) => made.tools.find((t) => t.name === n);
const ctx = { toolCallId: 'd1', signal: new AbortController().signal };

// The step is in the schema (it wasn't before), and an unknown action still isn't.
tool('act_in_app').parameters.parse({ steps: [{ do: 'drag', x: 10, y: 20, x2: 30, y2: 40, seconds: 0.5 }] });
assert.throws(() => tool('act_in_app').parameters.parse({ steps: [{ do: 'teleport', x: 1, y: 1 }] }));

// A screenshot first: the pixels the drag's ends are read from.
await tool('take_screenshot').execute({ target: 'front' }, ctx);
const said = await tool('act_in_app').execute({ steps: [{ do: 'drag', x: 10, y: 20, x2: 30, y2: 40 }] }, ctx);
const plan = JSON.parse(calls().filter((c) => c[0] === 'act').at(-1)[1]);
assert.equal(plan.steps.length, 1, 'one step went through');
assert.deepEqual(
  { do: plan.steps[0].do, x: plan.steps[0].x, y: plan.steps[0].y, x2: plan.steps[0].x2, y2: plan.steps[0].y2, global: plan.steps[0].global },
  { do: 'drag', x: 110, y: 70, x2: 130, y2: 90, global: true },
  'both ends map from screenshot pixels to screen points',
);
assert.match(said, /drag/, 'the result says what ran');

// Seconds ride along to the helper.
await tool('take_screenshot').execute({ target: 'front' }, ctx);
await tool('act_in_app').execute({ steps: [{ do: 'drag', x: 1, y: 2, x2: 3, y2: 4, seconds: 1.25 }] }, ctx);
const plan2 = JSON.parse(calls().filter((c) => c[0] === 'act').at(-1)[1]);
assert.equal(plan2.steps[0].seconds, 1.25, 'seconds pass through');

// The helpers: the step exists, and both ends of a drag are checked against the never-touch apps.
const here = path.dirname(fileURLToPath(import.meta.url));
const swift = fs.readFileSync(path.join(here, '..', '..', 'src-tauri', 'hands', 'main.swift'), 'utf8');
assert.match(swift, /case "drag":/, 'macOS has the step');
assert.match(swift, /if what == "click_at" \|\| what == "drag"/, 'macOS spot-checks a drag');
assert.match(swift, /spots\.append\(CGPoint\(x: global \? x2/, 'macOS checks where the drag lets go too');
const rust = fs.readFileSync(path.join(here, '..', '..', 'src-tauri', 'hands-win', 'src', 'act.rs'), 'utf8');
assert.match(rust, /"drag" =>/, 'Windows has the step');
assert.match(rust, /if what == "click_at" \|\| what == "drag"/, 'Windows spot-checks a drag');
assert.match(rust, /A drag touches both ends/, 'Windows checks where the drag lets go too');
// And the sidecar counts a drag as changing the screen, like a click.
const sidecar = fs.readFileSync(path.join(here, '..', 'tools.mjs'), 'utf8');
assert.match(sidecar, /'click_at', 'choose', 'drag'\]/, 'a drag counts as a screen change');

console.log('drag tests: passed');
