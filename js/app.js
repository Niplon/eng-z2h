/* UI layer: rendering, audio (English + Hebrew text-to-speech), microphone, persistence. */
(function () {
  'use strict';
  const E = window.Z2H_ENGINE;
  const P = window.Z2H_PLACEMENT;
  const app = document.getElementById('app');
  const STORE_KEY = 'z2h-state-v2';
  const OLD_STORE_KEY = 'z2h-state-v1';
  const MAX_HEARTS = 5;

  let UNITS = [], RANKS = [], BY_ID = new Map(), PLACEMENT = null;

  // ---------- DOM helper ----------

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return el;
  }
  const en = (text, cls) => h('span', { class: 'en' + (cls ? ' ' + cls : ''), lang: 'en' }, text);

  function toast(msg, ms = 6000) {
    const t = h('div', { class: 'toast', role: 'status', onclick: () => t.remove() }, msg);
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  // ---------- Persistence ----------

  const DEFAULT_SETTINGS = {
    speech: true,        // speaking exercises
    sound: true,         // game sound effects
    rate: 0.85,          // English speech rate
    readAloud: false,    // read Hebrew instructions aloud automatically (D4)
    showSay: true,       // Hebrew-letter pronunciation aid (D5)
    translation: true,   // include translation exercises (D5)
    hearts: false,       // hearts / lesson failure (off by default: fluency before accuracy)
    fontScale: 1,        // 1 | 1.15 | 1.3
    readable: false,     // extra letter/word/line spacing
    fewerChoices: false  // 3 options instead of 4 (teacher accommodation)
  };
  // Settings a teacher may lock for a student (students.accommodations).
  const ACCOMMODATION_KEYS = ['readAloud', 'showSay', 'translation', 'hearts', 'speech', 'fewerChoices', 'readable', 'fontScale'];

  const CLOUD = window.Z2H_CLOUD || { enabled: false, profile: () => null };

  const defaultState = () => ({
    v: 2, xp: 0, progress: {}, streak: 0, lastDay: null, weak: {}, items: {}, skills: {}, testOut: [],
    settings: { ...DEFAULT_SETTINGS }
  });

  /** Each signed-in student has their own save on the device; guests share the plain key. */
  const storeKey = () => { const p = CLOUD.profile(); return p ? `${STORE_KEY}:${p.id}` : STORE_KEY; };

  function normalizeState(s) {
    const st = { ...defaultState(), ...s, settings: { ...DEFAULT_SETTINGS, ...(s.settings || {}) } };
    // Students who were already past the ABCs when the phonics units arrived keep their place.
    if (!st.phonicsChecked && UNITS.length) {
      st.testOut = [...new Set([...(st.testOut || []), ...E.legacyPhonicsSkips(st.progress || {}, UNITS)])];
      st.phonicsChecked = true;
    }
    return st;
  }

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(storeKey()));
      if (s && s.v === 2) return normalizeState(s);
      if (!CLOUD.profile()) {
        const old = JSON.parse(localStorage.getItem(OLD_STORE_KEY));
        if (old && typeof old === 'object') return normalizeState(E.migrateV1(old, UNITS));
      }
    } catch (e) { /* corrupted storage -> start fresh */ }
    return defaultState();
  }
  let state = null;

  /** Summary columns the teacher's roster reads without downloading every save. */
  const summary = () => ({
    xp: state.xp, streak: state.streak || 0, words_known: wordsKnown(),
    lessons_done: Object.values(state.progress).reduce((n, a) => n + a.filter(Boolean).length, 0)
  });

  function save(opts = {}) {
    state.savedAt = Date.now();
    try { localStorage.setItem(storeKey(), JSON.stringify(state)); } catch (e) { /* private mode */ }
    if (CLOUD.profile()) CLOUD.pushState(state, summary(), opts.now);
  }

  /** Effective settings: the student's choices, overridden by teacher accommodations. */
  function opt() {
    const p = CLOUD.profile();
    const acc = (p && p.accommodations) || {};
    const forced = {};
    for (const k of ACCOMMODATION_KEYS) if (acc[k] !== undefined && acc[k] !== null) forced[k] = acc[k];
    return { ...state.settings, ...forced };
  }
  const isLocked = k => { const p = CLOUD.profile(); return !!(p && p.accommodations && p.accommodations[k] != null); };

  function applyDisplay() {
    document.documentElement.style.fontSize = (16 * opt().fontScale) + 'px';
    document.body.classList.toggle('readable', !!opt().readable);
  }

  /** Units the student placed out of in the placement test (they count as done). */
  const testedOut = () => [...((state.placement && state.placement.testedOut) || []), ...(state.testOut || [])];
  const wordsKnown = () => Object.entries(state.items).filter(([id, s]) => E.isKnown(s) && BY_ID.has(id)).length;

  // ---------- Audio: text to speech (English + Hebrew) ----------

  const synth = window.speechSynthesis;
  let enVoice = null, heVoice = null, voicesLoaded = false, heWarned = false;
  function pickVoices() {
    if (!synth) return;
    const all = synth.getVoices();
    if (all.length) voicesLoaded = true;
    const ens = all.filter(v => /^en[-_]/i.test(v.lang));
    enVoice = ens.find(v => /en[-_]US/i.test(v.lang) && /google|natural|samantha|aria|jenny/i.test(v.name))
      || ens.find(v => /en[-_]US/i.test(v.lang)) || ens[0] || null;
    heVoice = all.find(v => /^(he|iw)([-_]|$)/i.test(v.lang)) || null;
  }
  if (synth) { pickVoices(); synth.onvoiceschanged = pickVoices; }

  function utter({ text, lang, slow }) {
    const u = new SpeechSynthesisUtterance(text);
    if (lang === 'he') {
      u.lang = 'he-IL';
      if (heVoice) u.voice = heVoice;
      u.rate = 1;
    } else {
      u.lang = 'en-US';
      if (enVoice) u.voice = enVoice;
      u.rate = slow ? 0.55 : opt().rate;
    }
    return u;
  }

  /** Play a sequence of utterances, interrupting whatever is playing. */
  function play(parts) {
    if (!synth) return;
    synth.cancel();
    for (const p of parts) if (p && p.text) {
      if (p.lang === 'he') warnIfNoHebrewVoice();
      synth.speak(utter(p));
    }
  }
  const speak = (text, slow) => play([{ text, slow }]);
  const speakHe = text => play([{ text, lang: 'he' }]);

  function warnIfNoHebrewVoice() {
    if (heWarned || !voicesLoaded || heVoice) return;
    heWarned = true;
    toast('לא נמצא במכשיר קול עברי להקראה. באנדרואיד: הגדרות ← שפה וקלט ← המרת טקסט לדיבור ← הורידו עברית. באייפון: הגדרות ← נגישות ← תוכן מוקרא ← קולות ← עברית.', 12000);
  }

  const speakerBtn = (text, opts = {}) => h('button', {
    class: 'speaker' + (opts.big ? ' big' : '') + (opts.slow ? ' slow' : ''),
    'aria-label': opts.slow ? 'השמע לאט' : 'השמע',
    onclick: (e) => { e.preventDefault(); speak(text, opts.slow); }
  }, opts.slow ? '🐢' : '🔊');

  /** Small button that reads Hebrew text aloud. */
  const heSpeaker = text => h('button', {
    class: 'he-speaker', 'aria-label': 'הקראה בעברית',
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); speakHe(text); }
  }, '🔈');

  // ---------- Sound effects (WebAudio beeps, no files needed) ----------

  let actx = null;
  function sfx(kind) {
    if (!opt().sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const notes = kind === 'ok' ? [660, 880] : kind === 'win' ? [523, 659, 784, 1047] : [220, 180];
      notes.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = kind === 'bad' ? 'triangle' : 'sine';
        o.frequency.value = f;
        const t = actx.currentTime + i * 0.1;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(g).connect(actx.destination);
        o.start(t); o.stop(t + 0.2);
      });
    } catch (e) { /* audio not available */ }
  }

  // ---------- Microphone ----------

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  const speechAvailable = () => opt().speech && (!!Recognition || canRecord());

  // ---------- Home screen ----------

  function renderHome() {
    if (synth) synth.cancel();
    const r = E.rankFor(state.xp, RANKS);
    const weakCount = Object.keys(state.weak).filter(id => BY_ID.has(id)).length;
    const total = UNITS.reduce((n, u) => n + E.lessonCount(u), 0);
    const completed = UNITS.reduce((n, u) => n + (state.progress[u.id] || []).filter(Boolean).length, 0);
    const known = wordsKnown();

    const top = h('div', { class: 'topbar' },
      h('div', { class: 'row' },
        h('div', { class: 'rank' },
          h('span', { class: 'badge' }, r.rank.icon),
          h('div', null,
            h('div', { class: 'name' }, r.rank.title, ' · ', en(r.rank.en)),
            h('div', { class: 'sub' }, r.next ? `עוד ${r.next.xp - state.xp} XP לדרגת "${r.next.title}"` : 'הגעתם לפסגה! 🏆'))),
        h('div', { class: 'stats' },
          h('span', { title: 'רצף ימים' }, '🔥 ', state.streak || 0),
          h('span', { title: 'מילים שאתם יודעים' }, '📚 ', known),
          h('span', { title: 'נקודות ניסיון' }, '⭐ ', state.xp))),
      h('div', { class: 'xpbar' }, h('div', { style: `width:${Math.round(r.progress * 100)}%` })),
      accountChip());

    const home = h('div', { class: 'home' });
    const next = findNextLesson();
    const offerPlacement = PLACEMENT && !state.placement && completed === 0;
    if (offerPlacement) {
      const text = 'בערך 10 דקות. נבדוק מה אתם כבר יודעים, ותוכלו לדלג על מה שקל לכם. אין ציון, ומותר לא לדעת.';
      home.appendChild(h('div', { class: 'hero-card placement-card' },
        h('div', { style: 'font-size:2.4rem' }, '🧭'),
        h('div', { style: 'flex:1' }, h('h2', null, 'מבחן מיקום ', heSpeaker('מבחן מיקום. ' + text)), h('p', null, text),
          h('div', { class: 'row-btns' },
            h('button', { class: 'btn', onclick: renderPlacementIntro }, 'למבחן'),
            h('button', { class: 'btn ghost', onclick: () => { state.placement = { v: 1, skipped: true, at: Date.now(), testedOut: [] }; save(); renderHome(); } }, 'להתחיל מההתחלה')))));
    }
    const welcome = completed === 0 ? 'ברוכים הבאים! מתחילים מאפס' : `השלמתם ${completed} מתוך ${total} שיעורים`;
    const sub = 'קוראים, מקשיבים, מקלידים ומדברים — עד שהופכים לגיבורי אנגלית.';
    home.appendChild(h('div', { class: 'hero-card' },
      h('div', { style: 'font-size:2.4rem' }, completed === 0 ? '👋' : '💪'),
      h('div', { style: 'flex:1' }, h('h2', null, welcome, ' ', heSpeaker(welcome + '. ' + sub)), h('p', null, sub)),
      next && !offerPlacement && h('button', { class: 'btn', onclick: () => startLesson(next.u, next.l) }, completed === 0 ? 'יאללה!' : 'המשך')));

    if (weakCount >= 3) {
      home.appendChild(h('div', { class: 'hero-card' },
        h('div', { style: 'font-size:2.2rem' }, '🧠'),
        h('div', { style: 'flex:1' }, h('h2', null, 'חזרה על טעויות'), h('p', null, `${weakCount} מילים ומשפטים שכדאי לחזק`)),
        h('button', { class: 'btn ok', onclick: startReview }, 'חזרה')));
    }

    home.appendChild(renderProgressCard(known));

    UNITS.forEach((unit, ui) => {
      const stars = state.progress[unit.id] || [];
      const unitOpen = E.isUnlocked(state.progress, UNITS, ui, 0, testedOut());
      const tip = h('div', { class: 'tip hidden' }, '💡 ', unit.tip.he, ' ', heSpeaker(unit.tip.he));
      const nodes = [];
      for (let li = 0; li < E.lessonCount(unit); li++) {
        const open = E.isUnlocked(state.progress, UNITS, ui, li, testedOut());
        const s = stars[li] || 0;
        const isCurrent = next && next.u === ui && next.l === li;
        const challenge = E.isChallenge(unit, li);
        nodes.push(h('button', {
          class: 'lesson-node' + (s ? ' done' : '') + (isCurrent ? ' current' : ''),
          disabled: !open, onclick: () => startLesson(ui, li),
          'aria-label': `${unit.title} — ${E.lessonName(unit, li)}`
        },
          h('span', { class: 'circle' }, !open ? '🔒' : challenge ? '🏆' : '📖'),
          h('span', { class: 'label' }, E.lessonName(unit, li)),
          h('span', { class: 'stars' }, s ? '⭐'.repeat(s) : '')));
      }
      const skipped = testedOut().includes(unit.id);
      home.appendChild(h('section', { class: 'unit' + (unitOpen ? '' : ' locked') + (skipped ? ' tested-out' : '') },
        h('header', null,
          h('span', { class: 'ic' }, unit.icon),
          h('h3', null, unit.title, skipped && h('small', { class: 'tested-badge' }, '✓ עברתם במבחן המיקום')),
          h('span', { class: 'num' }, `שלב ${ui + 1}`),
          ui > 0 && !skipped && !unitDone(unit) && h('button', { class: 'icon-btn test-out-btn', 'aria-label': 'מבחן דילוג', title: 'מבחן דילוג', onclick: () => renderTestOutIntro(ui) }, '⏩'),
          h('button', { class: 'icon-btn', 'aria-label': 'טיפ', onclick: () => tip.classList.toggle('hidden') }, '💡')),
        h('div', { class: 'lessons' }, nodes),
        tip));
    });

    home.appendChild(renderSettings());
    home.appendChild(h('p', { class: 'credits' }, 'Zero to Hero · ', h('a', { href: 'https://github.com/niplon/eng-z2h', target: '_blank', rel: 'noopener' }, 'קוד פתוח')));
    app.replaceChildren(top, home);
    const cur = app.querySelector('.lesson-node.current');
    if (cur && completed > 0) cur.scrollIntoView({ block: 'center' });
  }

  const unitDone = unit => { const p = state.progress[unit.id] || []; for (let l = 0; l < E.lessonCount(unit); l++) if (!p[l]) return false; return true; };

  const SKILLS = [
    ['letters', 'אותיות', '🔤'], ['vocabulary', 'אוצר מילים', '📚'], ['listening', 'הבנת הנשמע', '👂'],
    ['reading', 'קריאה', '📖'], ['writing', 'כתיבה', '⌨️'], ['speaking', 'דיבור', '🎤']
  ];

  function renderProgressCard(known) {
    const rows = SKILLS.map(([key, label, icon]) => {
      const s = state.skills[key] || { ok: 0, bad: 0 };
      const n = s.ok + s.bad;
      const pct = n ? Math.round((s.ok / n) * 100) : 0;
      return h('div', { class: 'skill' },
        h('span', { class: 'skill-name' }, icon, ' ', label),
        h('div', { class: 'skill-bar', title: n ? `${pct}% הצלחה` : 'עוד לא תרגלתם' }, h('div', { style: `width:${pct}%` })),
        h('span', { class: 'skill-num' }, n ? `${s.ok}✓` : '—'));
    });
    return h('details', { class: 'progress-card' },
      h('summary', null, '📈 ההתקדמות שלי — ', h('b', null, known), ' מילים ומשפטים שאתם יודעים'),
      h('div', { class: 'skills' }, rows));
  }

  function renderSettings() {
    const lockNote = key => isLocked(key) ? h('small', { class: 'locked-note' }, ' 🔒 נקבע ע״י המורה') : null;
    const toggle = (key, label, onChange) => h('label', null, h('span', null, label, lockNote(key)),
      h('input', {
        type: 'checkbox', checked: !!opt()[key], disabled: isLocked(key),
        onchange: (e) => { state.settings[key] = e.target.checked; save(); if (onChange) onChange(e.target.checked); }
      }));
    const speechLabel = Recognition ? 'תרגילי דיבור (מיקרופון)'
      : canRecord() ? 'תרגילי דיבור (הקלטה והשוואה)' : 'תרגילי דיבור (לא נתמך בדפדפן הזה)';
    const fontSel = h('select', {
      disabled: isLocked('fontScale'),
      onchange: (e) => { state.settings.fontScale = parseFloat(e.target.value); save(); applyDisplay(); }
    }, [[1, 'רגיל'], [1.15, 'גדול'], [1.3, 'גדול מאוד']].map(([v, l]) =>
      h('option', { value: v, selected: opt().fontScale === v }, l)));
    const p = CLOUD.profile();
    return h('details', { class: 'settings' },
      h('summary', null, '⚙️ הגדרות'),
      h('h4', null, 'קול'),
      toggle('readAloud', 'להקריא הוראות בעברית', on => on && speakHe('ההוראות יוקראו בקול')),
      toggle('speech', speechLabel),
      toggle('sound', 'צלילי משחק'),
      h('label', null, h('span', null, 'מהירות הקראה באנגלית'),
        h('input', {
          type: 'range', min: '0.5', max: '1.2', step: '0.05', value: state.settings.rate,
          onchange: (e) => { state.settings.rate = parseFloat(e.target.value); save(); speak('Hello, how are you?'); }
        })),
      h('h4', null, 'עזרים'),
      toggle('showSay', 'להראות איך מבטאים (באותיות עבריות)'),
      toggle('translation', 'לכלול תרגילי תרגום'),
      toggle('fewerChoices', 'פחות אפשרויות בכל שאלה (3 במקום 4)'),
      toggle('hearts', 'מצב אתגר: לבבות (טעויות עולות לב)'),
      h('h4', null, 'תצוגה'),
      h('label', null, h('span', null, 'גודל טקסט', lockNote('fontScale')), fontSel),
      toggle('readable', 'ריווח קריאה מוגדל', applyDisplay),
      h('h4', null, 'חשבון והתקדמות'),
      p ? h('label', null, h('span', null, `מחוברים בתור ${p.username} · ${p.className}`),
        h('button', { class: 'btn ghost', onclick: doLogout }, 'התנתקות'))
        : CLOUD.enabled && h('label', null, h('span', null, 'שמירת ההתקדמות בכיתה'),
          h('button', { class: 'btn ghost', onclick: () => renderAccount('join') }, 'התחברות')),
      PLACEMENT && h('label', null, h('span', null, 'מבחן מיקום'),
        h('button', { class: 'btn ghost', onclick: renderPlacementIntro }, state.placement && !state.placement.skipped ? 'לעשות שוב' : 'להתחיל')),
      h('label', null, h('span', null, 'איפוס התקדמות'),
        h('button', {
          class: 'btn ghost danger', onclick: () => {
            if (confirm(p ? 'למחוק את כל ההתקדמות שלכם (גם אצל המורה) ולהתחיל מאפס?' : 'למחוק את כל ההתקדמות ולהתחיל מאפס?')) {
              const settings = state.settings;
              state = defaultState(); state.settings = settings; save({ now: true }); renderHome();
            }
          }
        }, 'איפוס')));
  }

  // ---------- Student account (join a class / sign in) ----------

  function accountChip() {
    if (!CLOUD.enabled) return null;
    const p = CLOUD.profile();
    return h('div', { class: 'account-row' }, p
      ? h('button', { class: 'chip', onclick: () => { const d = app.querySelector('details.settings'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth' }); } } },
        '👤 ', h('bdi', null, p.username), ' · ', h('bdi', null, p.className), CLOUD.pending() ? ' · ⏳' : ' · ☁️')
      : h('button', { class: 'chip', onclick: () => renderAccount('join') }, '🔑 התחברות לכיתה — שומרים את ההתקדמות אצל המורה'));
  }

  const ACCOUNT_ERRORS = {
    class_not_found: 'לא מצאנו כיתה עם הקוד הזה. בדקו את הקוד עם המורה.',
    username_taken: 'השם הזה כבר תפוס בכיתה. אם זה אתם — עברו ל"כבר יש לי חשבון". אחרת בחרו שם אחר.',
    login_failed: 'השם או הקוד הסודי לא נכונים. נסו שוב.',
    locked: 'יותר מדי ניסיונות. חכו רבע שעה או בקשו מהמורה קוד סודי חדש.',
    invalid_pin: 'הקוד הסודי צריך להיות 4 ספרות.',
    invalid_username: 'השם צריך להיות באורך 2 עד 20 תווים.',
    network: 'אין חיבור לאינטרנט. נסו שוב כשיש חיבור.',
    rate_limited: 'יותר מדי התחברויות מהרשת הזו. נסו שוב בעוד כמה דקות.',
    anon_disabled: 'ההתחברות לכיתה עוד לא הופעלה בשרת. ספרו למורה.',
    unknown: 'משהו השתבש. נסו שוב.'
  };

  /** mode: 'join' (new student) | 'login' (returning student) */
  function renderAccount(mode, prefillCode) {
    if (synth) synth.cancel();
    const isJoin = mode === 'join';
    const title = isJoin ? 'הצטרפות לכיתה' : 'כבר יש לי חשבון';
    const explain = isJoin
      ? 'כתבו את קוד הכיתה מהמורה, בחרו שם (אפשר כינוי) וקוד סודי של 4 ספרות. תזכרו את הקוד — צריך אותו כדי להתחבר ממכשיר אחר.'
      : 'כתבו את קוד הכיתה, השם שלכם והקוד הסודי.';
    const field = (label, input) => h('label', { class: 'field' }, h('span', null, label), input);
    const code = h('input', { class: 'answer-input', value: prefillCode || '', maxlength: 6, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', placeholder: 'ABC123', 'aria-label': 'קוד כיתה' });
    const name = h('input', { class: 'answer-input', maxlength: 20, autocomplete: 'off', spellcheck: 'false', placeholder: isJoin ? 'השם או הכינוי שלכם' : 'השם שלכם', dir: 'auto', 'aria-label': 'שם' });
    const pin = h('input', { class: 'answer-input pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off', placeholder: '••••', 'aria-label': 'קוד סודי' });
    const pin2 = isJoin ? h('input', { class: 'answer-input pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, autocomplete: 'off', placeholder: '••••', 'aria-label': 'שוב את הקוד הסודי' }) : null;
    const msg = h('div', { class: 'warn', role: 'alert' });
    const submit = h('button', { class: 'btn wide', type: 'submit' }, isJoin ? 'הצטרפות' : 'התחברות');
    const form = h('form', {
      class: 'account-form', onsubmit: async (e) => {
        e.preventDefault();
        msg.textContent = '';
        const c = code.value.trim().toUpperCase(), n = name.value.trim(), pn = pin.value.trim();
        if (c.length !== 6) return say('קוד הכיתה הוא 6 תווים.');
        if (n.length < 2) return say(ACCOUNT_ERRORS.invalid_username);
        if (!/^\d{4}$/.test(pn)) return say(ACCOUNT_ERRORS.invalid_pin);
        if (isJoin && pn !== pin2.value.trim()) return say('שני הקודים הסודיים לא זהים.');
        submit.disabled = true; submit.textContent = '...';
        try {
          const guest = state;
          const profile = await (isJoin ? CLOUD.join(c, n, pn) : CLOUD.login(c, n, pn));
          await adoptAccount(profile, guest);
          toast(isJoin ? `ברוכים הבאים לכיתה ${profile.className}! 🎉` : `שלום ${profile.username}! 👋`, 4000);
          renderHome();
        } catch (err) {
          say(ACCOUNT_ERRORS[err.code] || ACCOUNT_ERRORS.unknown);
          submit.disabled = false; submit.textContent = isJoin ? 'הצטרפות' : 'התחברות';
        }
      }
    },
      field('קוד כיתה', code), field('שם', name), field('קוד סודי (4 ספרות)', pin),
      pin2 && field('שוב את הקוד הסודי', pin2), msg, submit);
    function say(t) { msg.textContent = t; if (opt().readAloud) speakHe(t); }
    app.replaceChildren(h('div', { class: 'lesson' },
      h('div', { class: 'lesson-top' }, h('button', { class: 'icon-btn', 'aria-label': 'חזרה', onclick: renderHome }, '✖')),
      h('div', { class: 'stage' },
        h('div', { class: 'tabs' },
          h('button', { class: 'tab' + (isJoin ? ' active' : ''), onclick: () => renderAccount('join', code.value) }, 'חדשים בכיתה'),
          h('button', { class: 'tab' + (!isJoin ? ' active' : ''), onclick: () => renderAccount('login', code.value) }, 'כבר יש לי חשבון')),
        h('div', { class: 'q-title' }, h('span', null, title), heSpeaker(title + '. ' + explain)),
        h('p', { class: 'explain' }, explain),
        form,
        h('p', { class: 'explain small' }, '🔒 לא צריך מייל. המורה רואה רק את השם שבחרתם ואת ההתקדמות במשחק.'))));
    if (opt().readAloud) speakHe(title + '. ' + explain);
    (prefillCode ? name : code).focus();
  }

  /** After joining / signing in: pick the newest save (server, this student's device copy, or guest progress). */
  async function adoptAccount(profile, guest) {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(`${STORE_KEY}:${profile.id}`)); } catch (e) { /* ignore */ }
    let remote = null;
    try { remote = await CLOUD.pullState(); } catch (e) { /* offline: keep local */ }
    const candidates = [remote, local].filter(s => s && s.v === 2);
    let chosen = candidates.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0];
    // A brand-new account takes the progress made as a guest on this device.
    if (!chosen && guest && guest.xp > 0) chosen = guest;
    state = normalizeState(chosen || defaultState());
    if (!chosen) state.settings = { ...guest.settings };
    save({ now: true });
    applyDisplay();
    CLOUD.flush();
  }

  async function doLogout() {
    if (!confirm('להתנתק מהכיתה במכשיר הזה? ההתקדמות שמורה אצל המורה ותחזור כשתתחברו שוב.')) return;
    await CLOUD.logout();
    state = load();
    applyDisplay();
    renderHome();
  }

  /** Background sync on start: accommodations, newer save from another device, outbox. */
  async function syncOnStart() {
    const before = JSON.stringify(CLOUD.profile());
    const p = await CLOUD.refreshProfile();
    if (p && p.removed) {
      toast('החשבון הוסר מהכיתה על ידי המורה. אפשר להמשיך לשחק כאורחים או להצטרף שוב.', 8000);
      state = load(); applyDisplay(); if (!run) renderHome();
      return;
    }
    let changed = p && JSON.stringify(p) !== before;
    try {
      const remote = await CLOUD.pullState();
      if (remote && remote.v === 2 && (remote.savedAt || 0) > (state.savedAt || 0)) {
        state = normalizeState(remote);
        try { localStorage.setItem(storeKey(), JSON.stringify(state)); } catch (e) { /* ignore */ }
        changed = true;
      } else if (CLOUD.profile() && (!remote || (state.savedAt || 0) > (remote.savedAt || 0))) {
        // This device has a newer save (e.g. played offline, then the app was closed): upload it.
        CLOUD.pushState(state, summary(), true);
      }
    } catch (e) { /* offline */ }
    CLOUD.flush();
    if (changed && !run) { applyDisplay(); renderHome(); }
  }

  function findNextLesson() {
    for (let u = 0; u < UNITS.length; u++) {
      if (testedOut().includes(UNITS[u].id)) continue;
      for (let l = 0; l < E.lessonCount(UNITS[u]); l++) {
        if (!((state.progress[UNITS[u].id] || [])[l])) return E.isUnlocked(state.progress, UNITS, u, l, testedOut()) ? { u, l } : null;
      }
    }
    return null;
  }

  // ---------- Lesson flow ----------

  let run = null;       // current lesson run
  let keyHandler = null;

  // Phonics options and decoys come only from what was already taught (this unit and earlier ones).
  const poolFor = unit => unit.kind === 'phonics'
    ? UNITS.slice(0, UNITS.indexOf(unit)).filter(u => u.kind === 'phonics').flatMap(u => u.items)
    : UNITS.filter(u => u !== unit && u.kind === unit.kind).flatMap(u => u.items);
  const lessonOpts = pool => ({ speech: speechAvailable(), translation: opt().translation, pool });

  function startLesson(ui, li) {
    const unit = UNITS[ui];
    beginRun({ unitIdx: ui, lessonIdx: li, kind: unit.kind, exercises: E.buildLesson(unit, li, lessonOpts(poolFor(unit))) });
  }

  function startReview() {
    const items = Object.keys(state.weak).map(id => BY_ID.get(id)).filter(Boolean);
    beginRun({ review: true, kind: 'mixed', exercises: E.buildReview(items, lessonOpts(UNITS.flatMap(u => u.items))) });
  }

  function beginRun(r) {
    const steps = r.exercises.filter(e => e.type !== 'tip').length;
    run = { ...r, queue: r.exercises.slice(), done: 0, total: steps, mistakes: 0, hearts: MAX_HEARTS, retried: new Set(), startedAt: Date.now() };
    nextExercise();
  }

  function nextExercise() {
    if (opt().hearts && !run.testOut && run.hearts <= 0) return renderFail();
    if (!run.queue.length) return finishLesson();
    renderExercise(run.queue[0]);
  }

  function quitLesson() {
    if (run.done === 0 || confirm('לצאת מהשיעור? ההתקדמות בשיעור הזה לא תישמר.')) { run = null; renderHome(); }
  }

  /** Record an answer in per-item state, skill stats and the weak-items list. */
  function record(item, result, ex) {
    if (!item || !BY_ID.has(item.id)) return;
    state.items[item.id] = E.updateItemState(state.items[item.id], result);
    const skill = E.skillOf(ex);
    if (result !== 'soft') {
      const s = state.skills[skill] || (state.skills[skill] = { ok: 0, bad: 0 });
      if (result === 'wrong') s.bad += 1; else s.ok += 1;
    }
    if (CLOUD.queue) CLOUD.queue('attempt', { item_id: item.id, exercise_type: ex.type + (ex.dir ? ':' + ex.dir : ''), skill, result });
    if (result === 'wrong') state.weak[item.id] = (state.weak[item.id] || 0) + 1;
    else if (result !== 'soft' && run.review && state.weak[item.id]) {
      state.weak[item.id] -= 1;
      if (state.weak[item.id] <= 0) delete state.weak[item.id];
    }
  }

  const PROGRESS_PCT = () => Math.min(100, Math.round((run.done / run.total) * 100));

  /** Lesson shell: progress bar (+ hearts in challenge mode), a stage and a footer. */
  function shell() {
    const stage = h('div', { class: 'stage' });
    const footer = h('div', { class: 'footer' });
    app.replaceChildren(h('div', { class: 'lesson' },
      h('div', { class: 'lesson-top' },
        h('button', { class: 'icon-btn', 'aria-label': 'יציאה', onclick: quitLesson }, '✖'),
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': PROGRESS_PCT(), 'aria-valuemin': 0, 'aria-valuemax': 100 },
          h('div', { style: `width:${PROGRESS_PCT()}%` })),
        opt().hearts && h('span', { class: 'hearts', title: 'לבבות' }, '❤️ ', run.hearts)),
      stage, footer));
    return { stage, footer };
  }

  /** Instruction line with a Hebrew read-aloud button. Remembered so it can be auto-read. */
  function instruction(text) {
    run.instruction = text;
    return h('div', { class: 'q-title' }, h('span', null, text), heSpeaker(text));
  }

  /** Queue English audio to play after the (optional) Hebrew instruction. */
  const auto = text => run.autoplay.push({ text });

  function checkFooter(footer, getAnswer, extra) {
    const btn = h('button', { class: 'btn wide', disabled: true, onclick: submit }, 'בדיקה');
    footer.replaceChildren(h('div', { class: 'actions' }, extra, btn));
    function submit() {
      const a = getAnswer();
      if (a) resolve(run.queue[0], a.result, a);
    }
    return { refresh: () => { btn.disabled = !getAnswer(); }, submit };
  }

  /**
   * Score the current exercise and show feedback.
   * result: 'correct' | 'typo' | 'wrong' | 'soft' (practised, not scored — speaking never costs anything)
   */
  function resolve(ex, result, info = {}) {
    const { footer } = run.view;
    const ok = result !== 'wrong';
    run.queue.shift();
    if (ok) {
      run.done += 1;
      if (result !== 'soft') sfx('ok');
    } else {
      run.mistakes += 1;
      if (opt().hearts) run.hearts -= 1;
      sfx('bad');
      // Retry each wrong exercise once at the end of the lesson.
      // (A test-out is scored once, so nothing is retried.)
      if (!run.testOut && !run.retried.has(ex)) { run.retried.add(ex); run.queue.push(ex); run.total += 1; } else run.done += 1;
    }
    if (ex.type === 'match') ex.pairs.forEach(p => record(p, result, ex));
    else record(ex.item, result, ex);
    save();
    const hearts = app.querySelector('.hearts');
    if (hearts) hearts.replaceChildren('❤️ ', String(run.hearts));
    app.querySelector('.progress > div').style.width = PROGRESS_PCT() + '%';

    const praise = ['מעולה!', 'כל הכבוד!', 'נהדר!', 'מצוין!', 'יפה מאוד!'];
    const title = result === 'correct' ? praise[Math.floor(Math.random() * praise.length)]
      : result === 'typo' ? 'כמעט מושלם! שימו לב לאיות:'
      : result === 'soft' ? 'תרגול טוב! ככה זה נשמע:' : 'לא נורא, ככה לומדים:';
    const showAnswer = result !== 'correct' || ex.type === 'speak';
    const tone = result === 'soft' ? 'soft' : ok ? 'ok' : 'bad';
    footer.className = 'footer ' + tone;
    const cont = h('button', { class: 'btn wide ' + (tone === 'soft' ? '' : tone), onclick: nextExercise }, 'המשך');
    footer.replaceChildren(
      h('div', { class: 'feedback' },
        h('div', { style: 'font-size:2rem' }, result === 'soft' ? '💬' : ok ? '✅' : '❌'),
        h('div', { style: 'flex:1' },
          h('div', { class: 'title' }, title),
          showAnswer && ex.item && h('div', { class: 'detail' }, ex.item.pic && ex.item.kind !== 'sound' ? ex.item.pic + ' ' : '', en(ex.item.en),
            h('span', { style: 'color:var(--muted)' }, ' — ', ex.item.he)),
          info.heard && h('div', { class: 'detail', style: 'color:var(--muted)' }, 'שמעתי: ', en(info.heard))),
        ex.item && speakerBtn(E.audioOf(ex.item))),
      h('div', { class: 'actions' }, cont));
    if (ex.item && (result !== 'correct' || ex.type === 'type' || ex.dir === 'pic')) speak(E.audioOf(ex.item));
    cont.focus();
  }

  function renderExercise(ex) {
    keyHandler = null;
    run.view = shell();
    run.autoplay = [];
    run.instruction = null;
    const fn = { tip: exTip, intro: exIntro, choose: exChoose, type: exType, build: exBuild, match: exMatch, speak: exSpeak, tiles: exTiles }[ex.type];
    fn(ex, run.view);
    const parts = [];
    if (opt().readAloud && run.instruction) parts.push({ text: run.instruction, lang: 'he' });
    play(parts.concat(run.autoplay));
  }

  const advance = () => { const ex = run.queue.shift(); if (ex.type !== 'tip') run.done += 1; nextExercise(); };

  // ----- Unit tip (grammar / culture note), opens a unit's first lesson -----
  function exTip(ex, { stage, footer }) {
    stage.append(
      instruction('טיפ לפני שמתחילים'),
      h('div', { class: 'intro-card pop' },
        h('div', { style: 'font-size:3rem' }, ex.unit.icon),
        h('div', { class: 'meaning' }, ex.unit.title),
        h('p', { class: 'tip-text' }, ex.tip.he),
        h('button', { class: 'btn ghost', onclick: () => speakHe(ex.tip.he) }, '🔈 הקראה')));
    if (opt().readAloud) run.instruction = ex.tip.he;
    const btn = h('button', { class: 'btn wide', onclick: advance }, 'הבנתי, מתחילים');
    footer.replaceChildren(h('div', { class: 'actions' }, btn));
    btn.focus();
  }

  // ----- Intro card: a new letter / word / sentence -----
  function exIntro(ex, { stage, footer }) {
    const it = ex.item;
    const audio = E.audioOf(it);
    const sound = it.kind === 'sound';
    stage.append(
      instruction({ letter: 'אות חדשה', sentence: 'משפט חדש', sound: 'צליל חדש' }[it.kind] || 'מילה חדשה'),
      h('div', { class: 'intro-card pop' },
        h('span', { class: 'badge-new' }, 'חדש!'),
        it.pic && !sound && h('div', { class: 'pic' }, it.pic),
        h('div', { class: 'word en', lang: 'en' }, it.kind === 'letter' ? `${it.en} ${it.en.toLowerCase()}` : it.en),
        sound ? h('div', { class: 'say' }, 'הצליל: ', it.say)
          : opt().showSay && it.say && h('div', { class: 'say' }, 'נשמע כמו: ', it.say),
        sound && h('div', { class: 'keyword' }, h('span', { class: 'pic small' }, it.pic), ' ', en(it.key)),
        h('div', { class: 'meaning' }, it.he),
        h('div', { class: 'listen-row' }, speakerBtn(audio, { big: true }), speakerBtn(audio, { slow: true }))));
    const btn = h('button', { class: 'btn wide', onclick: advance }, 'הבנתי, המשך');
    footer.replaceChildren(h('div', { class: 'actions' }, btn));
    auto(audio);
    btn.focus();
  }

  // ----- Multiple choice -----
  function exChoose(ex, view) {
    if (['sound', 'soundpic', 'pic'].includes(ex.dir)) return exPhonicsChoose(ex, view);
    const { stage, footer } = view;
    const it = ex.item;
    let selected = null;
    // Without the pronunciation aid a "which letter is ⟨Hebrew name⟩" prompt becomes a listening one.
    const dir = ex.dir === 'he2en' && it.kind === 'letter' && !opt().showSay ? 'hear' : ex.dir;
    const titles = {
      en2he: 'מה הפירוש?', listen: 'הקשיבו ובחרו את הפירוש', hear: 'הקשיבו ובחרו מה שמעתם',
      he2en: it.kind === 'letter' ? 'איזו אות זו?' : 'איך אומרים באנגלית?'
    };
    stage.appendChild(instruction(titles[dir]));
    if (dir === 'listen' || dir === 'hear') {
      stage.appendChild(h('div', { class: 'listen-row' }, speakerBtn(it.en, { big: true }), speakerBtn(it.en, { slow: true })));
      auto(it.en);
    } else if (dir === 'en2he') {
      stage.appendChild(h('div', { class: 'prompt' }, speakerBtn(it.en), en(it.en)));
      auto(it.en);
    } else {
      stage.appendChild(h('div', { class: 'prompt' }, it.kind === 'letter' ? 'האות שנשמעת: ' + it.say : it.he));
    }
    const ctl = checkFooter(footer, () => selected == null ? null : { result: selected === ex.answer ? 'correct' : 'wrong' });
    const englishOptions = dir === 'he2en' || dir === 'hear';
    // Accommodation: drop one wrong option (3 choices instead of 4).
    let options = ex.options;
    if (opt().fewerChoices && options.length > 3) {
      const drop = options.find(o => o !== ex.answer);
      options = options.filter(o => o !== drop);
    }
    const buttons = options.map((choiceText, i) => {
      const b = h('button', {
        class: 'option', onclick: () => {
          selected = choiceText;
          buttons.forEach(x => x.classList.toggle('selected', x === b));
          if (dir === 'he2en') speak(choiceText);
          ctl.refresh();
        }
      }, h('span', { class: 'opt-num' }, String(i + 1)), englishOptions ? en(choiceText) : choiceText);
      return b;
    });
    stage.appendChild(h('div', { class: 'options' }, buttons));
    keyHandler = (e) => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= buttons.length) buttons[n - 1].click();
    };
  }

  // ----- Phonics: sound → letter, letter → picture, word → picture -----
  function exPhonicsChoose(ex, { stage, footer }) {
    const it = ex.item;
    let selected = null;
    const end = it.at === 'end';
    const titles = {
      sound: end ? 'באיזה צליל נגמרת המילה?' : 'באיזה צליל מתחילה המילה?',
      soundpic: end ? 'איזו תמונה נגמרת בצליל הזה?' : 'איזו תמונה מתחילה בצליל הזה?',
      pic: 'קראו את המילה ובחרו תמונה'
    };
    stage.appendChild(instruction(titles[ex.dir]));
    if (ex.dir === 'sound') {
      stage.appendChild(h('div', { class: 'prompt' }, h('span', { class: 'pic' }, it.pic), speakerBtn(it.key, { big: true }), speakerBtn(it.key, { slow: true })));
      auto(it.key);
    } else if (ex.dir === 'soundpic') {
      stage.appendChild(h('div', { class: 'prompt' }, h('span', { class: 'word en big-letter', lang: 'en' }, it.en),
        h('span', { class: 'say' }, 'הצליל: ', it.say)));
    } else {
      // Reading on purpose: no audio until the answer is checked.
      stage.appendChild(h('div', { class: 'prompt' }, h('span', { class: 'word en', lang: 'en' }, it.en)));
    }
    const ctl = checkFooter(footer, () => selected == null ? null : { result: selected === ex.answer ? 'correct' : 'wrong' });
    let options = ex.options;
    if (opt().fewerChoices && options.length > 3) { const drop = options.find(o => o !== ex.answer); options = options.filter(o => o !== drop); }
    // The words behind the pictures, so choosing a picture can say its word.
    const wordOfPic = new Map([...BY_ID.values()].filter(x => x.pic).map(x => [x.pic, x.key || x.en]));
    const buttons = options.map((o, i) => {
      const b = h('button', {
        class: 'option', onclick: () => {
          selected = o;
          buttons.forEach(x => x.classList.toggle('selected', x === b));
          if (ex.dir === 'soundpic' && wordOfPic.has(o)) speak(wordOfPic.get(o));
          ctl.refresh();
        }
      }, h('span', { class: 'opt-num' }, String(i + 1)), ex.dir === 'sound' ? en(o, 'letter-opt') : h('span', { class: 'pic' }, o));
      return b;
    });
    stage.appendChild(h('div', { class: 'options grid' }, buttons));
    keyHandler = (e) => { const n = parseInt(e.key, 10); if (n >= 1 && n <= buttons.length) buttons[n - 1].click(); };
  }

  // ----- Phonics: build a word from letter tiles -----
  function exTiles(ex, { stage, footer }) {
    const it = ex.item;
    stage.append(instruction('הקשיבו ובנו את המילה מהאותיות'),
      h('div', { class: 'listen-row' }, it.pic && h('span', { class: 'pic' }, it.pic), speakerBtn(it.en, { big: true }), speakerBtn(it.en, { slow: true })));
    auto(it.en);
    const answer = h('div', { class: 'build-answer tiles-answer', 'aria-label': 'התשובה שלכם', dir: 'ltr' });
    const bank = h('div', { class: 'build-bank', dir: 'ltr' });
    const chosen = [];
    const ctl = checkFooter(footer, () => chosen.length
      ? { result: chosen.map(c => c.g).join('') === ex.answer ? 'correct' : 'wrong' } : null);
    ex.tiles.forEach(g => {
      const tile = h('button', { class: 'tile en letter-tile', lang: 'en' }, g);
      tile.addEventListener('click', () => {
        if (tile.classList.contains('used')) return;
        tile.classList.add('used');
        const entry = { g };
        const placed = h('button', { class: 'tile en letter-tile pop', lang: 'en' }, g);
        placed.addEventListener('click', () => { chosen.splice(chosen.indexOf(entry), 1); placed.remove(); tile.classList.remove('used'); ctl.refresh(); });
        chosen.push(entry);
        answer.appendChild(placed);
        ctl.refresh();
      });
      bank.appendChild(tile);
    });
    stage.append(answer, bank);
  }

  // ----- Typing (translate or dictation) -----
  function exType(ex, { stage, footer }) {
    const it = ex.item;
    if (ex.dir === 'listen') {
      stage.append(instruction('הקלידו באנגלית את מה שאתם שומעים'),
        h('div', { class: 'listen-row' }, speakerBtn(it.en, { big: true }), speakerBtn(it.en, { slow: true })));
      auto(it.en);
    } else {
      stage.append(instruction('תרגמו לאנגלית'), h('div', { class: 'prompt' }, it.he));
    }
    const warn = h('div', { class: 'warn hidden' }, '⌨️ המקלדת בעברית — החליפו לאנגלית (🌐 במקלדת)');
    const input = h('input', {
      class: 'answer-input', type: 'text', lang: 'en', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off',
      spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Type in English…', 'aria-label': 'התשובה שלכם באנגלית',
      oninput: () => { warn.classList.toggle('hidden', !/[֐-׿]/.test(input.value)); ctl.refresh(); },
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); ctl.submit(); } },
      onfocus: () => setTimeout(() => input.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300)
    });
    stage.append(input, warn);
    const ctl = checkFooter(footer, () => input.value.trim() ? { result: E.checkTyped(input.value, ex.answer) } : null,
      h('button', { class: 'btn ghost', onclick: () => resolve(ex, 'wrong') }, 'לא יודע'));
    setTimeout(() => input.focus(), 50);
  }

  // ----- Sentence building with word tiles -----
  function exBuild(ex, { stage, footer }) {
    const it = ex.item;
    stage.appendChild(instruction(ex.listen ? 'הקשיבו וסדרו את המילים' : 'סדרו את המשפט באנגלית'));
    if (ex.listen) {
      stage.appendChild(h('div', { class: 'listen-row' }, speakerBtn(it.en, { big: true }), speakerBtn(it.en, { slow: true })));
      auto(it.en);
    } else {
      stage.appendChild(h('div', { class: 'prompt' }, it.he));
    }
    const answer = h('div', { class: 'build-answer', 'aria-label': 'התשובה שלכם' });
    const bank = h('div', { class: 'build-bank' });
    const chosen = [];
    const ctl = checkFooter(footer, () => chosen.length
      ? { result: E.normalize(chosen.map(c => c.word).join(' ')) === E.normalize(ex.answer) ? 'correct' : 'wrong' }
      : null);
    ex.tiles.forEach(word => {
      const tile = h('button', { class: 'tile en', lang: 'en' }, word);
      tile.addEventListener('click', () => {
        if (tile.classList.contains('used')) return;
        tile.classList.add('used');
        const entry = { word };
        const placed = h('button', { class: 'tile en pop', lang: 'en' }, word);
        placed.addEventListener('click', () => {
          chosen.splice(chosen.indexOf(entry), 1);
          placed.remove();
          tile.classList.remove('used');
          ctl.refresh();
        });
        chosen.push(entry);
        answer.appendChild(placed);
        speak(word);
        ctl.refresh();
      });
      bank.appendChild(tile);
    });
    stage.append(answer, bank);
  }

  // ----- Match pairs -----
  function exMatch(ex, { stage, footer }) {
    stage.appendChild(instruction('התאימו בין הזוגות'));
    let pickLeft = null, pickRight = null, matched = 0, errors = 0;
    const heOf = new Map(ex.pairs.map(p => [p.en, p.he]));
    const leftBtns = ex.left.map(w => h('button', { class: 'option en', lang: 'en' }, w));
    const rightBtns = ex.right.map(w => h('button', { class: 'option' }, w));
    const tryMatch = () => {
      if (!pickLeft || !pickRight) return;
      const l = pickLeft, r = pickRight;
      pickLeft = pickRight = null;
      l.classList.remove('selected'); r.classList.remove('selected');
      if (heOf.get(l.textContent) === r.textContent) {
        l.classList.add('done'); r.classList.add('done');
        matched += 1;
        sfx('ok');
        // Matching is forgiving: up to 2 slips still counts as a pass.
        if (matched === ex.pairs.length) resolve(ex, errors <= 2 ? 'correct' : 'wrong');
      } else {
        errors += 1;
        [l, r].forEach(b => { b.classList.add('wrong', 'shake'); setTimeout(() => b.classList.remove('wrong', 'shake'), 400); });
      }
    };
    leftBtns.forEach(b => b.addEventListener('click', () => {
      leftBtns.forEach(x => x.classList.remove('selected'));
      b.classList.add('selected'); pickLeft = b; speak(b.textContent); tryMatch();
    }));
    rightBtns.forEach(b => b.addEventListener('click', () => {
      rightBtns.forEach(x => x.classList.remove('selected'));
      b.classList.add('selected'); pickRight = b; tryMatch();
    }));
    stage.appendChild(h('div', { class: 'match' }, h('div', { class: 'col' }, leftBtns), h('div', { class: 'col' }, rightBtns)));
    footer.replaceChildren(h('div', { class: 'feedback' }, h('div', { style: 'color:var(--muted)' }, 'לחצו על מילה באנגלית ואז על הפירוש שלה')));
  }

  // ----- Speaking: speech recognition where available, otherwise record-and-compare -----
  function exSpeak(ex, view) {
    const it = ex.item;
    view.stage.append(
      instruction('אמרו בקול באנגלית'),
      h('div', { class: 'prompt' }, speakerBtn(it.en), en(it.en),
        h('div', { class: 'say' }, opt().showSay && it.say ? ['נשמע כמו: ', it.say] : it.he)));
    auto(it.en);
    if (Recognition) speakRecognize(ex, view);
    else speakRecord(ex, view);
  }

  function skipSpeak(cleanup) {
    if (cleanup) cleanup();
    run.queue.shift(); run.total -= 1; nextExercise();
  }

  function speakRecognize(ex, { stage, footer }) {
    const heard = h('div', { class: 'heard' }, 'לחצו על המיקרופון ודברו');
    const mic = h('button', { class: 'mic', 'aria-label': 'הקלטה' }, '🎤');
    stage.append(mic, heard);
    let tries = 0, rec = null;
    const stop = () => { if (rec) try { rec.abort(); } catch (e) { /* ignore */ } };
    const toRecordMode = () => { stop(); mic.remove(); heard.remove(); speakRecord(ex, run.view); };
    footer.replaceChildren(h('div', { class: 'actions' },
      h('button', { class: 'btn ghost', onclick: () => skipSpeak(stop) }, 'לא יכול לדבר עכשיו'),
      canRecord() && h('button', { class: 'btn ghost', onclick: toRecordMode }, 'הקלטה עצמית')));

    mic.addEventListener('click', () => {
      if (rec) { try { rec.stop(); } catch (e) { /* ignore */ } return; }
      if (synth) synth.cancel();
      rec = new Recognition();
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.maxAlternatives = 5;
      let finalAlts = null, lastText = '';
      mic.classList.add('listening');
      heard.textContent = 'מקשיב… 👂';
      rec.onresult = (e) => {
        const res = e.results[e.results.length - 1];
        lastText = res[0].transcript;
        heard.replaceChildren(en(lastText));
        if (res.isFinal) finalAlts = Array.from(res).map(a => a.transcript);
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          heard.textContent = 'אין גישה למיקרופון. אפשרו גישה בדפדפן, או לחצו "לא יכול לדבר עכשיו".';
        } else if (e.error === 'no-speech') heard.textContent = 'לא שמעתי כלום — נסו שוב, קצת יותר חזק 🙂';
        else heard.textContent = 'משהו השתבש עם ההקלטה, נסו שוב או השתמשו בהקלטה עצמית.';
      };
      rec.onend = () => {
        mic.classList.remove('listening');
        rec = null;
        const alts = finalAlts || (lastText ? [lastText] : null);
        if (!alts) return;
        tries += 1;
        const score = E.speechScore(alts, ex.answer);
        if (score >= E.SPEECH_PASS) resolve(ex, 'correct', { heard: alts[0] });
        else if (tries >= 3) resolve(ex, 'soft', { heard: alts[0] }); // speaking never costs anything
        else {
          heard.replaceChildren('כמעט! שמעתי: ', en(alts[0]), ` — נסו שוב (${3 - tries} ניסיונות)`);
          mic.classList.add('shake'); setTimeout(() => mic.classList.remove('shake'), 400);
        }
      };
      try { rec.start(); } catch (e) { mic.classList.remove('listening'); rec = null; }
    });
  }

  /** Record → listen to yourself next to the model → mark yourself. Works on iPhone, no AI needed. */
  function speakRecord(ex, { stage, footer }) {
    const it = ex.item;
    const status = h('div', { class: 'heard' }, 'לחצו על המיקרופון, אמרו את המשפט, ולחצו שוב לסיום');
    const mic = h('button', { class: 'mic', 'aria-label': 'הקלטה' }, '🎤');
    const compare = h('div', { class: 'listen-row hidden' });
    stage.append(mic, status, compare);
    let recorder = null, stream = null, url = null, timer = null, audio = null;
    const cleanup = () => {
      clearTimeout(timer);
      if (recorder && recorder.state !== 'inactive') try { recorder.stop(); } catch (e) { /* ignore */ }
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (audio) audio.pause();
    };
    footer.replaceChildren(h('div', { class: 'actions' },
      h('button', { class: 'btn ghost', onclick: () => skipSpeak(cleanup) }, 'לא יכול לדבר עכשיו')));

    mic.addEventListener('click', async () => {
      if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
      if (synth) synth.cancel();
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        status.textContent = 'אין גישה למיקרופון. אפשרו גישה בדפדפן, או לחצו "לא יכול לדבר עכשיו".';
        return;
      }
      const chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        clearTimeout(timer);
        mic.classList.remove('listening');
        stream.getTracks().forEach(t => t.stop());
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        audio = new Audio(url);
        status.textContent = 'השוו: האם זה נשמע דומה למקור?';
        compare.classList.remove('hidden');
        compare.replaceChildren(
          h('button', { class: 'btn', onclick: () => speak(it.en) }, '🔊 מקור'),
          h('button', { class: 'btn', onclick: () => { if (synth) synth.cancel(); audio.currentTime = 0; audio.play(); } }, '▶️ אני'));
        footer.replaceChildren(h('div', { class: 'actions' },
          h('button', { class: 'btn soft', onclick: () => { cleanup(); resolve(ex, 'soft'); } }, '🔁 אתרגל עוד'),
          h('button', { class: 'btn ok', onclick: () => { cleanup(); resolve(ex, 'correct'); } }, '👍 נשמע דומה')));
        audio.play().catch(() => { /* autoplay may be blocked; buttons still work */ });
      };
      recorder.start();
      mic.classList.add('listening');
      status.textContent = 'מקליט… לחצו שוב לסיום';
      timer = setTimeout(() => recorder.state === 'recording' && recorder.stop(), 8000);
    });
  }

  // ---------- End of lesson ----------

  // ---------- Test out of a unit ----------
  // The unit's challenge without speaking (it can't be failed) and without retries. Passing it
  // counts this unit and every earlier unfinished one as done ("jump here").

  const TEST_OUT_PASS = 0.8;

  function renderTestOutIntro(ui) {
    if (synth) synth.cancel();
    const unit = UNITS[ui];
    const text = `מבחן דילוג: ${unit.title}. אם תענו נכון על לפחות 8 מתוך 10 שאלות, תוכלו לדלג לשלב הזה ולהמשיך ממנו — גם על השלבים שלפניו. אם לא, לא נורא: פשוט ממשיכים ללמוד כרגיל.`;
    app.replaceChildren(h('div', { class: 'lesson' },
      h('div', { class: 'lesson-top' }, h('button', { class: 'icon-btn', 'aria-label': 'יציאה', onclick: renderHome }, '✖')),
      h('div', { class: 'stage' },
        h('div', { class: 'intro-card pop' },
          h('div', { style: 'font-size:3rem' }, '⏩'),
          h('div', { class: 'meaning' }, unit.icon, ' ', unit.title),
          h('p', { class: 'tip-text' }, text),
          h('button', { class: 'btn ghost', onclick: () => speakHe(text) }, '🔈 הקראה'))),
      h('div', { class: 'footer' }, h('div', { class: 'actions' },
        h('button', { class: 'btn ghost', onclick: renderHome }, 'חזרה'),
        h('button', { class: 'btn wide', onclick: () => startTestOut(ui) }, 'מתחילים')))));
    if (opt().readAloud) speakHe(text);
  }

  function startTestOut(ui) {
    const unit = UNITS[ui];
    const exercises = E.buildLesson(unit, E.lessonCount(unit) - 1, { ...lessonOpts(poolFor(unit)), speech: false });
    beginRun({ unitIdx: ui, testOut: true, kind: unit.kind, exercises });
  }

  function finishTestOut() {
    const total = run.total, right = total - run.mistakes;
    const passed = right >= Math.ceil(total * TEST_OUT_PASS);
    const unit = UNITS[run.unitIdx];
    const gained = passed ? 20 : 5;
    state.xp += gained;
    if (passed) {
      const skip = UNITS.slice(0, run.unitIdx + 1).filter(u => !unitDone(u)).map(u => u.id);
      state.testOut = [...new Set([...(state.testOut || []), ...skip])];
    }
    Object.assign(state, E.updateStreak(state));
    if (CLOUD.queue) {
      CLOUD.queue('lesson', {
        unit_id: unit.id, lesson: null, review: false, stars: passed ? 3 : 0, steps: total, mistakes: run.mistakes,
        seconds: Math.round((Date.now() - run.startedAt) / 1000)
      });
    }
    save({ now: true });
    if (CLOUD.flush) CLOUD.flush();
    sfx(passed ? 'win' : 'bad');
    const next = UNITS[run.unitIdx + 1];
    const headline = passed
      ? `עברתם! ${right} מתוך ${total}. ${next ? 'ממשיכים מ: ' + next.title : 'סיימתם את המסלול!'}`
      : `${right} מתוך ${total} — עוד לא הפעם (צריך ${Math.ceil(total * TEST_OUT_PASS)}). השיעורים של השלב יעזרו, וזה ילך מהר.`;
    app.replaceChildren(h('div', { class: 'result' },
      h('div', { class: 'big pop' }, passed ? '🚀' : '💪'),
      h('h2', null, passed ? 'דילגתם!' : 'כמעט'),
      h('p', null, headline, ' ', heSpeaker(headline)),
      h('div', { class: 'boxes' }, h('div', { class: 'box' }, h('b', null, '+' + gained), 'XP')),
      h('button', { class: 'btn', onclick: renderHome }, 'המשך')));
    if (opt().readAloud) speakHe(headline);
    run = null;
  }

  function finishLesson() {
    if (run.testOut) return finishTestOut();
    const stars = E.starsFor(run.mistakes);
    const gained = E.xpFor(run.exercises.length, run.mistakes);
    const before = E.rankFor(state.xp, RANKS).index;
    state.xp += gained;
    if (!run.review) {
      const id = UNITS[run.unitIdx].id;
      const arr = state.progress[id] = (state.progress[id] || []).slice();
      arr[run.lessonIdx] = Math.max(arr[run.lessonIdx] || 0, stars);
    }
    Object.assign(state, E.updateStreak(state));
    if (CLOUD.queue) {
      CLOUD.queue('lesson', {
        unit_id: run.review ? null : UNITS[run.unitIdx].id, lesson: run.review ? null : run.lessonIdx, review: !!run.review,
        stars, steps: run.total, mistakes: run.mistakes, seconds: Math.round((Date.now() - run.startedAt) / 1000)
      });
    }
    save({ now: true });
    if (CLOUD.flush) CLOUD.flush();
    const after = E.rankFor(state.xp, RANKS);
    const rankUp = after.index > before;
    sfx('win');
    const finishedAll = !run.review && !findNextLesson();
    const headline = rankUp ? `עליתם דרגה: ${after.rank.title}!` : finishedAll ? 'אתם גיבורי אנגלית!' : 'השיעור הושלם!';
    app.replaceChildren(h('div', { class: 'result' },
      h('div', { class: 'big pop' }, rankUp ? after.rank.icon : finishedAll ? '🦸' : '🎉'),
      h('h2', null, headline),
      h('div', { class: 'stars-big' }, '⭐'.repeat(stars) + '☆'.repeat(3 - stars)),
      h('div', { class: 'boxes' },
        h('div', { class: 'box' }, h('b', null, '+' + gained), 'XP'),
        h('div', { class: 'box' }, h('b', null, '📚 ' + wordsKnown()), 'יודעים'),
        h('div', { class: 'box' }, h('b', null, '🔥 ' + state.streak), 'ימים ברצף')),
      h('button', { class: 'btn', onclick: renderHome }, 'המשך')));
    if (opt().readAloud) speakHe(headline);
    else if (rankUp) speak(`Congratulations! You are now a ${after.rank.en}!`);
    run = null;
  }

  function renderFail() {
    sfx('bad');
    const { unitIdx, lessonIdx, review } = run;
    const msg = 'נגמרו הלבבות. זה חלק מהלמידה! נסו שוב — הפעם זה כבר יהיה מוכר יותר.';
    app.replaceChildren(h('div', { class: 'result' },
      h('div', { class: 'big' }, '💔'),
      h('h2', null, 'נגמרו הלבבות'),
      h('p', null, 'זה חלק מהלמידה! נסו שוב — הפעם זה כבר יהיה מוכר יותר.', ' ', heSpeaker(msg)),
      h('button', { class: 'btn', onclick: () => review ? startReview() : startLesson(unitIdx, lessonIdx) }, 'לנסות שוב'),
      h('button', { class: 'btn ghost', onclick: renderHome }, 'חזרה למפה')));
    if (opt().readAloud) speakHe(msg);
    run = null;
  }

  // ---------- Placement test ----------
  // No right/wrong feedback during the test (less stress); the result screen shows each skill.

  let prun = null;      // current placement run: { t, lastSkill }

  function placementTop(pct) {
    return h('div', { class: 'lesson-top' },
      h('button', { class: 'icon-btn', 'aria-label': 'יציאה', onclick: quitPlacement }, '✖'),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 },
        h('div', { style: `width:${pct}%` })));
  }

  function quitPlacement() {
    if (!prun || prun.t.count === 0 || confirm('לצאת מהמבחן? אפשר לעשות אותו שוב מההגדרות.')) { prun = null; keyHandler = null; renderHome(); }
  }

  function renderPlacementIntro() {
    if (synth) synth.cancel();
    run = null;
    const text = 'המבחן עוזר לנו לדעת מאיפה כדאי לכם להתחיל. יש בו כמה חלקים: אותיות, צלילים, קריאה, כתיב, מילים והקשבה. ' +
      'כשמשהו קשה, המבחן מדלג הלאה, אז הוא קצר למי שמתחיל. אין ציון ואין טעויות. אם אתם לא יודעים — לחצו "לא יודע/ת" וממשיכים. הדליקו את הקול 🔊.';
    app.replaceChildren(h('div', { class: 'lesson' },
      placementTop(0),
      h('div', { class: 'stage' },
        h('div', { class: 'intro-card pop' },
          h('div', { style: 'font-size:3rem' }, '🧭'),
          h('div', { class: 'meaning' }, 'מבחן מיקום'),
          h('p', { class: 'tip-text' }, text),
          h('button', { class: 'btn ghost', onclick: () => speakHe(text) }, '🔈 הקראה'))),
      h('div', { class: 'footer' }, h('div', { class: 'actions' },
        h('button', { class: 'btn wide', onclick: startPlacement }, 'מתחילים')))));
    prun = { t: null, lastSkill: null };
    if (opt().readAloud) speakHe(text);
  }

  function startPlacement() {
    prun = { t: P.create(PLACEMENT, UNITS), lastSkill: null };
    nextPlacementStep();
  }

  function nextPlacementStep() {
    const { t } = prun;
    const q = P.current(t);
    if (!q) return finishPlacement();
    const pr = P.progress(t);
    if (pr.skill.key !== prun.lastSkill) { prun.lastSkill = pr.skill.key; return renderSkillIntro(pr); }
    renderPlacementQuestion(q, pr);
  }

  function renderSkillIntro(pr) {
    keyHandler = null;
    const s = pr.skill, pct = Math.round(100 * pr.index / pr.total);
    const btn = h('button', { class: 'btn wide', onclick: () => renderPlacementQuestion(P.current(prun.t), pr) }, 'הבנתי');
    app.replaceChildren(h('div', { class: 'lesson' },
      placementTop(pct),
      h('div', { class: 'stage' },
        h('div', { class: 'intro-card pop' },
          h('div', { class: 'part-label' }, `חלק ${pr.index + 1} מתוך ${pr.total}`),
          h('div', { style: 'font-size:3rem' }, s.icon),
          h('div', { class: 'meaning' }, s.label),
          h('p', { class: 'tip-text' }, s.intro, ' ', heSpeaker(s.intro)))),
      h('div', { class: 'footer' }, h('div', { class: 'actions' }, btn))));
    if (opt().readAloud) speakHe(s.intro);
    btn.focus();
  }

  function renderPlacementQuestion(q, pr) {
    keyHandler = null;
    const s = pr.skill;
    const pct = Math.round(100 * (pr.index + Math.min(0.9, q.level / (s.levels.length + 1))) / pr.total);
    const stage = h('div', { class: 'stage' });
    const footer = h('div', { class: 'footer' });
    app.replaceChildren(h('div', { class: 'lesson placement' }, placementTop(pct), stage, footer));

    const titles = {
      letter: 'איזו אות שמעתם?', sound: 'באיזו אות מתחילה המילה?', pick: 'איך כותבים את המילה ששמעתם?',
      spell: 'הקלידו את המילה ששמעתם', meaning: 'מה הפירוש?', listen: 'מה הפירוש של המשפט?'
    };
    const title = titles[q.mode];
    stage.append(h('div', { class: 'q-title' }, h('span', null, title), heSpeaker(title)));
    if (q.show) stage.append(h('div', { class: 'prompt' }, speakerBtn(q.audio), en(q.show)));
    else stage.append(h('div', { class: 'listen-row' }, speakerBtn(q.audio, { big: true }), speakerBtn(q.audio, { slow: true })));

    let getAnswer;
    const go = h('button', { class: 'btn wide', disabled: true, onclick: () => submit() }, 'המשך');
    const dunno = h('button', { class: 'btn ghost', onclick: () => submit(false) }, 'לא יודע/ת');
    function submit(forced) {
      const correct = forced === false ? false : getAnswer();
      if (correct == null) return;
      P.answer(prun.t, correct);
      nextPlacementStep();
    }

    if (q.type === 'type') {
      const warn = h('div', { class: 'warn hidden' }, '⌨️ המקלדת בעברית — החליפו לאנגלית (🌐 במקלדת)');
      const input = h('input', {
        class: 'answer-input', type: 'text', lang: 'en', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off',
        spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Type in English…', 'aria-label': 'התשובה שלכם באנגלית',
        oninput: () => { warn.classList.toggle('hidden', !/[֐-׿]/.test(input.value)); go.disabled = !input.value.trim(); },
        onkeydown: (e) => { if (e.key === 'Enter' && input.value.trim()) { e.preventDefault(); submit(); } }
      });
      stage.append(input, warn);
      getAnswer = () => input.value.trim() ? E.normalize(input.value) === E.normalize(q.answer) : null;
      setTimeout(() => input.focus(), 50);
    } else {
      let selected = null, options = q.options;
      if (opt().fewerChoices && options.length > 3) { const drop = options.find(o => o !== q.answer); options = options.filter(o => o !== drop); }
      const englishOptions = q.mode !== 'meaning' && q.mode !== 'listen';
      const buttons = options.map((text, i) => {
        const b = h('button', {
          class: 'option', onclick: () => {
            selected = text;
            buttons.forEach(x => x.classList.toggle('selected', x === b));
            go.disabled = false;
          }
        }, h('span', { class: 'opt-num' }, String(i + 1)), englishOptions ? en(text, q.mode === 'letter' || q.mode === 'sound' ? 'letter-opt' : '') : text);
        return b;
      });
      stage.append(h('div', { class: 'options' + (englishOptions && q.mode !== 'pick' ? ' grid' : '') }, buttons));
      getAnswer = () => selected == null ? null : selected === q.answer;
      keyHandler = (e) => { const n = parseInt(e.key, 10); if (n >= 1 && n <= buttons.length) buttons[n - 1].click(); };
    }
    footer.replaceChildren(h('div', { class: 'actions' }, dunno, go));
    const parts = [];
    if (opt().readAloud) parts.push({ text: title, lang: 'he' });
    parts.push({ text: q.audio });
    play(parts);
  }

  function finishPlacement() {
    keyHandler = null;
    const res = P.result(prun.t, UNITS);
    // A retake never locks units that were already open.
    const before = new Set(testedOut());
    res.testedOut = UNITS.map(u => u.id).filter(id => before.has(id) || res.testedOut.includes(id));
    state.placement = res;
    save({ now: true });
    const skills = prun.t.skills;
    const skippedKeys = new Set(prun.t.log.filter(l => l.skipped).map(l => l.skill));
    prun = null;
    sfx('win');
    const start = UNITS.find(u => !res.testedOut.includes(u.id));
    const rows = skills.map(s => {
      const lvl = res.levels[s.key] || 0;
      const desc = lvl ? s.levels[lvl - 1].name : skippedKeys.has(s.key) ? 'נגיע לזה בהמשך' : 'מתחילים מכאן';
      return h('div', { class: 'skill' },
        h('span', { class: 'skill-name' }, s.icon, ' ', s.label),
        h('div', { class: 'skill-bar', title: `${lvl}/${s.levels.length}` }, h('div', { style: `width:${Math.round(100 * lvl / s.levels.length)}%` })),
        h('span', { class: 'skill-num small' }, desc));
    });
    const headline = res.testedOut.length
      ? `מעולה! דילגתם על ${res.testedOut.length} שלבים. מתחילים מ: ${start ? start.title : 'השלב האחרון'}`
      : 'מעולה! עכשיו אנחנו יודעים מאיפה להתחיל. מתחילים מההתחלה, צעד אחרי צעד.';
    app.replaceChildren(h('div', { class: 'result' },
      h('div', { class: 'big pop' }, '🧭'),
      h('h2', null, 'סיימתם את מבחן המיקום'),
      h('p', null, headline, ' ', heSpeaker(headline)),
      h('div', { class: 'skills placement-result' }, rows),
      h('button', { class: 'btn', onclick: renderHome }, 'יאללה!')));
    if (opt().readAloud) speakHe(headline);
  }

  // ---------- Keyboard shortcuts ----------
  // Enter = press the main footer button (check / continue); 1-4 = pick an option.
  document.addEventListener('keydown', (e) => {
    if (!run && !prun) return;
    if (e.key === 'Enter') {
      if (e.target.tagName === 'INPUT') return; // the input submits itself
      e.preventDefault();
      const main = app.querySelector('.footer .actions .btn:not(.ghost)');
      if (main && !main.disabled) main.click();
      return;
    }
    if (keyHandler && e.target.tagName !== 'INPUT') keyHandler(e);
  });

  // ---------- Boot ----------

  async function loadContent() {
    const get = async (path) => {
      const r = await fetch(path, { cache: 'no-cache' });
      if (!r.ok) throw new Error(path + ': HTTP ' + r.status);
      return r.json();
    };
    const [course, items] = await Promise.all([get('content/course.json'), get('content/items.json')]);
    const c = E.resolveCourse(course, items);
    UNITS = c.units; RANKS = c.ranks; BY_ID = c.byId;
    // The placement test is optional: the game still works if its bank can't load.
    try { PLACEMENT = P ? await get('content/placement.json') : null; P.resolveSkills(PLACEMENT, UNITS); } catch (e) { PLACEMENT = null; }
  }

  async function boot() {
    try {
      await loadContent();
    } catch (e) {
      app.replaceChildren(h('div', { class: 'result' },
        h('div', { class: 'big' }, '📡'),
        h('h2', null, 'לא הצלחנו לטעון את התוכן'),
        h('p', null, location.protocol === 'file:'
          ? 'צריך להריץ את המשחק דרך שרת (למשל npm start) ולא לפתוח את הקובץ ישירות.'
          : 'בדקו את החיבור לאינטרנט ונסו שוב.'),
        h('button', { class: 'btn', onclick: () => location.reload() }, 'לנסות שוב')));
      return;
    }
    state = load();
    // Persist migrations locally without touching savedAt (so a newer save on the server still wins).
    try { localStorage.setItem(storeKey(), JSON.stringify(state)); } catch (e) { /* private mode */ }
    applyDisplay();
    const classCode = new URLSearchParams(location.search).get('class');
    if (classCode && CLOUD.enabled && !CLOUD.profile()) renderAccount('join', classCode.toUpperCase().slice(0, 6));
    else renderHome();
    if (CLOUD.profile()) syncOnStart();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
    }
  }

  // Hook for automated tests.
  window.Z2H_APP = { getState: () => state, getRun: () => run, getPlacement: () => prun, renderHome, renderAccount, units: () => UNITS, opt: () => opt() };

  boot();
})();
