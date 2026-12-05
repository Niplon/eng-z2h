// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');
const P = require('../js/placement.js');
const content = require('../content/placement.json');
const { units: UNITS } = E.resolveCourse(require('../content/course.json'), require('../content/items.json'));

/** Run a whole test with a simulated student. know(q) -> true/false. */
function simulate(know, seed = 1) {
  const t = P.create(content, UNITS, { seed });
  const asked = [];
  for (let q; (q = P.current(t));) {
    asked.push(q);
    assert.ok(asked.length < 200, 'test never ends');
    P.answer(t, know(q));
  }
  return { t, asked, res: P.result(t, UNITS, 0) };
}

test('placement content: every bank builds valid questions at every level', () => {
  const skills = P.resolveSkills(content, UNITS);
  assert.deepEqual(skills.map(s => s.key), ['letters', 'sounds', 'decoding', 'spelling', 'vocabulary', 'listening']);
  for (const s of skills) {
    for (const [i, L] of s.levels.entries()) {
      const items = L.pool || L.sets || L.words;
      assert.ok(items && items.length >= 4, `${s.key} level ${i + 1} needs at least 4 entries`);
      if (L.sets) for (const set of L.sets) assert.equal(new Set(set).size, 4, `${s.key}: set ${set} must have 4 distinct words`);
    }
  }
  // Every question a perfect student sees has the answer among 3-4 distinct options.
  const { asked } = simulate(() => true);
  for (const q of asked) {
    if (q.type === 'type') continue;
    assert.ok(q.options.includes(q.answer), `answer missing: ${JSON.stringify(q)}`);
    assert.equal(new Set(q.options).size, q.options.length);
    assert.ok(q.options.length >= 3);
  }
});

test('vocabulary and listening options never show the number itself', () => {
  for (const s of P.resolveSkills(content, UNITS).filter(s => s.mode === 'meaning' || s.mode === 'listen')) for (const L of s.levels) for (const w of L.words) {
    assert.doesNotMatch(w.he, /\d/, w.en + ' → ' + w.he);
  }
});

test('unlock rules reference real units, in course order', () => {
  const ids = UNITS.map(u => u.id);
  const ruled = content.unlock.flatMap(r => r.units);
  for (const id of ruled) assert.ok(ids.includes(id), 'unknown unit ' + id);
  assert.deepEqual(ruled, ids.slice(0, ruled.length), 'rules must cover a prefix of the course in order');
});

test('a student who knows everything maxes every skill and tests out of all ruled units', () => {
  const { res, asked } = simulate(() => true);
  for (const s of content.skills) assert.equal(res.levels[s.key], s.levels.length, s.key);
  assert.deepEqual(res.testedOut, content.unlock.flatMap(r => r.units));
  assert.ok(asked.length <= 2 * content.skills.reduce((n, s) => n + s.levels.length, 0), 'two questions per level when all correct');
});

test('a true beginner gets a short test and starts at the beginning', () => {
  const { res, asked } = simulate(() => false);
  assert.equal(res.levels.letters, 0);
  for (const k of ['sounds', 'decoding', 'spelling']) assert.equal(res.levels[k], 0, k + ' skipped');
  assert.deepEqual(res.testedOut, []);
  // letters + vocabulary + listening, 2 wrong each
  assert.equal(asked.length, 6);
  assert.ok(!asked.some(q => ['sounds', 'decoding', 'spelling'].includes(q.skill)), 'reading skills are skipped');
});

test('knows letters and basic words but cannot decode made-up words: starts the phonics track', () => {
  const { res } = simulate(q =>
    (q.skill === 'letters') || (q.skill === 'sounds' && q.level <= 2) ||
    (q.skill === 'decoding' && q.level === 1) || (q.skill === 'vocabulary' && q.level <= 2));
  assert.equal(res.levels.letters, 3);
  assert.equal(res.levels.sounds, 2);
  assert.equal(res.levels.decoding, 1);
  assert.equal(res.levels.spelling, 0);
  assert.equal(res.levels.vocabulary, 2);
  assert.equal(res.levels.listening, 0);
  // Reads real short words but not made-up ones: knows the letters, still needs the phonics track.
  assert.deepEqual(res.testedOut, ['abc1', 'abc2']);
});

test('one lucky guess does not pass a level; one slip does not fail it', () => {
  // Right, wrong, right at every letters level -> passes all three (2 of 3).
  let n = 0;
  const { res: r1 } = simulate(q => q.skill !== 'letters' ? false : (n++ % 3) !== 1);
  assert.equal(r1.levels.letters, 3);
  // Wrong, right, wrong -> fails level 1.
  n = 0;
  const { res: r2 } = simulate(q => q.skill !== 'letters' ? false : (n++ % 3) === 1);
  assert.equal(r2.levels.letters, 0);
});

test('questions do not repeat within a skill while the bank has unused items', () => {
  const { asked } = simulate(() => true, 7);
  const seen = new Set();
  for (const q of asked) {
    const key = q.skill + ':' + (q.en || q.audio);
    assert.ok(!seen.has(key), 'repeated ' + key);
    seen.add(key);
  }
});

test('tested-out units unlock themselves and the next unit', () => {
  const out = ['abc1', 'abc2'];
  assert.equal(E.isUnlocked({}, UNITS, 1, 2, out), true, 'lessons inside a tested-out unit are open');
  assert.equal(E.isUnlocked({}, UNITS, 2, 0, out), true, 'the unit after them is open');
  assert.equal(E.isUnlocked({}, UNITS, 2, 1, out), false, 'but not past its first lesson');
  assert.equal(E.isUnlocked({}, UNITS, 3, 0, out), false);
  assert.equal(E.isUnlocked({}, UNITS, 1, 0), false, 'no placement: normal rules');
});
