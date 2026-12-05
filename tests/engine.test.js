// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');
const course = require('../content/course.json');
const itemsDoc = require('../content/items.json');
const { units: UNITS, ranks: RANKS, byId } = E.resolveCourse(course, itemsDoc);

const poolFor = unit => UNITS.filter(u => u !== unit && u.kind === unit.kind).flatMap(u => u.items);

test('normalize handles case, punctuation, contractions and digits', () => {
  assert.equal(E.normalize('  Hello, World! '), 'hello world');
  assert.equal(E.normalize('I don’t eat meat.'), 'i do not eat meat');
  assert.equal(E.normalize("I'm happy"), 'i am happy');
  assert.equal(E.normalize('2'), 'two');
});

test('checkTyped accepts exact, tolerates small typos, rejects wrong', () => {
  assert.equal(E.checkTyped('Thank you', 'thank you'), 'correct');
  assert.equal(E.checkTyped('I do not eat meat', "I don't eat meat"), 'correct');
  assert.equal(E.checkTyped('elephnt', 'elephant'), 'typo');
  assert.equal(E.checkTyped('cat', 'cut'), 'wrong', 'short words need exact spelling');
  assert.equal(E.checkTyped('', 'cat'), 'wrong');
  assert.equal(E.checkTyped('שלום', 'hello'), 'wrong');
});

test('speechScore passes close transcripts and letter names', () => {
  assert.ok(E.speechScore(['what is your name'], 'What is your name?') >= E.SPEECH_PASS);
  assert.ok(E.speechScore(["what's your name"], 'What is your name?') >= E.SPEECH_PASS);
  assert.ok(E.speechScore(['bee'], 'B') >= E.SPEECH_PASS);
  assert.ok(E.speechScore(['banana'], 'I like apples') < E.SPEECH_PASS);
});

test('content: ids are unique, stable-looking and every unit resolves', () => {
  const ids = itemsDoc.items.map(i => i.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate item id');
  for (const it of itemsDoc.items) {
    assert.match(it.id, /^[a-z0-9]+\.[a-z0-9-]+$/);
    assert.ok(it.en && it.he, 'item missing text: ' + it.id);
    assert.ok(['letter', 'sound', 'word', 'sentence'].includes(it.kind));
    if (it.kind === 'sound') assert.ok(it.key && it.pic && it.say, 'sound needs a keyword, picture and Hebrew sound: ' + it.id);
    if (it.parts) assert.equal(it.parts.join(''), it.en, 'parts must spell the word: ' + it.id);
  }
  const used = new Set(course.units.flatMap(u => u.items));
  for (const id of ids) assert.ok(used.has(id), 'item not used by any unit: ' + id);
  for (const u of UNITS) {
    assert.ok(u.tip && u.tip.he, 'unit tip missing: ' + u.id);
    assert.equal(new Set(u.items.map(i => i.he)).size, u.items.length, 'duplicate Hebrew in ' + u.id);
  }
  for (let i = 1; i < RANKS.length; i++) assert.ok(RANKS[i].xp > RANKS[i - 1].xp);
});

test('resolveCourse rejects unknown ids', () => {
  assert.throws(() => E.resolveCourse({ units: [{ id: 'x', items: ['nope'] }], ranks: [] }, { items: [] }), /Unknown item id/);
});

test('chunkSizes splits evenly with at most 4 new items', () => {
  assert.deepEqual(E.chunkSizes(13), [4, 3, 3, 3]);
  assert.deepEqual(E.chunkSizes(12), [4, 4, 4]);
  assert.deepEqual(E.chunkSizes(10), [4, 3, 3]);
});

test('every lesson of every unit is valid, short, and respects options', () => {
  for (const unit of UNITS) {
    for (let li = 0; li < E.lessonCount(unit); li++) {
      for (const speech of [true, false]) {
        for (const translation of [true, false]) {
          const ex = E.buildLesson(unit, li, { seed: 7 + li, speech, translation, pool: poolFor(unit) });
          const steps = ex.filter(e => e.type !== 'tip');
          const where = `${unit.id}/${li} speech=${speech} tr=${translation}`;
          assert.ok(steps.length >= 4 && steps.length <= E.MAX_STEPS, `${where}: ${steps.length} steps`);
          for (const e of ex) {
            if (!speech) assert.notEqual(e.type, 'speak', where);
            if (!translation) {
              assert.ok(!(e.type === 'choose' && !E.ENGLISH_ONLY_DIRS.includes(e.dir)), where + ' translation choice');
              assert.ok(!(e.type === 'type' && e.dir === 'he2en'), where + ' translation typing');
              assert.ok(!(e.type === 'build' && !e.listen), where + ' build from Hebrew');
              assert.notEqual(e.type, 'match', where);
            }
            if (e.type === 'choose') {
              assert.equal(e.options.length, 4, where);
              assert.equal(new Set(e.options).size, 4, where);
              assert.ok(e.options.includes(e.answer));
            }
            if (e.type === 'build') {
              assert.equal(E.normalize(e.words.join(' ')), E.normalize(e.answer));
              for (const w of e.words) assert.ok(e.tiles.includes(w));
            }
            if (e.type === 'match') assert.equal(e.left.length, 4);
          }
        }
      }
    }
  }
});

test('learn lessons introduce every item exactly once, tip opens the unit', () => {
  for (const unit of UNITS) {
    const intro = [];
    for (let li = 0; li < E.lessonCount(unit) - 1; li++) {
      const ex = E.buildLesson(unit, li, { seed: 1 });
      if (li === 0) assert.equal(ex[0].type, 'tip', unit.id);
      ex.filter(e => e.type === 'intro').forEach(e => intro.push(e.item.id));
    }
    assert.deepEqual(intro.sort(), unit.items.map(i => i.id).sort(), unit.id);
  }
});

test('unlock order follows the path', () => {
  const progress = {};
  assert.ok(E.isUnlocked(progress, UNITS, 0, 0));
  assert.ok(!E.isUnlocked(progress, UNITS, 0, 1));
  progress[UNITS[0].id] = Array(E.lessonCount(UNITS[0])).fill(2);
  assert.ok(E.isUnlocked(progress, UNITS, 1, 0));
  assert.ok(!E.isUnlocked(progress, UNITS, 1, 1));
});

test('item state: boxes go up on correct, back to 1 on wrong, soft never punishes', () => {
  let s = E.updateItemState(null, 'correct', 1);
  assert.equal(s.box, 1);
  s = E.updateItemState(s, 'typo', 2);
  assert.equal(s.box, 2);
  assert.ok(E.isKnown(s));
  assert.equal(E.updateItemState(s, 'soft').box, 2);
  s = E.updateItemState(s, 'wrong');
  assert.equal(s.box, 1);
  assert.equal(s.wrong, 1);
  assert.equal(E.updateItemState(null, 'soft').box, 1);
});

test('skillOf maps exercises to framework skills', () => {
  const w = byId.get('greet.hello');
  assert.equal(E.skillOf({ type: 'speak', item: w }), 'speaking');
  assert.equal(E.skillOf({ type: 'type', item: w }), 'writing');
  assert.equal(E.skillOf({ type: 'choose', dir: 'hear', item: w }), 'listening');
  assert.equal(E.skillOf({ type: 'choose', dir: 'en2he', item: w }), 'vocabulary');
  assert.equal(E.skillOf({ type: 'choose', dir: 'he2en', item: byId.get('abc1.a') }), 'letters');
});

test('migrateV1 keeps finished units, xp, streak and remaps weak words to ids', () => {
  const v2 = E.migrateV1({
    xp: 300, streak: 4, lastDay: '2026-12-01',
    progress: { abc1: [3, 3, 2], abc2: [3, 1] },
    weak: { hello: 2, 'not-in-course': 1 }, settings: { rate: 1 }
  }, UNITS);
  assert.equal(v2.v, 2);
  assert.equal(v2.xp, 300);
  assert.equal(v2.streak, 4);
  assert.deepEqual(v2.progress.abc1, Array(E.lessonCount(UNITS[0])).fill(2));
  assert.equal(v2.progress.abc2, undefined, 'partly done unit restarts');
  assert.deepEqual(v2.weak, { 'greet.hello': 2 });
  assert.equal(v2.settings.rate, 1);
});

test('ranks, stars and streaks', () => {
  assert.equal(E.rankFor(0, RANKS).rank.en, 'Zero');
  assert.equal(E.rankFor(99999, RANKS).rank.en, 'Hero');
  assert.equal(E.starsFor(0), 3);
  assert.equal(E.starsFor(2), 2);
  assert.equal(E.starsFor(5), 1);
  assert.deepEqual(E.updateStreak({ streak: 3, lastDay: '2026-01-01' }, '2026-01-02'), { streak: 4, lastDay: '2026-01-02' });
  assert.deepEqual(E.updateStreak({ streak: 3, lastDay: '2025-12-20' }, '2026-01-02'), { streak: 1, lastDay: '2026-01-02' });
});
