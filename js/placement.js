/*
 * Placement test logic (no DOM). Adaptive per skill: each skill climbs its levels in order.
 * A level is passed with 2 correct answers and failed with 2 wrong ones (so at most 3 questions
 * per level); the skill stops at the first failed level. "I don't know" counts as wrong.
 * Skills whose prerequisites weren't met are skipped (level 0) so beginners finish quickly.
 * Works in the browser (window.Z2H_PLACEMENT) and in Node (module.exports) for tests.
 */
(function (root) {
  const PASS = 2, FAIL = 2, MAX_QUESTIONS = 80;

  function rngFrom(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  /** The answer plus up to n-1 other distinct values from `pool`, shuffled. */
  function optionsFrom(answer, pool, rng, n = 4) {
    const others = shuffle([...new Set(pool)].filter(x => x !== answer), rng).slice(0, n - 1);
    return shuffle([answer, ...others], rng);
  }

  /** Resolve unit references in the banks to course items (words for "meaning", sentences for "listen"). */
  function resolveSkills(content, units) {
    const byUnit = new Map(units.map(u => [u.id, u]));
    return content.skills.map(s => ({
      ...s,
      levels: s.levels.map(l => {
        if (!l.units) return l;
        const kind = s.mode === 'listen' ? 'sentence' : 'word';
        const words = l.units.flatMap(id => {
          const u = byUnit.get(id);
          if (!u) throw new Error(`placement: unknown unit "${id}"`);
          return u.items.filter(it => it.kind === kind).map(it => ({ en: it.en, he: it.he.replace(/\s*\(\d+\)/g, '') })); // "חמש (5)" would give the answer away
        });
        return { ...l, words };
      })
    }));
  }

  function create(content, units, { seed = Date.now() } = {}) {
    const t = {
      skills: resolveSkills(content, units), rules: content.unlock || [],
      si: 0, level: 0, ok: 0, bad: 0, levels: {}, used: new Set(), count: 0, q: null,
      rng: rngFrom(seed), log: []
    };
    enterSkill(t);
    return t;
  }

  /** Skip skills (and finish) as needed so t.si points at a skill that should be tested, or past the end. */
  function enterSkill(t) {
    while (t.si < t.skills.length) {
      const s = t.skills[t.si];
      const need = s.requires || {};
      if (Object.entries(need).every(([k, v]) => (t.levels[k] || 0) >= v)) break;
      t.levels[s.key] = 0;
      t.log.push({ skill: s.key, skipped: true });
      t.si += 1;
    }
    t.level = 0; t.ok = 0; t.bad = 0; t.q = null;
  }

  function finishSkill(t, level) {
    t.levels[t.skills[t.si].key] = level;
    t.si += 1;
    enterSkill(t);
  }

  const isDone = t => t.si >= t.skills.length;

  function makeQuestion(t) {
    const s = t.skills[t.si], L = s.levels[t.level], rng = t.rng;
    const fresh = (list, keyOf) => {
      const unused = list.filter(x => !t.used.has(s.key + ':' + keyOf(x)));
      const x = pick(unused.length ? unused : list, rng);
      t.used.add(s.key + ':' + keyOf(x));
      return x;
    };
    const base = { skill: s.key, mode: s.mode, level: t.level + 1, type: 'choose', show: null };
    switch (s.mode) {
      case 'letter': {
        if (L.sets) {
          const set = pick(L.sets, rng), answer = fresh(set, x => x);
          return { ...base, audio: answer.toUpperCase(), answer, options: shuffle(set, rng) };
        }
        const answer = fresh(L.pool, x => x);
        return { ...base, audio: answer.toUpperCase(), answer, options: optionsFrom(answer, L.pool, rng) };
      }
      case 'sound': {
        const [word, answer] = fresh(L.words, w => w[0]);
        return { ...base, audio: word, answer, options: optionsFrom(answer, L.options, rng) };
      }
      case 'pick': {
        const set = pick(L.sets, rng), answer = fresh(set, x => x);
        return { ...base, audio: answer, answer, options: shuffle(set, rng) };
      }
      case 'spell': {
        const answer = fresh(L.words, x => x);
        return { ...base, type: 'type', audio: answer, answer };
      }
      case 'meaning':
      case 'listen': {
        const w = fresh(L.words, x => x.en);
        return {
          ...base, audio: w.en, show: s.mode === 'meaning' ? w.en : null, answer: w.he, en: w.en,
          options: optionsFrom(w.he, L.words.map(x => x.he), rng)
        };
      }
      default: throw new Error('placement: unknown mode ' + s.mode);
    }
  }

  /** The current question (stable until answered), or null when the test is over. */
  function current(t) {
    if (isDone(t)) return null;
    if (!t.q) t.q = makeQuestion(t);
    return t.q;
  }

  /** Record the answer to the current question. correct: boolean (false for "I don't know"). */
  function answer(t, correct) {
    const q = current(t);
    if (!q) return;
    t.log.push({ skill: q.skill, level: q.level, answer: q.answer, correct: !!correct });
    t.count += 1;
    t.q = null;
    if (correct) t.ok += 1; else t.bad += 1;
    const levels = t.skills[t.si].levels.length;
    if (t.count >= MAX_QUESTIONS) { // safety net: score what we have and stop
      t.levels[t.skills[t.si].key] = t.level;
      for (const s of t.skills.slice(t.si + 1)) t.levels[s.key] = 0;
      t.si = t.skills.length;
      return;
    }
    if (t.ok >= PASS) {
      t.level += 1; t.ok = 0; t.bad = 0;
      if (t.level >= levels) finishSkill(t, levels);
    } else if (t.bad >= FAIL) {
      finishSkill(t, t.level);
    }
  }

  /** Progress through the test: { skill index, skill count, current skill }. */
  function progress(t) {
    return { index: Math.min(t.si, t.skills.length), total: t.skills.length, skill: t.skills[t.si] || null };
  }

  /**
   * Units the student tests out of: walk the course in order and stop at the first unit
   * whose rule isn't met (or that has no rule), so tested-out units are always a prefix.
   */
  function testedOut(levels, units, rules) {
    const out = [];
    for (const u of units) {
      const rule = rules.find(r => r.units.includes(u.id));
      if (!rule || !Object.entries(rule.need).every(([k, v]) => (levels[k] || 0) >= v)) break;
      out.push(u.id);
    }
    return out;
  }

  /** The saved result: levels per skill, their maxima, and the units tested out. */
  function result(t, units, now = Date.now()) {
    const max = Object.fromEntries(t.skills.map(s => [s.key, s.levels.length]));
    return { v: 1, at: now, levels: { ...t.levels }, max, questions: t.count, testedOut: testedOut(t.levels, units, t.rules) };
  }

  const api = { PASS, FAIL, MAX_QUESTIONS, resolveSkills, create, current, answer, isDone, progress, testedOut, result, optionsFrom };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Z2H_PLACEMENT = api;
})(typeof window !== 'undefined' ? window : globalThis);
