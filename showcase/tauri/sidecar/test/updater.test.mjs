// The in-app updater must be wired end to end: plugin registered, feed + pubkey in the conf, artifacts on, the
// key only ever in repo secrets, and this repo's own releases as the feed. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tauriDir = path.join(here, '..', '..', 'src-tauri');
const conf = JSON.parse(fs.readFileSync(path.join(tauriDir, 'tauri.conf.json'), 'utf8'));

assert.equal(conf.bundle.createUpdaterArtifacts, true, 'release builds produce .sig files');
const updater = conf.plugins?.updater;
assert.ok(updater, 'plugins.updater is configured');
assert.ok(updater.pubkey?.length > 40, 'a pubkey verifies the feed');
assert.deepEqual(
  updater.endpoints,
  ['https://github.com/DEVRayenWerteni/jarvis/releases/latest/download/latest.json'],
  'the feed is this repo\'s latest.json on the newest release',
);
assert.equal(updater.windows?.installMode, 'passive', 'Windows installs show progress without prompting');

const main = fs.readFileSync(path.join(tauriDir, 'src', 'main.rs'), 'utf8');
assert.match(main, /const UPDATES_ENABLED: bool = true;/, 'the update check is on');
assert.match(main, /\.plugin\(tauri_plugin_updater::Builder::new\(\)\.build\(\)\)/, 'the plugin is registered');

const release = fs.readFileSync(path.join(here, '..', '..', '..', '..', '.github', 'workflows', 'release.yml'), 'utf8');
assert.match(release, /TAURI_SIGNING_PRIVATE_KEY/, 'the release workflow reads the signing key');

const gitignore = fs.readFileSync(path.join(here, '..', '..', '..', '..', '.gitignore'), 'utf8');
assert.match(gitignore, /^updater-key\.pem$/m, 'the key file can never be committed');

console.log('ok - updater wired (conf, main.rs, release.yml, gitignore)');
