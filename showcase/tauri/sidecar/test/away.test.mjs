// Away check-ins (away.mjs): reading input idle time per platform, and the gates that allow exactly one
// background research run per away spell. The sidecar and panel are pinned by source (sidekick never loads in
// tests): the config defaults exist, and both ends of the toggle are wired.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACTIVE_S, DEFAULT_AWAY_BRIEF, GAP_MS, IDLE_PLAN, MAX_MIN, MIN_MIN,
  awayBriefText, awayShouldRun, clampAfter, readIdle,
} from '../away.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

// --- how each platform is asked, and what it makes of the answer ------------------------------
assert.deepEqual(IDLE_PLAN.darwin.map((s) => s.file), ['ioreg']);
assert.equal(IDLE_PLAN.win32[0].file, 'powershell');
assert.match(IDLE_PLAN.win32[0].args.join(' '), /-NoProfile/);
assert.match(IDLE_PLAN.win32[0].args.join(' '), /GetLastInputInfo/);
assert.ok(IDLE_PLAN.linux.some((s) => s.file === 'dbus-send'), 'Linux asks the desktop first');
assert.ok(IDLE_PLAN.linux.some((s) => s.file === 'xprintidle'), 'Linux falls back to xprintidle');

// A fake runner: resolves the canned stdout per command, or rejects like a missing binary.
const run = (samples) => async (file) => {
  const s = samples[file];
  if (s instanceof Error) throw s;
  if (s == null) throw new Error(`ENOENT: ${file}`);
  return s;
};

assert.equal(await readIdle('darwin', run({ ioreg: '+-o IOHIDSystem  <class IOHIDSystem>\n  | {\n  |   "HIDIdleTime" = 1234567890123\n  | }\n' })), 1234, 'ioreg reports nanoseconds');
assert.equal(await readIdle('darwin', run({ ioreg: 'no idle time here' })), null, 'unparseable stdout is not an answer');
assert.equal(await readIdle('win32', run({ powershell: '42\r\n' })), 42);
assert.equal(await readIdle('win32', run({ powershell: 'Add-Type : error\n' })), null, 'PowerShell errors on stdout do not count');
assert.equal(await readIdle('linux', run({ 'dbus-send': 'method return time=1.0\n   uint32 77\n' })), 77);
assert.equal(await readIdle('linux', run({ 'dbus-send': new Error('no dbus'), xprintidle: '9000\n' })), 9, 'xprintidle reports milliseconds');
assert.equal(await readIdle('linux', run({})), null, 'a desktop that says nothing never fires');
assert.equal(await readIdle('sunos', run({})), null, 'an unplanned platform never fires');

// --- threshold bounds -------------------------------------------------------------------------
assert.equal(clampAfter(15), 15);
assert.equal(clampAfter(0), MIN_MIN, 'nobody means "away" after zero minutes');
assert.equal(clampAfter(999), MAX_MIN);
assert.equal(clampAfter('x'), 15, 'unparseable is the default');
assert.equal(clampAfter(undefined), 15);

// --- the brief --------------------------------------------------------------------------------
assert.equal(awayBriefText({}), DEFAULT_AWAY_BRIEF, 'no words of their own yet');
assert.equal(awayBriefText({ awayBrief: '   ' }), DEFAULT_AWAY_BRIEF);
assert.equal(awayBriefText({ awayBrief: 'track the storm' }), 'track the storm');
assert.ok(awayBriefText({ awayBrief: 'x'.repeat(2000) }).length <= 1000, 'the brief is capped');

// --- the gates --------------------------------------------------------------------------------
const base = {
  on: true, idleSec: 1000, afterMin: 15, fired: false, lastAttemptAt: 0,
  allowActions: true, focusUntil: 0, busy: false, now: 10_000_000_000,
};
assert.equal(awayShouldRun(base).run, true, 'idle, untouched, allowed: go');
assert.equal(awayShouldRun({ ...base, on: false }).why, 'off');
assert.equal(awayShouldRun({ ...base, idleSec: null }).why, 'no-idle');
assert.equal(awayShouldRun({ ...base, idleSec: 30 }).why, 'active');
assert.ok(awayShouldRun({ ...base, idleSec: 30 }).reset, 'a touch ends the away spell');
assert.equal(awayShouldRun({ ...base, idleSec: 840 }).why, 'too-soon', '14 minutes is not 15');
assert.equal(awayShouldRun({ ...base, idleSec: 900 }).run, true, 'exactly the threshold runs');
assert.equal(awayShouldRun({ ...base, fired: true }).why, 'done', 'one run per spell');
assert.equal(awayShouldRun({ ...base, lastAttemptAt: base.now - GAP_MS + 1 }).why, 'gap', 'not twice in 45 minutes');
assert.equal(awayShouldRun({ ...base, lastAttemptAt: base.now - GAP_MS - 1 }).run, true, 'after the gap it may again');
assert.equal(awayShouldRun({ ...base, allowActions: false }).why, 'actions-off', 'agents need the switch on');
assert.equal(awayShouldRun({ ...base, focusUntil: base.now + 1 }).why, 'focus');
assert.equal(awayShouldRun({ ...base, busy: true }).why, 'busy');
assert.equal(awayShouldRun({ ...base, afterMin: 9999 }).why, 'too-soon', 'a silly threshold clamps to 2 hours');
assert.equal(awayShouldRun({ ...base, idleSec: MAX_MIN * 60, afterMin: 9999 }).run, true);

// --- both ends are wired (sidekick never loads in tests, so pin the source) -------------------
const sidekick = fs.readFileSync(path.join(here, '..', 'sidekick.mjs'), 'utf8');
assert.match(sidekick, /away: false, awayAfter: 15, awayBrief: ''/, 'the defaults are off');
assert.match(sidekick, /id === 'away'/, 'the panel toggle has a handler');
assert.match(sidekick, /id === 'awaybrief'/, 'the brief can be edited');
assert.match(sidekick, /readIdle\(process\.platform, runFile\)/, 'the tick reads real idle time');
assert.match(sidekick, /title: 'Away check-in', brief: awayBriefText\(config\), scheduled: true/, 'it starts the same way a job does');
assert.match(sidekick, /away: \{ on: !!config\.away/, 'the panel state carries it');
const panel = fs.readFileSync(path.join(here, '..', '..', '..', 'panel', 'panel.js'), 'utf8');
assert.match(panel, /toggle\('Away check-ins'/, 'the General page has the switch');
assert.match(panel, /act\('awaybrief'\)/, 'and a way to change the brief');

console.log('away check-in tests: passed');
