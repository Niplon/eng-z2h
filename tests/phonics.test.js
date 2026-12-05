// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');
const { units: UNITS, byId } = E.resolveCourse(require('../content/course.json'), require('../content/items.json'));

const PH = UNITS.filter(u => u.kind === 'phonics');
// Same as the app: phonics options come from this unit and earlier phonics units only.
const poolFor = unit => UNITS.slice(0, UNITS.indexOf(unit)).filter(u => u.kind === 'phonics').flatMap(u => u.items);
const allLessons = () => PH.flatMap(unit => Array.from({ length: E.lessonCount(unit) }, (_, li) => ({ unit, li })));

test('phonics units alternate with the word units after the ABCs, in the roadmap order', () => {
  const ids = UNITS.map(u => u.id);
  assert.deepEqual(ids.slice(0, 20), ['abc1', 'abc2', 'ph1', 'greet', 'ph2', 'numbers', 'ph3', 'colors', 'ph4', 'family',
    'ph5', 'food', 'ph6', 'animals', 'ph7', 'home', 'ph8', 'verbs', 'ph9', 'tobe']);
  // Letter-sound groups: s a t p i n → m d g o c k → e u r h b f l → j v w x y z q
  const sounds = PH.slice(0, 4).map(u => u.items.filter(i => i.kind === 'sound').map(i => i.en).join(''));
  assert.deepEqual(sounds, ['satpin', 'mdgock', 'eurhbfl', 'jvwxyzq']);
});

test('words in the sound units only use letters taught so far', () => {
  const taught = new Set();
  for (const unit of PH.slice(0, 4)) {
    unit.items.filter(i => i.kind === 'sound').forEach(i => taught.add(i.en));
    for (const w of unit.items.filter(i => i.kind === 'word')) {
      for (const ch of w.en) assert.ok(taught.has(ch), `${w.id}: "${ch}" not taught yet`);
    }
  }
});

test('phonics lessons use the phonics exercises and never need translation', () => {
  for (const { unit, li } of allLessons()) {
    const ex = E.buildLesson(unit, li, { seed: 3 + li, speech: true, translation: false, pool: poolFor(unit) });
    const where = `${unit.id}/${li}`;
    assert.ok(ex.some(e => e.type === 'tiles' || ['sound', 'soundpic', 'pic', 'hear'].includes(e.dir)), where);
    for (const e of ex) {
      if (e.type === 'choose') {
        assert.ok(E.ENGLISH_ONLY_DIRS.includes(e.dir), `${where}: ${e.dir}`);
        assert.ok(e.options.includes(e.answer), `${where}: answer missing`);
        assert.equal(new Set(e.options).size, e.options.length, `${where}: duplicate options`);
        assert.ok(e.options.length >= 3, `${where}: ${e.dir} has ${e.options.length} options`);
      }
      if (e.type === 'tiles') {
        assert.equal(e.parts.join(''), e.answer);
        assert.equal(e.tiles.length, e.parts.length + 2, `${where}: two decoy tiles`);
      }
      if (e.type === 'speak') assert.notEqual(e.item.kind, 'sound', 'bare sounds are not speech-checked');
      if (e.dir === 'pic' || e.dir === 'soundpic') assert.ok(e.item.pic);
    }
  }
});

test('no question has two right answers: letters with the same sound never share a question', () => {
  for (const { unit, li } of allLessons()) {
    for (const seed of [1, 2, 3]) {
      for (const e of E.buildLesson(unit, li, { seed, speech: false, pool: poolFor(unit) })) {
        if (e.dir !== 'sound' && e.dir !== 'soundpic') continue;
        const sounds = UNITS.flatMap(u => u.items).filter(i => i.kind === 'sound');
        const sayOf = o => (sounds.find(i => (e.dir === 'sound' ? i.en : i.pic) === o) || {}).say;
        const says = e.options.map(sayOf);
        assert.equal(new Set(says).size, says.length, `${unit.id}/${li}: ${e.options} share a sound`);
      }
    }
  }
});

test('only taught material appears in phonics options and decoy tiles', () => {
  for (const { unit, li } of allLessons()) {
    const taught = new Set(UNITS.slice(0, UNITS.indexOf(unit) + 1).flatMap(u => u.items).flatMap(i => [i.en, i.pic, ...E.partsOf(i)]));
    for (const e of E.buildLesson(unit, li, { seed: 5, speech: false, pool: poolFor(unit) })) {
      for (const o of e.options || []) assert.ok(taught.has(o), `${unit.id}/${li}: "${o}" not taught yet`);
      for (const t of e.tiles || []) assert.ok(taught.has(t), `${unit.id}/${li}: tile "${t}" not taught yet`);
    }
  }
});

test('sounds are heard through their keyword, words as themselves', () => {
  assert.equal(E.audioOf(byId.get('ph1.s')), 'sun');
  assert.equal(E.audioOf(byId.get('ph1.pin')), 'pin');
});

test('"hear and pick" offers words spelled like the answer', () => {
  const unit = UNITS.find(u => u.id === 'ph2');
  const cat = byId.get('ph2.cat');
  const ex = E.buildLesson(unit, E.lessonCount(unit) - 1, { seed: 1, speech: false, pool: poolFor(unit) });
  const hear = ex.find(e => e.dir === 'hear');
  assert.ok(hear, 'challenge has a hear exercise');
  for (const o of hear.options) assert.ok(E.levenshtein(o, hear.answer) <= 3, `${o} vs ${hear.answer}`);
  assert.ok(cat);
});

test('review of weak sound items uses sound exercises', () => {
  const items = ['ph1.s', 'ph1.a', 'ph2.m', 'ph2.cat'].map(id => byId.get(id));
  const ex = E.buildReview(items, { seed: 2, pool: UNITS.flatMap(u => u.items) });
  for (const e of ex.filter(e => e.item.kind === 'sound')) assert.ok(['sound', 'soundpic'].includes(e.dir));
});

test('students already in the word units keep their place; phonics ahead of them is new material', () => {
  const idx = id => UNITS.findIndex(u => u.id === id);
  // Was in "family": the phonics units before it are skipped, ph5 onwards are not.
  assert.deepEqual(E.legacyPhonicsSkips({ greet: [3], numbers: [3], colors: [3], family: [2] }, UNITS), ['ph1', 'ph2', 'ph3', 'ph4']);
  assert.deepEqual(E.legacyPhonicsSkips({ abc1: [3, 3, 3, 3, 2], abc2: [1] }, UNITS), []);
  assert.deepEqual(E.legacyPhonicsSkips({}, UNITS), []);
  // A student who played ph1 normally isn't touched.
  assert.deepEqual(E.legacyPhonicsSkips({ ph1: [3, 3, 3, 3, 3], greet: [3] }, UNITS), []);
  // Unlocking then flows straight to their next word lesson.
  const progress = { abc1: [3, 3, 3, 3, 3], abc2: [3, 3, 3, 3, 3], greet: [3, 3, 3, 3] };
  const skips = E.legacyPhonicsSkips(progress, UNITS);
  assert.deepEqual(skips, ['ph1']);
  assert.equal(E.isUnlocked(progress, UNITS, idx('greet'), 1, skips), true);
  assert.equal(E.isUnlocked(progress, UNITS, idx('ph2'), 0, skips), true, 'next comes ph2');
  assert.equal(E.isUnlocked(progress, UNITS, idx('numbers'), 0, skips), false);
});
