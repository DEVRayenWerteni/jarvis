// The starter pack ships inside the app: every file must parse into a skill saveSkill accepts (limits + safety),
// slug to the filename the seeder matches on, and the bundling/seeding seams stay wired. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_DESC, MAX_STEPS, parseSkillFile, slugOf } from '../skills.mjs';
import { BLOCK, checkSkill } from '../safety.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pack = path.join(here, '..', 'skills-pack');
const files = fs.readdirSync(pack).filter((f) => f.endsWith('.md')).sort();
assert.deepEqual(files, ['premiere.md', 'video.md'], 'the pack is exactly video + premiere');

for (const file of files) {
  const slug = file.slice(0, -3);
  const s = parseSkillFile(fs.readFileSync(path.join(pack, file), 'utf8'), slug);
  assert.equal(slugOf(s.name), slug, `${file}: the name slug-s to the filename the seeder matches on`);
  assert.ok(s.name.length <= 60, `${file}: name is ${s.name.length} characters, over 60`);
  assert.ok(s.description.length <= MAX_DESC, `${file}: description is ${s.description.length}, over ${MAX_DESC}`);
  assert.ok(s.steps.length <= MAX_STEPS, `${file}: steps are ${s.steps.length}, over ${MAX_STEPS}`);
  assert.notEqual(checkSkill(`${s.name}\n${s.description}\n${s.steps}`).level, BLOCK, `${file}: passes checkSkill`);
}

// Seams: bundle.sh copies the pack beside the bundled sidekick; sidekick seeds it once per pack version.
const bundle = fs.readFileSync(path.join(here, '..', 'bundle.sh'), 'utf8');
assert.match(bundle, /cp -R skills-pack dist\/skills-pack/, 'bundle.sh ships the pack');
const sidekick = fs.readFileSync(path.join(here, '..', 'sidekick.mjs'), 'utf8');
assert.match(sidekick, /seedSkillPack\(\)\.catch/, 'sidekick seeds the pack at startup');
assert.match(sidekick, /config\.skillsPack = SKILL_PACK/, 'a pack bump is what re-seeds');

console.log(`ok - skills pack (${files.length} files)`);
