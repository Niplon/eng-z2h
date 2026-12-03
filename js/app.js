/* UI layer: rendering, audio (text-to-speech), microphone (speech recognition), persistence. */
(function () {
  'use strict';
  const { UNITS, RANKS } = window.Z2H_DATA;
  const E = window.Z2H_ENGINE;
  const app = document.getElementById('app');
  const STORE_KEY = 'z2h-state-v1';
  const MAX_HEARTS = 5;

  // ---------- Persistence ----------

  const defaultState = () => ({
    xp: 0, progress: {}, streak: 0, lastDay: null, weak: {},
    settings: { speech: true, sound: true, rate: 0.85 }
  });

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && typeof s === 'object') {
        const d = defaultState();
        return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
      }
    } catch (e) { /* corrupted storage -> start fresh */ }
    return defaultState();
  }
  let state = load();
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } };

  const ITEM_BY_EN = new Map();
  UNITS.forEach(u => u.items.forEach(it => ITEM_BY_EN.set(it.en, { ...it, unit: u.id })));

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

  // ---------- Audio: text to speech ----------

  const synth = window.speechSynthesis;
  let enVoice = null;
  function pickVoice() {
    if (!synth) return;
    const voices = synth.getVoices().filter(v => /^en[-_]/i.test(v.lang));
    enVoice = voices.find(v => /en[-_]US/i.test(v.lang) && /google|natural|samantha|aria|jenny/i.test(v.name))
      || voices.find(v => /en[-_]US/i.test(v.lang)) || voices[0] || null;
  }
  if (synth) { pickVoice(); synth.onvoiceschanged = pickVoice; }

  function speak(text, slow) {
    if (!synth || !text) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    if (enVoice) u.voice = enVoice;
    u.rate = slow ? 0.55 : state.settings.rate;
    synth.speak(u);
  }

  const speakerBtn = (text, opts = {}) => h('button', {
    class: 'speaker' + (opts.big ? ' big' : '') + (opts.slow ? ' slow' : ''),
    'aria-label': opts.slow ? 'השמע לאט' : 'השמע',
    title: opts.slow ? 'לאט' : 'השמע',
    onclick: (e) => { e.preventDefault(); speak(text, opts.slow); }
  }, opts.slow ? '🐢' : '🔊');

  // ---------- Sound effects (WebAudio beeps, no files needed) ----------

  let actx = null;
  function sfx(kind) {
    if (!state.settings.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const notes = kind === 'ok' ? [660, 880] : kind === 'win' ? [523, 659, 784, 1047] : [220, 180];
      notes.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = kind === 'bad' ? 'sawtooth' : 'sine';
        o.frequency.value = f;
        const t = actx.currentTime + i * 0.1;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.15, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(g).connect(actx.destination);
        o.start(t); o.stop(t + 0.2);
      });
    } catch (e) { /* audio not available */ }
  }

  // ---------- Microphone: speech recognition ----------

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const speechAvailable = () => !!Recognition && state.settings.speech;

  // ---------- Home screen ----------

  function renderHome() {
    if (synth) synth.cancel();
    const r = E.rankFor(state.xp, RANKS);
    const weakCount = Object.keys(state.weak).length;
    const completed = UNITS.reduce((n, u) => n + (state.progress[u.id] || []).filter(Boolean).length, 0);
    const total = UNITS.length * E.LESSONS_PER_UNIT;

    const top = h('div', { class: 'topbar' },
      h('div', { class: 'row' },
        h('div', { class: 'rank' },
          h('span', { class: 'badge' }, r.rank.icon),
          h('div', null,
            h('div', { class: 'name' }, r.rank.title, ' · ', en(r.rank.en)),
            h('div', { class: 'sub' }, r.next ? `עוד ${r.next.xp - state.xp} XP לדרגת "${r.next.title}"` : 'הגעת לפסגה! 🏆'))),
        h('div', { class: 'stats' },
          h('span', { title: 'רצף ימים' }, '🔥 ', state.streak || 0),
          h('span', { title: 'נקודות ניסיון' }, '⭐ ', state.xp))),
      h('div', { class: 'xpbar' }, h('div', { style: `width:${Math.round(r.progress * 100)}%` })));

    const home = h('div', { class: 'home' });

    // Welcome / continue card
    const next = findNextLesson();
    home.appendChild(h('div', { class: 'hero-card' },
      h('div', { style: 'font-size:2.4rem' }, completed === 0 ? '👋' : '💪'),
      h('div', { style: 'flex:1' },
        h('h2', null, completed === 0 ? 'ברוכים הבאים! מתחילים מאפס' : `השלמת ${completed} מתוך ${total} שיעורים`),
        h('p', null, 'קוראים, מקשיבים, מקלידים ומדברים — עד שהופכים לגיבורי אנגלית.')),
      next && h('button', { class: 'btn', onclick: () => startLesson(next.u, next.l) }, completed === 0 ? 'יאללה!' : 'המשך')));

    if (weakCount >= 3) {
      home.appendChild(h('div', { class: 'hero-card' },
        h('div', { style: 'font-size:2.2rem' }, '🧠'),
        h('div', { style: 'flex:1' }, h('h2', null, 'חזרה על טעויות'), h('p', null, `${weakCount} מילים ומשפטים שכדאי לחזק`)),
        h('button', { class: 'btn ok', onclick: startReview }, 'חזרה')));
    }

    UNITS.forEach((unit, ui) => {
      const stars = state.progress[unit.id] || [];
      const unitOpen = E.isUnlocked(state.progress, UNITS, ui, 0);
      const tip = h('div', { class: 'tip hidden' }, '💡 ', unit.tip);
      const nodes = [];
      for (let li = 0; li < E.LESSONS_PER_UNIT; li++) {
        const open = E.isUnlocked(state.progress, UNITS, ui, li);
        const s = stars[li] || 0;
        const isCurrent = next && next.u === ui && next.l === li;
        nodes.push(h('button', {
          class: 'lesson-node' + (s ? ' done' : '') + (isCurrent ? ' current' : ''),
          disabled: !open, onclick: () => startLesson(ui, li),
          'aria-label': `${unit.title} — ${E.LESSON_NAMES[li]}`
        },
          h('span', { class: 'circle' }, !open ? '🔒' : li === 2 ? '🏆' : li === 0 ? '📖' : '✏️'),
          h('span', { class: 'label' }, E.LESSON_NAMES[li]),
          h('span', { class: 'stars' }, s ? '⭐'.repeat(s) : '')));
      }
      home.appendChild(h('section', { class: 'unit' + (unitOpen ? '' : ' locked') },
        h('header', null,
          h('span', { class: 'ic' }, unit.icon),
          h('h3', null, unit.title),
          h('span', { class: 'num' }, `שלב ${ui + 1}`),
          h('button', { class: 'icon-btn', title: 'טיפ', 'aria-label': 'טיפ', onclick: () => tip.classList.toggle('hidden') }, '💡')),
        h('div', { class: 'lessons' }, nodes),
        tip));
    });

    home.appendChild(renderSettings());
    app.replaceChildren(top, home);
    const cur = app.querySelector('.lesson-node.current');
    if (cur && completed > 0) cur.scrollIntoView({ block: 'center' });
  }

  function renderSettings() {
    const toggle = (key, label) => h('label', null, label,
      h('input', { type: 'checkbox', checked: state.settings[key], onchange: (e) => { state.settings[key] = e.target.checked; save(); } }));
    return h('section', { class: 'settings' },
      h('h3', null, '⚙️ הגדרות'),
      toggle('speech', Recognition ? 'תרגילי דיבור (מיקרופון)' : 'תרגילי דיבור (לא נתמך בדפדפן הזה — נסו Chrome)'),
      toggle('sound', 'צלילי משחק'),
      h('label', null, 'מהירות הקראה',
        h('input', {
          type: 'range', min: '0.5', max: '1.2', step: '0.05', value: state.settings.rate,
          onchange: (e) => { state.settings.rate = parseFloat(e.target.value); save(); speak('Hello, how are you?'); }
        })),
      h('label', null, 'איפוס התקדמות',
        h('button', {
          class: 'btn ghost danger', onclick: () => {
            if (confirm('למחוק את כל ההתקדמות ולהתחיל מאפס?')) { state = defaultState(); save(); renderHome(); }
          }
        }, 'איפוס')));
  }

  function findNextLesson() {
    for (let u = 0; u < UNITS.length; u++) {
      for (let l = 0; l < E.LESSONS_PER_UNIT; l++) {
        if (!((state.progress[UNITS[u].id] || [])[l])) return E.isUnlocked(state.progress, UNITS, u, l) ? { u, l } : null;
      }
    }
    return null;
  }

  // ---------- Lesson flow ----------

  let run = null; // current lesson run

  function poolFor(unit) {
    // Distractors from neighbouring units of the same kind make wrong answers plausible.
    return UNITS.filter(u => u !== unit && u.kind === unit.kind).flatMap(u => u.items);
  }

  function startLesson(ui, li) {
    const unit = UNITS[ui];
    const exercises = E.buildLesson(unit, li, { speech: speechAvailable(), pool: poolFor(unit) });
    beginRun({ unitIdx: ui, lessonIdx: li, title: unit.title, kind: unit.kind, exercises });
  }

  function startReview() {
    const items = Object.keys(state.weak).map(k => ITEM_BY_EN.get(k)).filter(Boolean);
    const exercises = E.buildReview(items, { speech: speechAvailable(), pool: UNITS.flatMap(u => u.items) });
    beginRun({ review: true, title: 'חזרה', kind: 'mixed', exercises });
  }

  function beginRun(r) {
    run = { ...r, queue: r.exercises.slice(), done: 0, total: r.exercises.length, mistakes: 0, hearts: MAX_HEARTS, retried: new Set() };
    nextExercise();
  }

  function nextExercise() {
    if (run.hearts <= 0) return renderFail();
    if (!run.queue.length) return finishLesson();
    renderExercise(run.queue[0]);
  }

  function quitLesson() {
    if (run.done === 0 || confirm('לצאת מהשיעור? ההתקדמות בשיעור הזה לא תישמר.')) { run = null; renderHome(); }
  }

  function markWeak(item, wrong) {
    if (!item || !ITEM_BY_EN.has(item.en)) return;
    if (wrong) state.weak[item.en] = (state.weak[item.en] || 0) + 1;
    else if (run.review && state.weak[item.en]) {
      state.weak[item.en] -= 1;
      if (state.weak[item.en] <= 0) delete state.weak[item.en];
    }
  }

  /** Lesson shell: progress bar + hearts, a stage for the exercise, and a footer for the check button / feedback. */
  function shell() {
    const pct = Math.round((run.done / run.total) * 100);
    const stage = h('div', { class: 'stage' });
    const footer = h('div', { class: 'footer' });
    app.replaceChildren(h('div', { class: 'lesson' },
      h('div', { class: 'lesson-top' },
        h('button', { class: 'icon-btn', 'aria-label': 'יציאה', onclick: quitLesson }, '✖'),
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('div', { style: `width:${pct}%` })),
        h('span', { class: 'hearts', title: 'לבבות' }, '❤️ ', run.hearts)),
      stage, footer));
    return { stage, footer };
  }

  /**
   * Show the check button. `getAnswer` returns null when nothing is entered yet,
   * otherwise { result: 'correct'|'typo'|'wrong', shown?: string }.
   */
  function checkFooter(footer, ex, getAnswer, extra) {
    const btn = h('button', { class: 'btn wide', disabled: true, onclick: submit }, 'בדיקה');
    footer.replaceChildren(h('div', { class: 'actions' }, extra, btn));
    function submit() {
      const a = getAnswer();
      if (a) resolve(ex, a.result, a);
    }
    return {
      refresh: () => { btn.disabled = !getAnswer(); },
      submit
    };
  }

  function resolve(ex, result, info = {}) {
    const { footer } = run.view;
    const ok = result !== 'wrong';
    run.queue.shift();
    if (ok) {
      run.done += 1;
      sfx('ok');
    } else {
      run.mistakes += 1;
      run.hearts -= 1;
      sfx('bad');
      // Retry each wrong exercise once at the end of the lesson.
      if (!run.retried.has(ex)) { run.retried.add(ex); run.queue.push(ex); run.total += 1; }
      else run.done += 1;
    }
    markWeak(ex.item, !ok);
    save();
    app.querySelector('.hearts').replaceChildren('❤️ ', String(run.hearts));
    app.querySelector('.progress > div').style.width = Math.round((run.done / run.total) * 100) + '%';

    const praise = ['מעולה!', 'כל הכבוד!', 'נהדר!', 'מצוין!', 'יפה מאוד!'];
    const title = result === 'correct' ? praise[Math.floor(Math.random() * praise.length)]
      : result === 'typo' ? 'כמעט מושלם! שימו לב לאיות:' : 'לא נורא, ככה לומדים:';
    const showAnswer = result !== 'correct' || ex.type === 'speak';
    footer.className = 'footer ' + (ok ? 'ok' : 'bad');
    const cont = h('button', { class: 'btn wide ' + (ok ? 'ok' : 'bad'), onclick: nextExercise }, 'המשך');
    footer.replaceChildren(
      h('div', { class: 'feedback' },
        h('div', { style: 'font-size:2rem' }, ok ? '✅' : '❌'),
        h('div', { style: 'flex:1' },
          h('div', { class: 'title' }, title),
          showAnswer && ex.item && h('div', { class: 'detail' }, en(ex.item.en),
            h('span', { style: 'color:var(--muted)' }, ' — ', ex.item.he)),
          info.heard && h('div', { class: 'detail', style: 'color:var(--muted)' }, 'שמעתי: ', en(info.heard))),
        ex.item && speakerBtn(ex.item.en)),
      h('div', { class: 'actions' }, cont));
    if (ex.item && (result !== 'correct' || ex.type === 'type')) speak(ex.item.en);
    cont.focus();
  }

  function renderExercise(ex) {
    keyHandler = null;
    const view = shell();
    run.view = view;
    const fn = { intro: exIntro, choose: exChoose, type: exType, build: exBuild, match: exMatch, speak: exSpeak }[ex.type];
    fn(ex, view);
  }

  // ----- Intro card: a new word/sentence -----
  function exIntro(ex, { stage, footer }) {
    const it = ex.item;
    stage.append(
      h('div', { class: 'q-title' }, { letters: 'אות חדשה', sentences: 'משפט חדש' }[run.kind] || 'מילה חדשה'),
      h('div', { class: 'intro-card pop' },
        h('span', { class: 'badge-new' }, 'חדש!'),
        h('div', { class: 'word en', lang: 'en' }, run.kind === 'letters' ? `${it.en} ${it.en.toLowerCase()}` : it.en),
        it.say && h('div', { class: 'say' }, 'נשמע כמו: ', it.say),
        h('div', { class: 'meaning' }, it.he),
        h('div', { class: 'listen-row' }, speakerBtn(it.en, { big: true }), speakerBtn(it.en, { slow: true }))));
    const btn = h('button', { class: 'btn wide', onclick: () => { run.queue.shift(); run.done += 1; nextExercise(); } }, 'הבנתי, המשך');
    footer.replaceChildren(h('div', { class: 'actions' }, btn));
    speak(it.en);
    btn.focus();
  }

  // ----- Multiple choice -----
  function exChoose(ex, { stage, footer }) {
    const it = ex.item;
    let selected = null;
    const titles = {
      en2he: 'מה הפירוש?', he2en: run.kind === 'letters' ? 'איזו אות זו?' : 'איך אומרים באנגלית?', listen: 'הקשיבו ובחרו את הפירוש'
    };
    stage.appendChild(h('div', { class: 'q-title' }, titles[ex.dir]));
    if (ex.dir === 'listen') {
      stage.appendChild(h('div', { class: 'listen-row' }, speakerBtn(it.en, { big: true }), speakerBtn(it.en, { slow: true })));
      speak(it.en);
    } else if (ex.dir === 'en2he') {
      stage.appendChild(h('div', { class: 'prompt' }, speakerBtn(it.en), en(it.en)));
      speak(it.en);
    } else {
      stage.appendChild(h('div', { class: 'prompt' }, run.kind === 'letters' ? 'האות שנשמעת: ' + it.say : it.he));
    }
    const ctl = checkFooter(footer, ex, () => selected == null ? null : { result: selected === ex.answer ? 'correct' : 'wrong' });
    const buttons = ex.options.map((opt, i) => {
      const b = h('button', {
        class: 'option', onclick: () => {
          selected = opt;
          buttons.forEach(x => x.classList.toggle('selected', x === b));
          if (ex.dir === 'he2en') speak(opt);
          ctl.refresh();
        }
      }, h('span', { style: 'color:var(--muted);margin-inline-end:8px' }, String(i + 1)), ex.dir === 'he2en' ? en(opt) : opt);
      return b;
    });
    stage.appendChild(h('div', { class: 'options' }, buttons));
    keyHandler = (e) => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= buttons.length) buttons[n - 1].click();
    };
  }

  // ----- Typing (translate or dictation) -----
  function exType(ex, { stage, footer }) {
    const it = ex.item;
    if (ex.dir === 'listen') {
      stage.append(h('div', { class: 'q-title' }, 'הקלידו באנגלית את מה שאתם שומעים'),
        h('div', { class: 'listen-row' }, speakerBtn(it.en, { big: true }), speakerBtn(it.en, { slow: true })));
      speak(it.en);
    } else {
      stage.append(h('div', { class: 'q-title' }, 'תרגמו לאנגלית'), h('div', { class: 'prompt' }, it.he));
    }
    const warn = h('div', { class: 'warn hidden' }, '⌨️ המקלדת בעברית — החליפו לאנגלית (Alt+Shift / 🌐)');
    const input = h('input', {
      class: 'answer-input', type: 'text', lang: 'en', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      placeholder: 'Type in English…', 'aria-label': 'התשובה שלכם באנגלית',
      oninput: () => { warn.classList.toggle('hidden', !/[֐-׿]/.test(input.value)); ctl.refresh(); },
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); ctl.submit(); } }
    });
    stage.append(input, warn);
    const ctl = checkFooter(footer, ex, () => input.value.trim() ? { result: E.checkTyped(input.value, ex.answer) } : null,
      h('button', { class: 'btn ghost', onclick: () => resolve(ex, 'wrong') }, 'לא יודע'));
    setTimeout(() => input.focus(), 50);
  }

  // ----- Sentence building with word tiles -----
  function exBuild(ex, { stage, footer }) {
    const it = ex.item;
    stage.appendChild(h('div', { class: 'q-title' }, ex.listen ? 'הקשיבו וסדרו את המילים' : 'סדרו את המשפט באנגלית'));
    if (ex.listen) {
      stage.appendChild(h('div', { class: 'listen-row' }, speakerBtn(it.en, { big: true }), speakerBtn(it.en, { slow: true })));
      speak(it.en);
    } else {
      stage.appendChild(h('div', { class: 'prompt' }, it.he));
    }
    const answer = h('div', { class: 'build-answer', 'aria-label': 'התשובה שלכם' });
    const bank = h('div', { class: 'build-bank' });
    const chosen = [];
    const ctl = checkFooter(footer, ex, () => chosen.length
      ? { result: E.normalize(chosen.map(c => c.word).join(' ')) === E.normalize(ex.answer) ? 'correct' : 'wrong' }
      : null);
    ex.tiles.forEach(word => {
      const tile = h('button', { class: 'tile en', lang: 'en' }, word);
      tile.addEventListener('click', () => {
        if (tile.classList.contains('used')) return;
        tile.classList.add('used');
        const entry = { word, tile };
        const placed = h('button', { class: 'tile en pop', lang: 'en' }, word);
        placed.addEventListener('click', () => {
          chosen.splice(chosen.indexOf(entry), 1);
          placed.remove();
          tile.classList.remove('used');
          ctl.refresh();
        });
        entry.placed = placed;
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
    stage.appendChild(h('div', { class: 'q-title' }, 'התאימו בין הזוגות'));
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
        if (matched === ex.pairs.length) {
          footer.replaceChildren();
          // Matching is forgiving: up to 2 slips still counts as a pass.
          resolve({ ...ex, item: null }, errors <= 2 ? 'correct' : 'wrong');
        }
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

  // ----- Speaking -----
  function exSpeak(ex, { stage, footer }) {
    const it = ex.item;
    stage.append(
      h('div', { class: 'q-title' }, 'אמרו בקול באנגלית'),
      h('div', { class: 'prompt' }, speakerBtn(it.en), en(it.en), it.say ? h('div', { class: 'say' }, 'נשמע כמו: ', it.say) : h('div', { class: 'say' }, it.he)));
    const heard = h('div', { class: 'heard' }, 'לחצו על המיקרופון ודברו');
    const mic = h('button', { class: 'mic', 'aria-label': 'הקלטה' }, '🎤');
    stage.append(mic, heard);
    let tries = 0, rec = null;

    const skip = () => { // No penalty: speaking can be skipped (noisy place, no mic, etc.)
      if (rec) try { rec.abort(); } catch (e) { /* ignore */ }
      run.queue.shift(); run.total -= 1; nextExercise();
    };
    footer.replaceChildren(h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: skip }, 'לא יכול לדבר עכשיו')));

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
          heard.textContent = 'אין גישה למיקרופון. אפשרו גישה בדפדפן או כבו תרגילי דיבור בהגדרות.';
        } else if (e.error === 'no-speech') heard.textContent = 'לא שמעתי כלום — נסו שוב, קצת יותר חזק 🙂';
        else heard.textContent = 'משהו השתבש עם ההקלטה, נסו שוב.';
      };
      rec.onend = () => {
        mic.classList.remove('listening');
        rec = null;
        const alts = finalAlts || (lastText ? [lastText] : null);
        if (!alts) return;
        tries += 1;
        const score = E.speechScore(alts, ex.answer);
        if (score >= E.SPEECH_PASS) resolve(ex, 'correct', { heard: alts[0] });
        else if (tries >= 3) resolve(ex, 'wrong', { heard: alts[0] });
        else {
          sfx('bad');
          heard.replaceChildren(`כמעט (${Math.round(score * 100)}%)! שמעתי: `, en(alts[0]), ` — נסו שוב (${3 - tries} ניסיונות)`);
          mic.classList.add('shake'); setTimeout(() => mic.classList.remove('shake'), 400);
        }
      };
      try { rec.start(); } catch (e) { mic.classList.remove('listening'); rec = null; }
    });
  }

  // ---------- End of lesson ----------

  function finishLesson() {
    const stars = E.starsFor(run.mistakes);
    const gained = E.xpFor(run.exercises.length, run.mistakes);
    const before = E.rankFor(state.xp, RANKS).index;
    state.xp += gained;
    if (!run.review) {
      const arr = state.progress[UNITS[run.unitIdx].id] = (state.progress[UNITS[run.unitIdx].id] || []).slice();
      arr[run.lessonIdx] = Math.max(arr[run.lessonIdx] || 0, stars);
    }
    Object.assign(state, E.updateStreak(state));
    save();
    const after = E.rankFor(state.xp, RANKS);
    const rankUp = after.index > before;
    sfx('win');
    const finishedAll = !run.review && !findNextLesson();
    app.replaceChildren(h('div', { class: 'result' },
      h('div', { class: 'big pop' }, rankUp ? after.rank.icon : finishedAll ? '🦸' : '🎉'),
      h('h2', null, rankUp ? `עליתם דרגה: ${after.rank.title}!` : finishedAll ? 'אתם גיבורי אנגלית! 🏆' : 'השיעור הושלם!'),
      h('div', { class: 'stars-big' }, '⭐'.repeat(stars) + '☆'.repeat(3 - stars)),
      h('div', { class: 'boxes' },
        h('div', { class: 'box' }, h('b', null, '+' + gained), 'XP'),
        h('div', { class: 'box' }, h('b', null, '🔥 ' + state.streak), 'ימים ברצף'),
        h('div', { class: 'box' }, h('b', null, run.mistakes), 'טעויות')),
      h('button', { class: 'btn', onclick: renderHome }, 'המשך')));
    if (rankUp) speak(`Congratulations! You are now a ${after.rank.en}!`);
    run = null;
  }

  function renderFail() {
    sfx('bad');
    const { unitIdx, lessonIdx, review } = run;
    app.replaceChildren(h('div', { class: 'result' },
      h('div', { class: 'big' }, '💔'),
      h('h2', null, 'נגמרו הלבבות'),
      h('p', null, 'זה חלק מהלמידה! נסו שוב — הפעם זה כבר יהיה מוכר יותר.'),
      h('button', { class: 'btn', onclick: () => review ? startReview() : startLesson(unitIdx, lessonIdx) }, 'לנסות שוב'),
      h('button', { class: 'btn ghost', onclick: renderHome }, 'חזרה למפה')));
    run = null;
  }

  // ---------- Keyboard shortcuts for exercises ----------
  // Enter = press the main footer button (check / continue); 1-4 = pick an option.
  let keyHandler = null;
  document.addEventListener('keydown', (e) => {
    if (!run) return;
    if (e.key === 'Enter') {
      if (e.target.tagName === 'INPUT') return; // the input submits itself
      e.preventDefault();
      const main = app.querySelector('.footer .actions .btn:not(.ghost)');
      if (main && !main.disabled) main.click();
      return;
    }
    if (keyHandler && e.target.tagName !== 'INPUT') keyHandler(e);
  });

  // Expose a tiny hook for automated tests.
  window.Z2H_APP = { getState: () => state, getRun: () => run, renderHome };

  renderHome();
})();
