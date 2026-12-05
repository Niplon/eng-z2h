/*
 * Pure game logic (no DOM): content loading, answer checking, lesson generation,
 * per-item learning state, ranks, streaks and save-file migration.
 * Works in the browser (window.Z2H_ENGINE) and in Node (module.exports) for tests.
 */
(function (root) {
  const NEW_PER_LESSON = 4;   // new items introduced per "learn" lesson
  const MAX_STEPS = 12;       // hard cap on steps per lesson (learning-difficulty friendly)
  const MAX_BOX = 5;          // Leitner boxes for spaced repetition (Phase 3 schedules them)
  const KNOWN_BOX = 2;        // an item counts as "known" from this box up
  const SPEECH_PASS = 0.75;

  // ---------- Content ----------

  /** Join course.json and items.json into units whose `items` are item objects. */
  function resolveCourse(course, itemsDoc) {
    const byId = new Map(itemsDoc.items.map(it => [it.id, it]));
    const units = course.units.map(u => ({
      ...u,
      items: u.items.map(id => {
        const it = byId.get(id);
        if (!it) throw new Error(`Unknown item id "${id}" in unit "${u.id}"`);
        return it;
      })
    }));
    return { units, ranks: course.ranks, byId };
  }

  /** Split n items into nearly-equal chunks of at most NEW_PER_LESSON. */
  function chunkSizes(n) {
    const k = Math.max(1, Math.ceil(n / NEW_PER_LESSON));
    return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
  }

  /** Number of lessons in a unit: one "learn" lesson per chunk + a final challenge. */
  function lessonCount(unit) { return chunkSizes(unit.items.length).length + 1; }
  function isChallenge(unit, li) { return li === lessonCount(unit) - 1; }

  function lessonName(unit, li) {
    if (isChallenge(unit, li)) return 'אתגר';
    return 'לומדים ' + (li + 1);
  }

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

  /** Score speech-recognition alternatives against the target phrase (0..1). */
  function speechScore(alternatives, target) {
    const list = (Array.isArray(alternatives) ? alternatives : [alternatives]).filter(Boolean);
    const t = normalize(target);
    let best = 0;
    for (const alt of list) {
      const n = normalize(alt);
      if (t.length === 1 && LETTER_SOUNDS[t]) {
        if (LETTER_SOUNDS[t].includes(n) || n.split(' ').includes(t)) return 1;
      }
      best = Math.max(best, similarity(n, t));
    }
    return best;
  }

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

  // ---------- Exercise builders ----------

  function distractors(item, pool, field, n, rng) {
    const seen = new Set([item[field]]);
    const out = [];
    for (const other of shuffle(pool, rng)) {
      if (out.length >= n) break;
      if (!seen.has(other[field])) { seen.add(other[field]); out.push(other[field]); }
    }
    return out;
  }

  /**
   * Multiple choice.
   * dir: 'en2he' read English → pick Hebrew · 'listen' hear English → pick Hebrew
   *      'he2en' read Hebrew → pick English · 'hear' hear English → pick English (English only)
   */
  function choice(item, pool, dir, rng) {
    const field = dir === 'he2en' || dir === 'hear' ? 'en' : 'he';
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
    const pairs = items.slice(0, 4);
    return { type: 'match', pairs, left: shuffle(pairs.map(p => p.en), rng), right: shuffle(pairs.map(p => p.he), rng) };
  }

  const typeEx = (item, dir) => ({ type: 'type', dir, item, answer: item.en });
  const speakEx = item => ({ type: 'speak', item, answer: item.en });

  // ----- Phonics exercises -----
  // A bare sound can't be spoken reliably by text-to-speech, so a sound item is heard through its
  // keyword ("sun" for s) and shown with the keyword's picture.
  const audioOf = it => (it && (it.key || it.en)) || '';
  const partsOf = it => it.parts || it.en.split('');

  /** Hear the keyword → pick the letter(s) it starts with. */
  // Two letters that make the same sound (c/k) can't both be options.
  // Decoys also differ from each other, so a question never has two answers that sound alike.
  function otherSounds(it, pool) {
    const seen = new Set([it.say]);
    return pool.filter(o => o.kind === 'sound' && o.en !== it.en && !seen.has(o.say) && seen.add(o.say));
  }
  function soundChoice(it, pool, rng) {
    const others = otherSounds(it, shuffle(pool, rng)).map(o => o.en);
    const options = shuffle([it.en, ...[...new Set(others)].slice(0, 3)], rng);
    return { type: 'choose', dir: 'sound', item: it, options, answer: it.en };
  }
  /** See a letter → pick the picture whose word starts with that sound. */
  function soundPic(it, pool, rng) {
    const others = otherSounds(it, shuffle(pool, rng).filter(o => o.pic && o.pic !== it.pic && !o.at)).map(o => o.pic);
    return { type: 'choose', dir: 'soundpic', item: it, options: shuffle([it.pic, ...[...new Set(others)].slice(0, 3)], rng), answer: it.pic };
  }
  /** Read a word → pick its picture. */
  function picChoice(it, pool, rng) {
    const others = shuffle(pool.filter(o => o.kind === 'word' && o.pic && o.pic !== it.pic), rng).map(o => o.pic);
    return { type: 'choose', dir: 'pic', item: it, options: shuffle([it.pic, ...[...new Set(others)].slice(0, 3)], rng), answer: it.pic };
  }
  /** Hear a word → pick how it's written, among words spelled like it (cat / cot / cut). */
  function hearSimilar(it, pool, rng) {
    const cands = [...new Set(pool.filter(o => o.kind === 'word' && o.en !== it.en).map(o => o.en))]
      .map(w => [w, levenshtein(w.toLowerCase(), it.en.toLowerCase()) + rng() * 0.5])
      .sort((a, b) => a[1] - b[1]).slice(0, 3).map(x => x[0]);
    return { type: 'choose', dir: 'hear', item: it, options: shuffle([it.en, ...cands], rng), answer: it.en };
  }
  /** Hear a word → build it from letter tiles (digraphs such as sh stay one tile), plus 2 decoys. */
  function tilesEx(it, pool, rng) {
    const parts = partsOf(it);
    const own = new Set(parts);
    const decoys = [];
    for (const o of shuffle(pool.filter(o => o.kind === 'word' || o.kind === 'sound'), rng)) {
      for (const g of partsOf(o)) if (decoys.length < 2 && !own.has(g) && !decoys.includes(g)) decoys.push(g);
      if (decoys.length >= 2) break;
    }
    return { type: 'tiles', item: it, parts, tiles: shuffle([...parts, ...decoys], rng), answer: it.en };
  }

  function buildPhonics(unit, li, opts, rng, pool) {
    const speech = opts.speech !== false;
    const items = unit.items;
    const check = it => it.kind === 'sound' ? soundChoice(it, pool, rng) : it.pic ? picChoice(it, pool, rng) : hearSimilar(it, pool, rng);
    const ex = [];
    if (!isChallenge(unit, li)) {
      const sizes = chunkSizes(items.length);
      const start = sizes.slice(0, li).reduce((a, b) => a + b, 0);
      const focus = items.slice(start, start + sizes[li]);
      const seenBefore = items.slice(0, start);
      if (li === 0 && unit.tip) ex.push({ type: 'tip', tip: unit.tip, unit: { title: unit.title, icon: unit.icon } });
      for (const it of focus) ex.push({ type: 'intro', item: it }, check(it));
      const practice = shuffle(focus, rng).concat(shuffle(seenBefore, rng)).slice(0, 3).map((it, i) =>
        it.kind === 'sound' ? (i % 2 ? soundChoice(it, pool, rng) : soundPic(it, pool, rng))
          : [tilesEx, (x) => typeEx(x, 'listen'), hearSimilar][i % 3](it, pool, rng));
      const sayable = focus.filter(it => it.kind === 'word');
      if (speech && sayable.length) practice.push(speakEx(pick(sayable, rng)));
      ex.push(...shuffle(practice, rng));
    } else {
      shuffle(items, rng).slice(0, 10).forEach((it, i) => {
        const r = i % 5;
        if (it.kind === 'sound') ex.push(r % 2 ? soundChoice(it, pool, rng) : soundPic(it, pool, rng));
        else if (r === 0) ex.push(tilesEx(it, pool, rng));
        else if (r === 1) ex.push(typeEx(it, 'listen'));
        else if (r === 2) ex.push(it.pic ? picChoice(it, pool, rng) : hearSimilar(it, pool, rng));
        else if (r === 3) ex.push(hearSimilar(it, pool, rng));
        else ex.push(speech ? speakEx(it) : tilesEx(it, pool, rng));
      });
    }
    return capSteps(ex);
  }

  /**
   * Translation-free version of an exercise list (D5: translation is an option).
   * Hebrew stays on intro cards and tips (explanation); practice becomes English only.
   */
  const ENGLISH_ONLY_DIRS = ['hear', 'sound', 'soundpic', 'pic'];
  function englishOnly(list, pool, rng) {
    const out = [];
    for (const ex of list) {
      if (ex.type === 'choose' && !ENGLISH_ONLY_DIRS.includes(ex.dir)) out.push(choice(ex.item, pool, 'hear', rng));
      else if (ex.type === 'type' && ex.dir === 'he2en') out.push(typeEx(ex.item, 'listen'));
      else if (ex.type === 'build' && !ex.listen) out.push({ ...ex, listen: true });
      else if (ex.type === 'match') continue;
      else out.push(ex);
    }
    return out;
  }

  /**
   * Build the steps of one lesson.
   * @param unit resolved unit (items are objects)
   * @param li   lesson index, 0..lessonCount(unit)-1 (the last one is the challenge)
   * @param opts { seed, speech: boolean, translation: boolean, pool: extra items for distractors }
   */
  function buildLesson(unit, li, opts = {}) {
    const rng = mulberry32(opts.seed != null ? opts.seed : Date.now());
    const speech = opts.speech !== false;
    const pool = unit.items.concat(opts.pool || []);
    const items = unit.items;
    const letters = unit.kind === 'letters';
    // Phonics practice is already English-only (sounds, pictures, tiles), so translation doesn't change it.
    if (unit.kind === 'phonics') return buildPhonics(unit, li, opts, rng, pool);
    let ex = [];

    if (!isChallenge(unit, li)) {
      const sizes = chunkSizes(items.length);
      const start = sizes.slice(0, li).reduce((a, b) => a + b, 0);
      const focus = items.slice(start, start + sizes[li]);
      const seenBefore = items.slice(0, start);

      // The unit's grammar tip opens its first lesson, so explanations are part of the flow.
      if (li === 0 && unit.tip) ex.push({ type: 'tip', tip: unit.tip, unit: { title: unit.title, icon: unit.icon } });

      // Teach: intro card + quick recognition check for each new item.
      for (const it of focus) {
        ex.push({ type: 'intro', item: it });
        ex.push(letters ? choice(it, items, rng() < 0.5 ? 'he2en' : 'listen', rng)
          : choice(it, pool, rng() < 0.5 ? 'en2he' : 'listen', rng));
      }

      // Practice: new items first, a little spiral review of earlier ones.
      const practiceItems = shuffle(focus, rng).concat(shuffle(seenBefore, rng)).slice(0, 3);
      const practice = practiceItems.map((it, i) => {
        if (letters) return typeEx(it, 'listen');
        if (unit.kind === 'sentences') return build(it, pool, rng, i % 2 === 1);
        return i === 0 ? choice(it, pool, 'he2en', rng) : typeEx(it, i % 2 ? 'he2en' : 'listen');
      });
      if (unit.kind === 'words' && focus.length + seenBefore.length >= 4) {
        practice[practice.length - 1] = match(shuffle(focus.concat(seenBefore), rng), rng);
      }
      if (speech) practice.push(speakEx(pick(focus, rng)));
      ex.push(...shuffle(practice, rng));
    } else {
      // Challenge: production-heavy — typing, dictation, building, speaking.
      shuffle(items, rng).slice(0, 10).forEach((it, i) => {
        const r = i % 5;
        if (letters) ex.push(r % 2 === 0 ? typeEx(it, 'listen') : speech ? speakEx(it) : choice(it, items, 'hear', rng));
        else if (r === 0) ex.push(typeEx(it, 'he2en'));
        else if (r === 1) ex.push(typeEx(it, 'listen'));
        else if (r === 2) ex.push(speech ? speakEx(it) : typeEx(it, 'he2en'));
        else if (r === 3) ex.push(unit.kind === 'sentences' ? build(it, pool, rng, true) : choice(it, pool, 'listen', rng));
        else ex.push(unit.kind === 'sentences' ? build(it, pool, rng, false) : choice(it, pool, 'he2en', rng));
      });
    }

    if (opts.translation === false) ex = englishOnly(ex, pool, rng);
    return capSteps(ex);
  }

  /** Keep at most MAX_STEPS steps (tip card not counted). Never drop an intro whose check survives. */
  function capSteps(ex) {
    const counted = ex.filter(e => e.type !== 'tip').length;
    let extra = counted - MAX_STEPS;
    if (extra <= 0) return ex;
    const out = ex.slice();
    for (let i = out.length - 1; i >= 0 && extra > 0; i--) {
      if (!['tip', 'intro'].includes(out[i].type) && !(out[i - 1] && out[i - 1].type === 'intro')) { out.splice(i, 1); extra--; }
    }
    return out;
  }

  /** Review lesson built from items the player got wrong across units. */
  function buildReview(items, opts = {}) {
    const rng = mulberry32(opts.seed != null ? opts.seed : Date.now());
    const speech = opts.speech !== false;
    const pool = items.concat(opts.pool || []);
    let ex = shuffle(items, rng).slice(0, 10).map((it, i) => {
      if (it.kind === 'sound') return i % 2 ? soundChoice(it, pool, rng) : soundPic(it, pool, rng);
      if (it.parts && i % 4 === 1) return tilesEx(it, pool, rng);
      const isSentence = it.kind === 'sentence';
      switch (i % 4) {
        case 0: return typeEx(it, it.kind === 'letter' ? 'listen' : 'he2en');
        case 1: return isSentence ? build(it, pool, rng, true) : choice(it, pool, 'listen', rng);
        case 2: return speech ? speakEx(it) : choice(it, pool, 'hear', rng);
        default: return choice(it, pool, 'he2en', rng);
      }
    });
    if (opts.translation === false) ex = englishOnly(ex, pool, rng);
    return ex;
  }

  // ---------- Skills & per-item learning state ----------

  /** Which framework skill an exercise practises. */
  function skillOf(ex) {
    if (ex.item && (ex.item.kind === 'letter' || ex.item.kind === 'sound')) return 'letters';
    if (ex.type === 'tiles') return 'writing';
    if (ex.type === 'choose' && ex.dir === 'pic') return 'reading';
    if (ex.type === 'speak') return 'speaking';
    if (ex.type === 'type') return 'writing';
    if (ex.type === 'build') return ex.listen ? 'listening' : 'reading';
    if (ex.type === 'choose') return ex.dir === 'listen' || ex.dir === 'hear' ? 'listening' : 'vocabulary';
    return 'vocabulary';
  }

  /**
   * Update one item's learning state after an answer.
   * result: 'correct' | 'typo' | 'wrong' | 'soft' (practised without scoring, e.g. a speaking attempt)
   */
  function updateItemState(st, result, now) {
    const s = { box: 0, seen: 0, correct: 0, wrong: 0, last: 0, ...(st || {}) };
    s.seen += 1;
    s.last = now || Date.now();
    if (result === 'correct' || result === 'typo') { s.correct += 1; s.box = Math.min(MAX_BOX, s.box + 1); }
    else if (result === 'wrong') { s.wrong += 1; s.box = 1; }
    else if (s.box === 0) s.box = 1;
    return s;
  }

  function isKnown(st) { return !!st && st.box >= KNOWN_BOX; }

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
  /** testedOut: ids of units the student placed out of (placement test); they count as done. */
  function isUnlocked(progress, units, ui, li, testedOut = []) {
    if (ui === 0 && li === 0) return true;
    if (testedOut.includes(units[ui].id)) return true;
    let u = ui, l = li - 1;
    if (l < 0) { u -= 1; l = lessonCount(units[u]) - 1; }
    return testedOut.includes(units[u].id) || ((progress[units[u].id] || [])[l] || 0) > 0;
  }

  // ---------- Save-file migration ----------

  /**
   * Convert a v1 save (3 lessons per unit, weak words keyed by English text) to v2.
   * Units whose v1 challenge was passed stay complete; partly done units restart
   * (their lessons were re-cut into shorter ones). XP and streak are kept.
   */
  function migrateV1(old, units) {
    const idByEn = new Map();
    units.forEach(u => u.items.forEach(it => idByEn.set(it.en, it.id)));
    const progress = {};
    for (const u of units) {
      const arr = (old.progress || {})[u.id];
      if (arr && arr[2]) progress[u.id] = Array(lessonCount(u)).fill(arr[2]);
    }
    const weak = {};
    for (const [en, n] of Object.entries(old.weak || {})) if (idByEn.has(en)) weak[idByEn.get(en)] = n;
    return {
      v: 2, xp: old.xp || 0, streak: old.streak || 0, lastDay: old.lastDay || null, progress, weak, items: {}, skills: {},
      settings: { ...(old.settings || {}) }
    };
  }

  /**
   * The phonics units were added among the existing units (R2). A student who had already reached a later
   * unit keeps their place: phonics units before the furthest unit they've played count as done for them.
   * Phonics units further on are new material they go through.
   */
  function legacyPhonicsSkips(progress, units) {
    let furthest = -1;
    units.forEach((u, i) => { if (u.kind !== 'phonics' && (progress[u.id] || []).some(Boolean)) furthest = i; });
    return units.slice(0, Math.max(0, furthest))
      .filter(u => u.kind === 'phonics' && !(progress[u.id] || []).some(Boolean)).map(u => u.id);
  }

  const api = {
    NEW_PER_LESSON, MAX_STEPS, SPEECH_PASS, KNOWN_BOX,
    resolveCourse, chunkSizes, lessonCount, isChallenge, lessonName,
    normalize, levenshtein, similarity, checkTyped, speechScore,
    mulberry32, shuffle, buildLesson, buildReview, englishOnly, tokens,
    skillOf, updateItemState, isKnown,
    starsFor, xpFor, rankFor, dayKey, updateStreak, isUnlocked, migrateV1,
    audioOf, partsOf, legacyPhonicsSkips, ENGLISH_ONLY_DIRS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Z2H_ENGINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
