// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');
const { UNITS, RANKS } = require('../js/data.js');

test('normalize handles case, punctuation, contractions and digits', () => {
  assert.equal(E.normalize('  Hello, World! '), 'hello world');
  assert.equal(E.normalize("I don’t eat meat."), 'i do not eat meat');
  assert.equal(E.normalize("I'm happy"), 'i am happy');
  assert.equal(E.normalize('2'), 'two');
});

test('checkTyped accepts exact, tolerates small typos, rejects wrong', () => {
  assert.equal(E.checkTyped('Thank you', 'thank you'), 'correct');
  assert.equal(E.checkTyped('I do not eat meat', "I don't eat meat"), 'correct');
  assert.equal(E.checkTyped('elephnt', 'elephant'), 'typo');
  assert.equal(E.checkTyped('cat', 'cut'), 'wrong', 'short words need exact spelling');
  assert.equal(E.checkTyped('dog', 'cat'), 'wrong');
  assert.equal(E.checkTyped('', 'cat'), 'wrong');
  assert.equal(E.checkTyped('שלום', 'hello'), 'wrong');
});

test('speechScore passes close transcripts and letter names', () => {
  assert.ok(E.speechScore(['what is your name'], 'What is your name?') >= E.SPEECH_PASS);
  assert.ok(E.speechScore(["what's your name"], 'What is your name?') >= E.SPEECH_PASS);
  assert.ok(E.speechScore(['bee'], 'B') >= E.SPEECH_PASS);
  assert.ok(E.speechScore(['why'], 'Y') >= E.SPEECH_PASS);
  assert.ok(E.speechScore(['banana'], 'I like apples') < E.SPEECH_PASS);
});

test('data is well formed', () => {
  const ids = new Set();
  for (const u of UNITS) {
    assert.ok(!ids.has(u.id), 'duplicate unit id ' + u.id);
    ids.add(u.id);
    assert.ok(['letters', 'words', 'sentences'].includes(u.kind));
    assert.ok(u.items.length >= 8, u.id + ' needs at least 8 items');
    const ens = new Set(), hes = new Set();
    for (const it of u.items) {
      assert.ok(it.en && it.he, 'item missing text in ' + u.id);
      assert.ok(!ens.has(it.en) && !hes.has(it.he), 'duplicate item in ' + u.id + ': ' + it.en);
      ens.add(it.en); hes.add(it.he);
    }
  }
  for (let i = 1; i < RANKS.length; i++) assert.ok(RANKS[i].xp > RANKS[i - 1].xp);
});

test('every lesson of every unit generates valid exercises', () => {
  for (const unit of UNITS) {
    const pool = UNITS.filter(u => u !== unit && u.kind === unit.kind).flatMap(u => u.items);
    for (let li = 0; li < E.LESSONS_PER_UNIT; li++) {
      for (const speech of [true, false]) {
        const ex = E.buildLesson(unit, li, { seed: 42 + li, speech, pool });
        assert.ok(ex.length >= 8, `${unit.id}/${li} too short (${ex.length})`);
        for (const e of ex) {
          if (!speech) assert.notEqual(e.type, 'speak', 'no speaking when disabled');
          if (e.type === 'choose') {
            assert.equal(e.options.length, 4, `${unit.id}/${li} choose needs 4 options`);
            assert.equal(new Set(e.options).size, 4);
            assert.ok(e.options.includes(e.answer));
          }
          if (e.type === 'build') {
            assert.equal(E.normalize(e.words.join(' ')), E.normalize(e.answer));
            for (const w of e.words) assert.ok(e.tiles.includes(w));
          }
          if (e.type === 'match') {
            assert.equal(e.left.length, e.right.length);
            assert.ok(e.left.length >= 3);
          }
          if (e.type === 'speak' || e.type === 'type') assert.ok(e.answer);
        }
      }
    }
  }
});

test('lessons 1 and 2 introduce every item of a unit', () => {
  for (const unit of UNITS) {
    const seen = new Set();
    for (const li of [0, 1]) {
      E.buildLesson(unit, li, { seed: 1 }).filter(e => e.type === 'intro').forEach(e => seen.add(e.item.en));
    }
    assert.equal(seen.size, unit.items.length, unit.id);
  }
});

test('unlock order follows the path', () => {
  const progress = {};
  assert.ok(E.isUnlocked(progress, UNITS, 0, 0));
  assert.ok(!E.isUnlocked(progress, UNITS, 0, 1));
  progress[UNITS[0].id] = [1, 2, 3];
  assert.ok(E.isUnlocked(progress, UNITS, 1, 0));
  assert.ok(!E.isUnlocked(progress, UNITS, 1, 1));
});

test('ranks, stars and streaks', () => {
  assert.equal(E.rankFor(0, RANKS).rank.en, 'Zero');
  assert.equal(E.rankFor(99999, RANKS).rank.en, 'Hero');
  assert.equal(E.starsFor(0), 3);
  assert.equal(E.starsFor(2), 2);
  assert.equal(E.starsFor(5), 1);
  assert.deepEqual(E.updateStreak({ streak: 3, lastDay: '2026-01-01' }, '2026-01-02'), { streak: 4, lastDay: '2026-01-02' });
  assert.deepEqual(E.updateStreak({ streak: 3, lastDay: '2026-01-02' }, '2026-01-02'), { streak: 3, lastDay: '2026-01-02' });
  assert.deepEqual(E.updateStreak({ streak: 3, lastDay: '2025-12-20' }, '2026-01-02'), { streak: 1, lastDay: '2026-01-02' });
});
