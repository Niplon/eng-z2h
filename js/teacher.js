/* Teacher dashboard: classes, join codes, roster, per-student progress, accommodations, insights, CSV. */
(function () {
  'use strict';
  const E = window.Z2H_ENGINE;
  const cfg = window.Z2H_CONFIG || {};
  const app = document.getElementById('app');
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { storageKey: 'z2h-teacher-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  const STUDENT_URL = new URL('./', location.href).href;
  const DAY = 86400000;

  let UNITS = [], BY_ID = new Map(), PSKILLS = [], me = null;

  // ---------- helpers ----------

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
  const en = t => h('span', { class: 'en', lang: 'en' }, t);
  const msgEl = () => h('div', { role: 'status' });
  const setMsg = (el, text, ok) => { el.className = ok ? 'success' : 'error'; el.textContent = text; };

  // Calendar day on the teacher's device (not UTC), e.g. "2026-12-05".
  const localDay = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  // Minutes for display: under a minute of practice shows as "<1", not 0.
  const fmtMin = m => (m > 0 && m < 1 ? '\u2066<1\u2069' : String(Math.round(m || 0)));
  const mistakes = n => (n === 1 ? 'טעות אחת' : `${n} טעויות`);
  function ago(ts) {
    if (!ts) return 'אף פעם';
    const d = Math.round((new Date(localDay(Date.now()) + 'T12:00') - new Date(localDay(ts) + 'T12:00')) / DAY);
    if (d <= 0) return 'היום';
    if (d === 1) return 'אתמול';
    if (d < 30) return `לפני ${d} ימים`;
    return new Date(ts).toLocaleDateString('he-IL');
  }
  function activityDot(ts) {
    if (!ts) return 'gray';
    const d = (Date.now() - new Date(ts).getTime()) / DAY;
    return d < 2 ? 'green' : d < 7 ? 'amber' : 'red';
  }

  const SKILLS = [['letters', 'אותיות'], ['vocabulary', 'אוצר מילים'], ['listening', 'הבנת הנשמע'],
    ['reading', 'קריאה'], ['writing', 'כתיבה'], ['speaking', 'דיבור']];

  function currentUnit(state) {
    if (!state || !state.progress) return 'עוד לא התחיל';
    const skipped = [...((state.placement && state.placement.testedOut) || []), ...(state.testOut || [])];
    for (const u of UNITS) {
      if (skipped.includes(u.id)) continue;
      const p = state.progress[u.id] || [];
      for (let l = 0; l < E.lessonCount(u); l++) if (!p[l]) return `${u.icon} ${u.title}`;
    }
    return '🏆 סיים את כל המסלול';
  }

  /** Placement test result for one student (from their synced save). */
  function placementCard(state) {
    const pl = state && state.placement;
    const body = !pl ? h('p', { class: 'muted' }, 'עוד לא עשה את מבחן המיקום.')
      : pl.skipped ? h('p', { class: 'muted' }, 'בחר להתחיל מההתחלה בלי מבחן מיקום (' + ago(pl.at) + ').')
      : [
        h('p', { class: 'muted small' }, `נבחן ${ago(pl.at)} · ${pl.questions || 0} שאלות · `,
          pl.testedOut.length ? `דילג על ${pl.testedOut.length} שלבים (עד ${unitName(pl.testedOut[pl.testedOut.length - 1])})` : 'מתחיל מהשלב הראשון'),
        h('div', { class: 'bars placement-bars' }, PSKILLS.map(sk => {
          const lvl = (pl.levels || {})[sk.key] || 0, max = (pl.max || {})[sk.key] || sk.levels.length;
          return h('div', { class: 'bar-row' }, h('span', null, sk.icon, ' ', sk.label),
            h('div', { class: 'bar' }, h('div', { style: `width:${Math.round(100 * lvl / max)}%` })),
            h('span', { class: 'muted small' }, lvl ? `${lvl}/${max} · ${sk.levels[lvl - 1].name}` : `0/${max}`));
        }))
      ];
    return h('div', { class: 'card' }, h('h2', null, '🧭 מבחן מיקום'), body);
  }
  const unitName = id => { const u = UNITS.find(x => x.id === id); return u ? `${u.icon} ${u.title}` : id; };
  const placementSummary = state => {
    const pl = state && state.placement;
    if (!pl) return '';
    if (pl.skipped) return 'דילג';
    return PSKILLS.map(sk => `${sk.label} ${(pl.levels || {})[sk.key] || 0}/${sk.levels.length}`).join('; ');
  };

  const ACC = [
    ['readAloud', 'הקראת הוראות בעברית'],
    ['fewerChoices', 'פחות אפשרויות (3 במקום 4)'],
    ['hearts', 'מצב אתגר עם לבבות'],
    ['showSay', 'הגייה באותיות עבריות'],
    ['translation', 'תרגילי תרגום'],
    ['speech', 'תרגילי דיבור'],
    ['readable', 'ריווח קריאה מוגדל']
  ];

  /** Editor for an accommodations object. Unset = the student chooses. */
  function accEditor(current, onSave) {
    const selects = {};
    const rows = ACC.map(([key, label]) => {
      const v = current[key];
      const sel = h('select', { 'aria-label': label },
        h('option', { value: '', selected: v == null }, 'התלמיד בוחר'),
        h('option', { value: 'true', selected: v === true }, 'מופעל'),
        h('option', { value: 'false', selected: v === false }, 'כבוי'));
      selects[key] = sel;
      return h('div', { class: 'acc-row' }, h('span', null, label), sel);
    });
    const font = h('select', { 'aria-label': 'גודל טקסט' },
      [['', 'התלמיד בוחר'], ['1', 'רגיל'], ['1.15', 'גדול'], ['1.3', 'גדול מאוד']].map(([v, l]) =>
        h('option', { value: v, selected: String(current.fontScale ?? '') === v }, l)));
    rows.push(h('div', { class: 'acc-row' }, h('span', null, 'גודל טקסט'), font));
    const msg = msgEl();
    const btn = h('button', {
      class: 'btn small', onclick: async () => {
        const out = {};
        for (const [key] of ACC) if (selects[key].value) out[key] = selects[key].value === 'true';
        if (font.value) out.fontScale = parseFloat(font.value);
        btn.disabled = true;
        const err = await onSave(out);
        btn.disabled = false;
        setMsg(msg, err ? 'השמירה נכשלה: ' + err : 'נשמר ✓', !err);
      }
    }, 'שמירה');
    return h('div', { class: 'acc-grid' }, rows, h('div', { class: 'row-wrap' }, btn, msg));
  }

  function download(name, text) {
    const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }
  const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  // ---------- layout ----------

  function shell(title, back) {
    const main = h('main', { class: 't-main' });
    app.replaceChildren(
      h('header', { class: 't-top' },
        back && h('a', { href: back, class: 'btn ghost small', 'aria-label': 'חזרה' }, '→'),
        h('h1', null, title),
        me && h('span', { class: 'small', style: 'opacity:.8' }, me.display_name),
        me && h('button', { class: 'btn ghost small', onclick: logout }, 'יציאה')),
      main);
    return main;
  }

  function loading(main) { main.replaceChildren(h('div', { class: 'card muted' }, 'טוען…')); }

  function fail(main, error) {
    main.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'error' }, 'משהו השתבש: ', String(error && error.message || error)),
      h('button', { class: 'btn small', onclick: route }, 'לנסות שוב')));
  }

  // ---------- auth ----------

  const AUTH_ERRORS = [
    [/invalid login credentials/i, 'המייל או הסיסמה לא נכונים.'],
    [/email not confirmed/i, 'צריך לאשר את כתובת המייל — חפשו את המייל מ-Supabase (גם בספאם).'],
    [/already registered|already exists/i, 'כבר יש חשבון עם המייל הזה. נסו להתחבר.'],
    [/password should be at least|weak password/i, 'הסיסמה קצרה או חלשה מדי (לפחות 8 תווים).'],
    [/rate limit|too many/i, 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.'],
    [/fetch|network/i, 'אין חיבור לשרת. בדקו את האינטרנט.']
  ];
  const authError = e => (AUTH_ERRORS.find(([re]) => re.test(e.message || '')) || [null, e.message || 'שגיאה'])[1];
  const redirectTo = () => location.href.split('#')[0].split('?')[0];

  function renderAuth(mode) {
    me = null;
    const main = shell('לוח מורה — Zero to Hero');
    const email = h('input', { class: 't-input', type: 'email', autocomplete: 'email', placeholder: 'מייל', dir: 'ltr', required: true });
    const pass = h('input', { class: 't-input', type: 'password', autocomplete: mode === 'signup' ? 'new-password' : 'current-password', placeholder: 'סיסמה', dir: 'ltr', minlength: 8, required: mode !== 'reset' });
    const name = h('input', { class: 't-input', placeholder: 'השם שיוצג (למשל: המורה דנה)', maxlength: 60, required: true });
    const msg = msgEl();
    const submit = h('button', { class: 'btn wide', type: 'submit' }, { login: 'כניסה', signup: 'הרשמה', reset: 'שליחת קישור לאיפוס' }[mode]);
    const form = h('form', {
      class: 'account-form', onsubmit: async (e) => {
        e.preventDefault();
        submit.disabled = true; msg.textContent = '';
        try {
          if (mode === 'login') {
            const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
            if (error) throw error;
            await afterSignIn();
          } else if (mode === 'signup') {
            const { data, error } = await sb.auth.signUp({
              email: email.value.trim(), password: pass.value,
              options: { data: { display_name: name.value.trim() }, emailRedirectTo: redirectTo() }
            });
            if (error) throw error;
            if (data.session) await afterSignIn();
            else setMsg(msg, 'נרשמתם! שלחנו מייל אישור. לחצו על הקישור במייל ואז התחברו כאן.', true);
          } else {
            const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: redirectTo() });
            if (error) throw error;
            setMsg(msg, 'אם המייל רשום, נשלח אליו קישור לבחירת סיסמה חדשה.', true);
          }
        } catch (err) { setMsg(msg, authError(err)); }
        submit.disabled = false;
      }
    }, mode === 'signup' && name, email, mode !== 'reset' && pass, submit, msg);
    const tab = (m, label) => h('button', { class: 'tab' + (m === mode ? ' active' : ''), onclick: () => renderAuth(m) }, label);
    main.append(h('div', { class: 'card' },
      h('div', { class: 'tabs t-tabs' }, tab('login', 'כניסה'), tab('signup', 'הרשמה למורים'), tab('reset', 'שכחתי סיסמה')),
      h('p', { class: 'muted small' }, 'הלוח מיועד למורים. תלמידים נכנסים מהמשחק עצמו עם קוד הכיתה — בלי מייל.'),
      form),
      h('p', { class: 'muted small', style: 'text-align:center' }, h('a', { href: STUDENT_URL }, 'למשחק עצמו ←')));
    (mode === 'signup' ? name : email).focus();
  }

  function renderNewPassword() {
    const main = shell('בחירת סיסמה חדשה');
    const pass = h('input', { class: 't-input', type: 'password', autocomplete: 'new-password', minlength: 8, dir: 'ltr', placeholder: 'סיסמה חדשה (לפחות 8 תווים)', required: true });
    const msg = msgEl();
    main.append(h('div', { class: 'card' }, h('form', {
      class: 'account-form', onsubmit: async (e) => {
        e.preventDefault();
        const { error } = await sb.auth.updateUser({ password: pass.value });
        if (error) return setMsg(msg, authError(error));
        setMsg(msg, 'הסיסמה עודכנה ✓', true);
        setTimeout(() => { location.hash = ''; afterSignIn(); }, 800);
      }
    }, pass, h('button', { class: 'btn wide', type: 'submit' }, 'שמירה'), msg)));
  }

  async function afterSignIn() {
    const { data } = await sb.auth.getUser();
    const user = data && data.user;
    if (!user || user.is_anonymous) { await sb.auth.signOut(); return renderAuth('login'); }
    const { data: row, error } = await sb.from('teachers').select('id, display_name').eq('id', user.id).maybeSingle();
    if (error) return fail(shell('לוח מורה'), error);
    if (row) me = row;
    else {
      const display = (user.user_metadata && user.user_metadata.display_name) || (user.email || '').split('@')[0] || 'מורה';
      const ins = await sb.from('teachers').insert({ id: user.id, display_name: display.slice(0, 60) }).select().single();
      if (ins.error) return fail(shell('לוח מורה'), ins.error);
      me = ins.data;
    }
    if (!location.hash.startsWith('#/')) location.hash = '#/';
    route();
  }

  async function logout() {
    await sb.auth.signOut();
    me = null;
    location.hash = '';
    renderAuth('login');
  }

  // ---------- routing ----------

  function route() {
    if (!me) return;
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    if (parts[0] === 'class' && parts[1]) return renderClass(parts[1], parts[2] || 'students');
    if (parts[0] === 'student' && parts[1]) return renderStudent(parts[1]);
    return renderClasses();
  }
  window.addEventListener('hashchange', route);

  // ---------- classes ----------

  async function renderClasses() {
    const main = shell('הכיתות שלי');
    loading(main);
    // Count students from the class_id column only: teachers can't read every column of students (PIN hashes),
    // so an embedded students(count) is refused.
    const [cls, stu] = await Promise.all([
      sb.from('classes').select('id, name, join_code, created_at').order('created_at'),
      sb.from('students').select('class_id')
    ]);
    const error = cls.error || stu.error;
    if (error) return fail(main, error);
    const counts = {};
    for (const s of stu.data) counts[s.class_id] = (counts[s.class_id] || 0) + 1;
    const data = cls.data;
    const name = h('input', { class: 't-input grow', placeholder: 'שם הכיתה (למשל: י׳3 אנגלית)', maxlength: 60, required: true });
    const msg = msgEl();
    main.replaceChildren(
      h('div', { class: 'card' },
        h('h2', null, `שלום ${me.display_name} 👋`),
        data.length ? h('div', { class: 'class-list' }, data.map(c => h('a', { class: 'class-item', href: `#/class/${c.id}` },
          h('span', { style: 'font-size:1.6rem' }, '🏫'),
          h('span', { class: 'grow' }, h('b', null, c.name), h('div', { class: 'muted small' }, (counts[c.id] === 1 ? 'תלמיד אחד' : `${counts[c.id] || 0} תלמידים`))),
          h('span', { class: 'code' }, c.join_code))))
          : h('p', { class: 'muted' }, 'עוד אין כיתות. צרו כיתה ראשונה — התלמידים יצטרפו עם הקוד שלה.')),
      h('div', { class: 'card' },
        h('h2', null, '➕ כיתה חדשה'),
        h('form', {
          class: 'row-wrap', onsubmit: async (e) => {
            e.preventDefault();
            const { data: c, error: err } = await sb.from('classes').insert({ teacher_id: me.id, name: name.value.trim() }).select().single();
            if (err) return setMsg(msg, 'יצירת הכיתה נכשלה: ' + err.message);
            location.hash = `#/class/${c.id}`;
          }
        }, name, h('button', { class: 'btn small', type: 'submit' }, 'יצירה')), msg));
  }

  // ---------- one class ----------

  async function loadClassData(classId) {
    const [cls, students] = await Promise.all([
      sb.from('classes').select('*').eq('id', classId).maybeSingle(),
      sb.from('students').select('id, username, created_at, last_active, accommodations').eq('class_id', classId).order('username')
    ]);
    if (cls.error) throw cls.error;
    if (!cls.data) throw new Error('הכיתה לא נמצאה');
    if (students.error) throw students.error;
    const ids = students.data.map(s => s.id);
    let states = [], lessons = [];
    if (ids.length) {
      const since = new Date(Date.now() - 7 * DAY).toISOString();
      const [st, lr] = await Promise.all([
        sb.from('student_state').select('student_id, state, xp, streak, words_known, lessons_done, updated_at').in('student_id', ids),
        sb.from('lesson_results').select('student_id, seconds, at').in('student_id', ids).gte('at', since).limit(5000)
      ]);
      if (st.error) throw st.error;
      if (lr.error) throw lr.error;
      states = st.data; lessons = lr.data;
    }
    const stateBy = new Map(states.map(s => [s.student_id, s]));
    const minutes = new Map();
    for (const l of lessons) minutes.set(l.student_id, (minutes.get(l.student_id) || 0) + (l.seconds || 0) / 60);
    const rows = students.data.map(s => {
      const st = stateBy.get(s.id);
      return {
        ...s, state: st ? st.state : null, xp: st ? st.xp : 0, streak: st ? st.streak : 0,
        words: st ? st.words_known : 0, lessons: st ? st.lessons_done : 0,
        minutes7: minutes.get(s.id) || 0, unit: currentUnit(st && st.state)
      };
    });
    return { cls: cls.data, rows };
  }

  async function renderClass(classId, tab) {
    const main = shell('כיתה', '#/');
    loading(main);
    let data;
    try { data = await loadClassData(classId); } catch (e) { return fail(main, e); }
    const { cls, rows } = data;
    app.querySelector('.t-top h1').textContent = cls.name;

    const link = `${STUDENT_URL}?class=${cls.join_code}`;
    const copyMsg = msgEl();
    const share = h('div', { class: 'card' },
      h('div', { class: 'row-wrap' },
        h('div', { class: 'grow' }, h('div', { class: 'muted small' }, 'קוד הכיתה'), h('div', { class: 'code big' }, cls.join_code)),
        h('button', {
          class: 'btn small', onclick: async () => {
            const text = `מצטרפים לכיתה "${cls.name}" במשחק Zero to Hero: ${link}`;
            try {
              if (navigator.share) await navigator.share({ title: 'Zero to Hero', text, url: link });
              else { await navigator.clipboard.writeText(link); setMsg(copyMsg, 'הקישור הועתק ✓', true); }
            } catch (e) { /* cancelled */ }
          }
        }, '🔗 שיתוף קישור הצטרפות')),
      h('p', { class: 'muted small' }, 'התלמידים פותחים את הקישור (או נכנסים למשחק ולוחצים "התחברות לכיתה"), בוחרים שם וקוד סודי של 4 ספרות. לא צריך מייל.'),
      copyMsg);

    const tabBtn = (t, label) => h('a', { class: 'tab' + (t === tab ? ' active' : ''), href: `#/class/${classId}/${t}` }, label);
    const body = h('div', { class: 'card' });
    main.replaceChildren(share,
      h('div', { class: 'tabs t-tabs' }, tabBtn('students', `👥 תלמידים (${rows.length})`), tabBtn('insights', '📊 תובנות'), tabBtn('settings', '⚙️ הגדרות')),
      body);
    if (tab === 'insights') renderInsights(body, cls, rows);
    else if (tab === 'settings') renderClassSettings(body, cls, rows);
    else renderRoster(body, cls, rows);
  }

  function renderRoster(body, cls, rows) {
    if (!rows.length) {
      body.append(h('h2', null, 'עוד אין תלמידים'), h('p', { class: 'muted' }, 'שתפו את קוד הכיתה. תלמידים יופיעו כאן ברגע שיצטרפו.'));
      return;
    }
    const activeWeek = rows.filter(r => r.last_active && Date.now() - new Date(r.last_active) < 7 * DAY).length;
    const mean = k => rows.reduce((n, r) => n + (r[k] || 0), 0) / rows.length;
    const avg = k => Math.round(mean(k));
    body.append(h('div', { class: 'stats-grid' },
      h('div', { class: 'stat' }, h('b', null, `${activeWeek}/${rows.length}`), 'פעילים השבוע'),
      h('div', { class: 'stat' }, h('b', null, avg('words')), 'מילים בממוצע'),
      h('div', { class: 'stat' }, h('b', null, avg('lessons')), 'שיעורים בממוצע'),
      h('div', { class: 'stat' }, h('b', null, fmtMin(mean('minutes7'))), 'דקות בממוצע השבוע')));

    const cols = [
      ['username', 'תלמיד'], ['last_active', 'פעילות אחרונה'], ['unit', 'שלב נוכחי'], ['lessons', 'שיעורים'],
      ['words', 'מילים'], ['minutes7', 'דקות (7 ימים)'], ['streak', 'רצף'], ['xp', 'XP']
    ];
    let sortKey = 'username', dir = 1;
    const tbody = h('tbody');
    const draw = () => {
      const sorted = rows.slice().sort((a, b) => {
        const x = a[sortKey], y = b[sortKey];
        if (sortKey === 'last_active') return dir * ((x ? new Date(x) : 0) - (y ? new Date(y) : 0));
        return dir * (typeof x === 'number' ? x - y : String(x || '').localeCompare(String(y || ''), 'he'));
      });
      tbody.replaceChildren(...sorted.map(r => h('tr', { onclick: () => { location.hash = `#/student/${r.id}`; } },
        h('td', { class: 'name', 'data-label': 'תלמיד' }, r.username, Object.keys(r.accommodations || {}).length ? ' ♿' : ''),
        h('td', { 'data-label': 'פעילות אחרונה' }, h('span', null, h('span', { class: 'dot ' + activityDot(r.last_active) }), ago(r.last_active))),
        h('td', { 'data-label': 'שלב נוכחי' }, r.unit),
        h('td', { class: 'num', 'data-label': 'שיעורים' }, r.lessons),
        h('td', { class: 'num', 'data-label': 'מילים' }, r.words),
        h('td', { class: 'num', 'data-label': 'דקות (7 ימים)' }, fmtMin(r.minutes7)),
        h('td', { class: 'num', 'data-label': 'רצף' }, r.streak ? '🔥 ' + r.streak : '—'),
        h('td', { class: 'num', 'data-label': 'XP' }, r.xp))));
    };
    const head = h('tr', null, cols.map(([k, label]) => h('th', {
      onclick: () => { dir = sortKey === k ? -dir : (k === 'username' || k === 'unit' ? 1 : -1); sortKey = k; draw(); }
    }, label)));
    draw();
    body.append(
      h('div', { class: 'row-wrap', style: 'margin:14px 0 6px' },
        h('span', { class: 'grow muted small' }, '♿ = יש התאמות. לחצו על תלמיד לפרטים.'),
        h('button', { class: 'btn ghost small', onclick: () => exportCsv(cls, rows) }, '⬇️ ייצוא CSV')),
      h('div', { style: 'overflow-x:auto' }, h('table', { class: 'roster' }, h('thead', null, head), tbody)));
  }

  function exportCsv(cls, rows) {
    const header = ['תלמיד', 'פעילות אחרונה', 'שלב נוכחי', 'שיעורים', 'מילים', 'דקות 7 ימים', 'רצף', 'XP', ...SKILLS.map(([, l]) => l + ' %'), 'מבחן מיקום'];
    const lines = rows.map(r => {
      const skills = (r.state && r.state.skills) || {};
      return [r.username, r.last_active ? new Date(r.last_active).toLocaleString('he-IL') : '', r.unit, r.lessons, r.words, Math.round(r.minutes7), r.streak, r.xp,
        ...SKILLS.map(([k]) => { const s = skills[k]; const n = s ? s.ok + s.bad : 0; return n ? Math.round(100 * s.ok / n) : ''; }), placementSummary(r.state)];
    });
    download(`${cls.name}-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...lines].map(l => l.map(csvCell).join(',')).join('\n'));
  }

  async function renderInsights(body, cls, rows) {
    body.append(h('h2', null, '📊 תובנות לכיתה'));
    if (!rows.length) { body.append(h('p', { class: 'muted' }, 'אין עדיין נתונים.')); return; }

    // Class skill accuracy (from saves)
    const totals = {};
    for (const r of rows) for (const [k, s] of Object.entries((r.state && r.state.skills) || {})) {
      totals[k] = totals[k] || { ok: 0, bad: 0 }; totals[k].ok += s.ok; totals[k].bad += s.bad;
    }
    body.append(h('h3', null, 'הצלחה לפי מיומנות'), h('div', { class: 'bars' }, SKILLS.map(([k, label]) => {
      const s = totals[k]; const n = s ? s.ok + s.bad : 0; const pct = n ? Math.round(100 * s.ok / n) : 0;
      return h('div', { class: 'bar-row' }, h('span', null, label), h('div', { class: 'bar' }, h('div', { style: `width:${pct}%` })), h('span', { class: 'muted small' }, n ? pct + '%' : '—'));
    })));

    // Most-missed items, last 30 days
    const box = h('div', null, h('p', { class: 'muted' }, 'טוען…'));
    body.append(h('h3', null, 'מילים ומשפטים שהכי קשים לכיתה (30 ימים)'), box);
    const since = new Date(Date.now() - 30 * DAY).toISOString();
    const { data, error } = await sb.from('attempts').select('student_id, item_id, result').in('student_id', rows.map(r => r.id)).gte('at', since).neq('result', 'soft').limit(20000);
    if (error) { box.replaceChildren(h('p', { class: 'error' }, error.message)); }
    else {
      const agg = new Map();
      for (const a of data) {
        const g = agg.get(a.item_id) || { n: 0, wrong: 0, students: new Set() };
        g.n++; if (a.result === 'wrong') { g.wrong++; g.students.add(a.student_id); }
        agg.set(a.item_id, g);
      }
      const top = [...agg.entries()].filter(([, g]) => g.n >= 3 && g.wrong > 0)
        .sort((a, b) => b[1].wrong / b[1].n - a[1].wrong / a[1].n || b[1].students.size - a[1].students.size).slice(0, 15);
      box.replaceChildren(top.length ? h('ul', { class: 'list' }, top.map(([id, g]) => {
        const it = BY_ID.get(id);
        return h('li', null, h('span', null, it ? en(it.en) : id, it ? h('span', { class: 'muted' }, ' — ', it.he) : ''),
          h('span', { class: 'muted small' }, `${Math.round(100 * g.wrong / g.n)}% טעויות · ${g.students.size} תלמידים`));
      })) : h('p', { class: 'muted' }, 'עוד אין מספיק תשובות כדי לזהות קשיים.'));
    }

    // Who needs a nudge
    const idle = rows.filter(r => !r.last_active || Date.now() - new Date(r.last_active) >= 7 * DAY);
    body.append(h('h3', null, 'לא שיחקו שבוע או יותר'),
      idle.length ? h('ul', { class: 'list' }, idle.map(r => h('li', null, h('a', { href: `#/student/${r.id}` }, r.username), h('span', { class: 'muted small' }, ago(r.last_active)))))
        : h('p', { class: 'success' }, 'כולם פעילים השבוע 🎉'));
  }

  function renderClassSettings(body, cls, rows) {
    const name = h('input', { class: 't-input grow', value: cls.name, maxlength: 60 });
    const nameMsg = msgEl();
    const codeMsg = msgEl();
    const applyMsg = msgEl();
    body.append(
      h('h2', null, 'שם הכיתה'),
      h('div', { class: 'row-wrap' }, name, h('button', {
        class: 'btn small', onclick: async () => {
          const { error } = await sb.from('classes').update({ name: name.value.trim() }).eq('id', cls.id);
          setMsg(nameMsg, error ? error.message : 'נשמר ✓', !error);
          if (!error) app.querySelector('.t-top h1').textContent = name.value.trim();
        }
      }, 'שמירה'), nameMsg),
      h('h3', null, 'התאמות ברירת מחדל לתלמידים חדשים'),
      h('p', { class: 'muted small' }, 'כל תלמיד שיצטרף יקבל את ההתאמות האלה. אפשר לשנות לכל תלמיד בנפרד בדף שלו.'),
      accEditor(cls.default_accommodations || {}, async (acc) => {
        const { error } = await sb.from('classes').update({ default_accommodations: acc }).eq('id', cls.id);
        if (!error) cls.default_accommodations = acc;
        return error && error.message;
      }),
      h('div', { class: 'row-wrap', style: 'margin-top:8px' },
        h('button', {
          class: 'btn ghost small', onclick: async () => {
            if (!confirm(`להחיל את התאמות ברירת המחדל על כל ${rows.length} התלמידים הקיימים? זה מחליף את ההתאמות האישיות שלהם.`)) return;
            const { error } = await sb.from('students').update({ accommodations: cls.default_accommodations || {} }).eq('class_id', cls.id);
            setMsg(applyMsg, error ? error.message : 'הוחל על כל התלמידים ✓', !error);
          }
        }, 'להחיל על כל התלמידים הקיימים'), applyMsg),
      h('h3', null, 'קוד הכיתה'),
      h('div', { class: 'row-wrap' }, h('span', { class: 'code' }, cls.join_code), h('button', {
        class: 'btn ghost small', onclick: async () => {
          if (!confirm('ליצור קוד חדש? הקוד הישן יפסיק לעבוד להצטרפות (תלמידים שכבר הצטרפו לא מושפעים, אבל יצטרכו את הקוד החדש כדי להתחבר ממכשיר חדש).')) return;
          const { data, error } = await sb.rpc('regenerate_join_code', { p_class: cls.id });
          if (error) return setMsg(codeMsg, error.message);
          renderClass(cls.id, 'settings');
          setTimeout(() => toastish(`הקוד החדש: ${data}`), 50);
        }
      }, 'יצירת קוד חדש'), codeMsg),
      h('div', { class: 'card danger-zone', style: 'margin-top:18px' },
        h('h3', { style: 'margin-top:0' }, 'מחיקת הכיתה'),
        h('p', { class: 'muted small' }, 'מוחק את הכיתה, את כל התלמידים בה ואת כל ההתקדמות שלהם. אי אפשר לבטל.'),
        h('button', {
          class: 'btn bad small', onclick: async () => {
            const typed = prompt(`כדי למחוק, הקלידו את שם הכיתה: ${cls.name}`);
            if (typed == null) return;
            if (typed.trim() !== cls.name) return alert('השם לא תואם — לא נמחק.');
            const { error } = await sb.from('classes').delete().eq('id', cls.id);
            if (error) return alert(error.message);
            location.hash = '#/';
          }
        }, 'מחיקת הכיתה')));
  }

  function toastish(text) {
    const t = h('div', { class: 'toast', onclick: () => t.remove() }, text);
    document.body.appendChild(t); setTimeout(() => t.remove(), 6000);
  }

  // ---------- one student ----------

  async function renderStudent(studentId) {
    const main = shell('תלמיד', '#/');
    loading(main);
    const [s, st, lr] = await Promise.all([
      sb.from('students').select('id, class_id, username, created_at, last_active, accommodations, classes(name)').eq('id', studentId).maybeSingle(),
      sb.from('student_state').select('state, xp, streak, words_known, lessons_done, updated_at').eq('student_id', studentId).maybeSingle(),
      sb.from('lesson_results').select('unit_id, lesson, review, stars, steps, mistakes, seconds, at').eq('student_id', studentId).order('at', { ascending: false }).limit(30)
    ]);
    const err = s.error || st.error || lr.error;
    if (err) return fail(main, err);
    if (!s.data) return fail(main, 'התלמיד לא נמצא');
    const stu = s.data, save = st.data || {}, state = save.state || null;
    app.querySelector('.t-top h1').textContent = stu.username;
    app.querySelector('.t-top a').setAttribute('href', `#/class/${stu.class_id}`);

    // Minutes per day, last 7 days
    const days = [...Array(7)].map((_, i) => { return localDay(Date.now() - (6 - i) * DAY); });
    const perDay = Object.fromEntries(days.map(d => [d, 0]));
    for (const l of lr.data) { const d = localDay(l.at); if (d in perDay) perDay[d] += (l.seconds || 0) / 60; }
    const maxMin = Math.max(10, ...Object.values(perDay));

    const skills = (state && state.skills) || {};
    const weak = Object.entries((state && state.weak) || {}).sort((a, b) => b[1] - a[1]).slice(0, 12);
    const unitTitle = id => { const u = UNITS.find(x => x.id === id); return u ? `${u.icon} ${u.title}` : id; };

    const pin = h('input', { class: 't-input', inputmode: 'numeric', maxlength: 4, pattern: '[0-9]{4}', placeholder: '4 ספרות', style: 'max-width:140px;text-align:center;letter-spacing:.3em' });
    const pinMsg = msgEl();
    const rename = h('input', { class: 't-input grow', value: stu.username, maxlength: 20 });
    const renameMsg = msgEl();

    main.replaceChildren(
      h('div', { class: 'card' },
        h('div', { class: 'muted small' }, h('bdi', null, stu.classes ? stu.classes.name : ''), ' · הצטרף ', ago(stu.created_at), ' · פעילות אחרונה: ', ago(stu.last_active)),
        h('h2', { style: 'margin-top:6px' }, currentUnit(state)),
        h('div', { class: 'stats-grid' },
          h('div', { class: 'stat' }, h('b', null, save.lessons_done || 0), 'שיעורים'),
          h('div', { class: 'stat' }, h('b', null, save.words_known || 0), 'מילים ומשפטים'),
          h('div', { class: 'stat' }, h('b', null, save.xp || 0), 'XP'),
          h('div', { class: 'stat' }, h('b', null, save.streak ? '🔥 ' + save.streak : '—'), 'רצף ימים'))),
      placementCard(state),
      h('div', { class: 'card' },
        h('h2', null, 'מיומנויות'),
        h('div', { class: 'bars' }, SKILLS.map(([k, label]) => {
          const x = skills[k]; const n = x ? x.ok + x.bad : 0; const pct = n ? Math.round(100 * x.ok / n) : 0;
          return h('div', { class: 'bar-row' }, h('span', null, label), h('div', { class: 'bar' }, h('div', { style: `width:${pct}%` })),
            h('span', { class: 'muted small' }, n ? `${pct}% (${n})` : '—'));
        })),
        h('h3', null, 'דקות תרגול — 7 ימים אחרונים'),
        h('div', { class: 'bars' }, days.map(d => h('div', { class: 'bar-row' },
          h('span', { class: 'small' }, new Date(d + 'T12:00').toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric' })),
          h('div', { class: 'bar' }, h('div', { style: `width:${Math.round(100 * perDay[d] / maxMin)}%` })),
          h('span', { class: 'muted small' }, fmtMin(perDay[d]) + ' דק׳'))))),
      h('div', { class: 'card' },
        h('h2', null, 'קשיים'),
        weak.length ? h('ul', { class: 'list' }, weak.map(([id, n]) => {
          const it = BY_ID.get(id);
          return h('li', null, h('span', null, it ? en(it.en) : id, it ? h('span', { class: 'muted' }, ' — ', it.he) : ''), h('span', { class: 'muted small' }, mistakes(n)));
        })) : h('p', { class: 'muted' }, 'אין מילים שחוזרות על עצמן בטעויות.'),
        h('h3', null, 'שיעורים אחרונים'),
        lr.data.length ? h('ul', { class: 'list' }, lr.data.slice(0, 10).map(l => h('li', null,
          h('span', null, l.review ? '🧠 חזרה על טעויות' : `${unitTitle(l.unit_id)} · ${l.lesson != null ? 'שיעור ' + (l.lesson + 1) : `⏩ מבחן דילוג (${l.steps - l.mistakes}/${l.steps})`}`),
          h('span', { class: 'muted small' }, '⭐'.repeat(l.stars || 0), ` · ${Math.max(1, Math.round((l.seconds || 0) / 60))} דק׳ · ${ago(l.at)}`))))
          : h('p', { class: 'muted' }, 'עוד לא סיים שיעורים מאז שהצטרף לכיתה.')),
      h('div', { class: 'card' },
        h('h2', null, '♿ התאמות'),
        h('p', { class: 'muted small' }, 'מה שתקבעו כאן גובר על ההגדרות של התלמיד, והתלמיד לא יכול לשנות אותו. "התלמיד בוחר" = בלי התערבות.'),
        accEditor(stu.accommodations || {}, async (acc) => {
          const { error } = await sb.from('students').update({ accommodations: acc }).eq('id', stu.id);
          return error && error.message;
        })),
      h('div', { class: 'card' },
        h('h2', null, 'חשבון'),
        h('h3', null, 'קוד סודי חדש'),
        h('p', { class: 'muted small' }, 'אם התלמיד שכח את הקוד או שהחשבון ננעל אחרי 5 ניסיונות שגויים.'),
        h('div', { class: 'row-wrap' }, pin, h('button', {
          class: 'btn small', onclick: async () => {
            if (!/^\d{4}$/.test(pin.value)) return setMsg(pinMsg, 'צריך 4 ספרות.');
            const { error } = await sb.rpc('reset_student_pin', { p_student: stu.id, p_pin: pin.value });
            setMsg(pinMsg, error ? error.message : `הקוד עודכן ל-${pin.value} והחשבון שוחרר ✓`, !error);
            if (!error) pin.value = '';
          }
        }, 'עדכון'), pinMsg),
        h('h3', null, 'שינוי שם'),
        h('div', { class: 'row-wrap' }, rename, h('button', {
          class: 'btn small', onclick: async () => {
            const v = rename.value.trim();
            if (v.length < 2) return setMsg(renameMsg, 'לפחות 2 תווים.');
            const { error } = await sb.from('students').update({ username: v }).eq('id', stu.id);
            setMsg(renameMsg, error ? (error.code === '23505' ? 'השם תפוס בכיתה.' : error.message) : 'נשמר ✓', !error);
          }
        }, 'שמירה'), renameMsg),
        h('div', { class: 'card danger-zone', style: 'margin-top:18px' },
          h('h3', { style: 'margin-top:0' }, 'הסרה מהכיתה'),
          h('p', { class: 'muted small' }, 'מוחק את החשבון ואת כל ההתקדמות של התלמיד בשרת. אי אפשר לבטל.'),
          h('button', {
            class: 'btn bad small', onclick: async () => {
              if (!confirm(`להסיר את ${stu.username} מהכיתה ולמחוק את ההתקדמות שלו?`)) return;
              const { error } = await sb.from('students').delete().eq('id', stu.id);
              if (error) return alert(error.message);
              location.hash = `#/class/${stu.class_id}`;
            }
          }, 'הסרה'))));
  }

  // ---------- boot ----------

  async function boot() {
    if (!cfg.supabaseUrl || !window.supabase) {
      app.replaceChildren(h('p', { class: 'error', style: 'padding:20px' }, 'החיבור לשרת לא מוגדר (js/config.js).'));
      return;
    }
    try {
      const get = async p => { const r = await fetch(p, { cache: 'no-cache' }); if (!r.ok) throw new Error(p); return r.json(); };
      const [course, items] = await Promise.all([get('content/course.json'), get('content/items.json')]);
      const c = E.resolveCourse(course, items);
      UNITS = c.units; BY_ID = c.byId;
      PSKILLS = (await get('content/placement.json')).skills;
    } catch (e) { /* the dashboard still works without content titles */ }

    sb.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') setTimeout(renderNewPassword, 0); });
    const recovering = /type=recovery/.test(location.hash);
    const { data } = await sb.auth.getSession();
    if (recovering) return renderNewPassword();
    if (!data.session) return renderAuth('login');
    await afterSignIn();
  }

  window.Z2H_TEACHER = { route, sb };
  boot();
})();
