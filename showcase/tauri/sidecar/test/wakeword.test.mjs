// The wake word ships on: "Hey Jarvis" starts a take (mode wake) and the overlay chirps. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

// The default is on, so a fresh install answers to "Hey Jarvis" without being turned on first.
const side = read('../sidekick.mjs');
const defaults = side.slice(side.indexOf('const DEFAULTS'), side.indexOf('\n};', side.indexOf('const DEFAULTS')));
assert.match(defaults, /wakeWord: true/, 'the wake word is on by default');

// The helper is told to listen for it in every voice_config (wake + the name it answers to).
assert.match(side, /wake: WAKE_OK && !!config\.wakeWord/, 'the sidecar asks the helper for the wake word');

// The overlay plays the wake chirp when the helper reports a wake take, the listen tone otherwise.
const host = read('../../../jarvis/host.js');
assert.match(host, /const woken = m\.mode === 'wake'/, 'the overlay sees mode wake');
assert.match(host, /woken \? 'wake' : 'listen'/, 'the wake take gets the wake chirp');
assert.match(host, /if \(woken\) Jarvis\.sfx\?\.play\('wake'\)/, 'even without the wave bars the chirp plays');

// The privacy note tells the truth about the default.
const privacy = read('../../../../PRIVACY.md');
assert.match(privacy, /\*\*Wake word \(on by default\):\*\*/, 'PRIVACY.md says the wake word is on by default');

console.log('wake word tests: passed');
