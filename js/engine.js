/*
 * Pure game logic (no DOM): answer checking, lesson generation, ranks, streaks.
 * Works in the browser (window.Z2H_ENGINE) and in Node (module.exports) for tests.
 */
(function (root) {
  const LESSONS_PER_UNIT = 3;
  const LESSON_NAMES = ['לומדים', 'מתרגלים', 'אתגר'];

  // ---------- Text normalisation & comparison ----------

  const CONTRACTIONS = {
    "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are',
    "he's": 'he is', "she's": 'she is', "it's": 'it is', "that's": 'that is',
    "what's": 'what is', "where's": 'where is', "how's": 'how is', "who's": 'who is',
    "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "isn't": 'is not',
    "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not', "won't": 'will not',
    "can't": 'can not', "cannot": 'can not', "couldn't": 'could not', "wouldn't": 'would not',
    "i'd": 'i would', "you'd": 'you would', "we'd": 'we would', "i'll": 'i will',
    "you'll": 'you will', "we'll": 'we will', "it'll": 'it will', "they'll": 'they will',
    "she'll": 'she will', "he'll": 'he will', "i've": 'i have', "let's": 'let us'
  };

  const DIGITS = {
    '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four', '5': 'five',
    '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine', '10': 'ten', '20': 'twenty', '100': 'hundred'
  };

  // Words speech engines commonly return instead of a spoken letter name.
  const LETTER_SOUNDS = {
    a: ['a', 'ay', 'eh'], b: ['b', 'be', 'bee'], c: ['c', 'see', 'sea'], d: ['d', 'dee'],
    e: ['e'], f: ['f', 'eff'], g: ['g', 'gee'], h: ['h', 'age', 'aitch'], i: ['i', 'eye', 'aye'],
    j: ['j', 'jay'], k: ['k', 'kay', 'okay'], l: ['l', 'el', 'elle'], m: ['m', 'em'],
    n: ['n', 'en', 'and'], o: ['o', 'oh', 'owe'], p: ['p', 'pee', 'pea'], q: ['q', 'cue', 'queue'],
    r: ['r', 'are', 'our'], s: ['s', 'es', 'ess'], t: ['t', 'tea', 'tee'], u: ['u', 'you'],
    v: ['v', 'vee'], w: ['w', 'double you'], x: ['x', 'ex'], y: ['y', 'why'], z: ['z', 'zee', 'zed']
  };

  function normalize(s) {
    let t = String(s || '').toLowerCase()
      .replace(/[‘’ʼ`´]/g, "'")
      .replace(/[^a-z0-9' ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    t = t.split(' ').map(w => CONTRACTIONS[w] || DIGITS[w] || w).join(' ');
    return t.replace(/'/g, '').replace(/\s+/g, ' ').trim();
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function similarity(a, b) {
    const x = normalize(a), y = normalize(b);
    const max = Math.max(x.length, y.length);
    return max === 0 ? 1 : 1 - levenshtein(x, y) / max;
  }

  /**
   * Check a typed answer.
   * @returns {'correct'|'typo'|'wrong'} 'typo' = accepted, but the player should see the right spelling.
   */
  function checkTyped(input, target) {
    const a = normalize(input), b = normalize(target);
    if (!a) return 'wrong';
    if (a === b) return 'correct';
    const allowed = b.length <= 3 ? 0 : b.length <= 8 ? 1 : 2;
    return levenshtein(a, b) <= allowed ? 'typo' : 'wrong';
  }

  /**
   * Score speech-recognition alternatives against the target phrase (0..1).
   */
  function speechScore(alternatives, target) {
    const list = (Array.isArray(alternatives) ? alternatives : [alternatives]).filter(Boolean);
    const t = normalize(target);
    let best = 0;
    for (const alt of list) {
      const n = normalize(alt);
      // Single letters: accept the common spellings recognisers return.
      if (t.length === 1 && LETTER_SOUNDS[t]) {
        if (LETTER_SOUNDS[t].includes(n) || n.split(' ').includes(t)) return 1;
      }
      best = Math.max(best, similarity(n, t));
    }
    return best;
  }

  const SPEECH_PASS = 0.75;

  // ---------- Randomness helpers ----------

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pick(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }

  // ---------- Exercise generation ----------

  function distractors(item, pool, field, n, rng) {
    const seen = new Set([item[field]]);
    const out = [];
    for (const other of shuffle(pool, rng)) {
      if (out.length >= n) break;
      if (!seen.has(other[field])) { seen.add(other[field]); out.push(other[field]); }
    }
    return out;
  }

  function choice(item, pool, dir, rng) {
    // dir: 'en2he' (read English, pick Hebrew), 'he2en' (read Hebrew, pick English), 'listen' (hear, pick Hebrew)
    const field = dir === 'he2en' ? 'en' : 'he';
    const options = shuffle([item[field], ...distractors(item, pool, field, 3, rng)], rng);
    return { type: 'choose', dir, item, options, answer: item[field] };
  }

  function tokens(sentence) {
    return sentence.replace(/[?.!,]/g, '').split(/\s+/).filter(Boolean);
  }

  function build(item, pool, rng, listen) {
    const words = tokens(item.en);
    const extra = [];
    const own = new Set(words.map(w => w.toLowerCase()));
    for (const other of shuffle(pool, rng)) {
      for (const w of tokens(other.en)) {
        if (extra.length >= 3) break;
        if (!own.has(w.toLowerCase())) { own.add(w.toLowerCase()); extra.push(w); }
      }
      if (extra.length >= 3) break;
    }
    return { type: 'build', listen: !!listen, item, words, tiles: shuffle([...words, ...extra], rng), answer: item.en };
  }

  function match(items, rng) {
    const pairs = items.slice(0, 5);
    return { type: 'match', pairs, left: shuffle(pairs.map(p => p.en), rng), right: shuffle(pairs.map(p => p.he), rng) };
  }

  /**
   * Build the exercise list for one lesson.
   * @param unit  unit from data
   * @param lessonIndex 0..LESSONS_PER_UNIT-1
   * @param opts  { seed, speech: boolean, pool: extra items for distractors, weak: item.en[] to favour }
   */
  function buildLesson(unit, lessonIndex, opts = {}) {
    const rng = mulberry32(opts.seed != null ? opts.seed : Date.now());
    const speech = opts.speech !== false;
    const pool = unit.items.concat(opts.pool || []);
    const items = unit.items;
    const half = Math.ceil(items.length / 2);
    const ex = [];

    // Lesson 0 teaches the first half, lesson 1 the second half, lesson 2 tests everything.
    const focus = lessonIndex === 0 ? items.slice(0, half)
      : lessonIndex === 1 ? items.slice(half)
      : shuffle(items, rng);
    const all = shuffle(items, rng);

    if (unit.kind === 'letters') {
      if (lessonIndex < 2) focus.forEach(it => ex.push({ type: 'intro', item: it }));
      for (const it of shuffle(focus, rng)) {
        const r = rng();
        if (lessonIndex === 0) ex.push(r < 0.5 ? choice(it, items, 'he2en', rng) : choice(it, items, 'listen', rng));
        else if (lessonIndex === 1) ex.push(r < 0.5 ? { type: 'type', dir: 'listen', item: it, answer: it.en } : choice(it, items, 'en2he', rng));
        else ex.push(r < 0.5 && speech ? { type: 'speak', item: it, answer: it.en } : { type: 'type', dir: 'listen', item: it, answer: it.en });
      }
      if (lessonIndex === 2) ex.splice(0, ex.length, ...ex.slice(0, 12));
      return ex;
    }

    if (lessonIndex < 2) {
      // Teach each new item with an intro card followed by a quick recognition question.
      for (const it of focus) {
        ex.push({ type: 'intro', item: it });
        ex.push(choice(it, pool, rng() < 0.5 ? 'en2he' : 'listen', rng));
      }
      const later = [];
      for (const it of shuffle(focus, rng).slice(0, 4)) {
        if (unit.kind === 'sentences') later.push(build(it, pool, rng, lessonIndex === 1 && rng() < 0.5));
        else later.push(lessonIndex === 0 ? choice(it, pool, 'he2en', rng) : { type: 'type', dir: 'he2en', item: it, answer: it.en });
      }
      if (unit.kind === 'words') later.push(match(shuffle(focus, rng), rng));
      if (speech) later.push({ type: 'speak', item: pick(focus, rng), answer: null });
      ex.push(...shuffle(later, rng));
    } else {
      // Challenge: production-heavy — typing, dictation, building, speaking.
      const sel = all.slice(0, 10);
      sel.forEach((it, i) => {
        const r = i % 5;
        if (r === 0) ex.push({ type: 'type', dir: 'he2en', item: it, answer: it.en });
        else if (r === 1) ex.push({ type: 'type', dir: 'listen', item: it, answer: it.en });
        else if (r === 2) ex.push(speech ? { type: 'speak', item: it, answer: it.en } : { type: 'type', dir: 'he2en', item: it, answer: it.en });
        else if (r === 3) ex.push(unit.kind === 'sentences' ? build(it, pool, rng, true) : choice(it, pool, 'listen', rng));
        else ex.push(unit.kind === 'sentences' ? build(it, pool, rng, false) : choice(it, pool, 'he2en', rng));
      });
      if (unit.kind === 'words') ex.splice(5, 0, match(all.slice(5), rng));
    }
    for (const e of ex) if (e.type === 'speak' && !e.answer) e.answer = e.item.en;
    return ex;
  }

  /** Review lesson built from words the player got wrong across units. */
  function buildReview(items, opts = {}) {
    const rng = mulberry32(opts.seed != null ? opts.seed : Date.now());
    const speech = opts.speech !== false;
    const pool = items.concat(opts.pool || []);
    return shuffle(items, rng).slice(0, 10).map((it, i) => {
      const isSentence = it.en.includes(' ') && it.en.split(' ').length > 2;
      switch (i % 4) {
        case 0: return { type: 'type', dir: 'he2en', item: it, answer: it.en };
        case 1: return isSentence ? build(it, pool, rng, true) : choice(it, pool, 'listen', rng);
        case 2: return speech ? { type: 'speak', item: it, answer: it.en } : choice(it, pool, 'he2en', rng);
        default: return choice(it, pool, 'he2en', rng);
      }
    });
  }

  // ---------- Scoring, ranks & streaks ----------

  function starsFor(mistakes) { return mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1; }

  function xpFor(exerciseCount, mistakes) {
    return Math.max(5, exerciseCount * 2 - mistakes * 2) + (mistakes === 0 ? 10 : 0);
  }

  function rankFor(xp, ranks) {
    let idx = 0;
    ranks.forEach((r, i) => { if (xp >= r.xp) idx = i; });
    const next = ranks[idx + 1] || null;
    const progress = next ? (xp - ranks[idx].xp) / (next.xp - ranks[idx].xp) : 1;
    return { index: idx, rank: ranks[idx], next, progress };
  }

  function dayKey(date) {
    const d = date || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /** Update {streak, lastDay} after finishing a lesson today. */
  function updateStreak(state, today) {
    const t = today || dayKey();
    if (state.lastDay === t) return { streak: state.streak || 1, lastDay: t };
    const y = new Date(t + 'T12:00:00');
    y.setDate(y.getDate() - 1);
    const streak = state.lastDay === dayKey(y) ? (state.streak || 0) + 1 : 1;
    return { streak, lastDay: t };
  }

  /** A lesson is unlocked when the previous lesson (in path order) has at least one star. */
  function isUnlocked(progress, units, unitIdx, lessonIdx) {
    if (unitIdx === 0 && lessonIdx === 0) return true;
    let u = unitIdx, l = lessonIdx - 1;
    if (l < 0) { u -= 1; l = LESSONS_PER_UNIT - 1; }
    return ((progress[units[u].id] || [])[l] || 0) > 0;
  }

  const api = {
    LESSONS_PER_UNIT, LESSON_NAMES, SPEECH_PASS,
    normalize, levenshtein, similarity, checkTyped, speechScore,
    mulberry32, shuffle, buildLesson, buildReview, tokens,
    starsFor, xpFor, rankFor, dayKey, updateStreak, isUnlocked
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Z2H_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
