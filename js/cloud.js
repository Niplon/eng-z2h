/*
 * Student accounts + sync with Supabase (R1, Phase 1).
 *
 * - A device signs in anonymously, then links to a student with class code + username + PIN.
 * - The game keeps working offline: attempts and lesson results go to an outbox in localStorage
 *   and are uploaded when the device is online (inserts are idempotent through client_id).
 * - The full save is uploaded (debounced) after changes; on sign-in the newer save wins.
 */
(function () {
  'use strict';
  const cfg = window.Z2H_CONFIG || {};
  const PROFILE_KEY = 'z2h-student';
  const OUTBOX_KEY = 'z2h-outbox';
  const OUTBOX_MAX = 3000;
  const enabled = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
  let sb = null;

  class CloudError extends Error {
    constructor(code, cause) { super(code); this.code = code; this.cause = cause; }
  }

  function client() {
    if (!enabled) throw new CloudError('disabled');
    if (!sb) {
      sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
        auth: { storageKey: 'z2h-student-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
    }
    return sb;
  }

  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const writeJSON = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full / private */ } };

  const profile = () => readJSON(PROFILE_KEY, null);
  const setProfile = p => writeJSON(PROFILE_KEY, p);

  const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });

  const KNOWN_ERRORS = ['class_not_found', 'username_taken', 'login_failed', 'locked', 'invalid_pin', 'invalid_username'];
  function codeOf(err) {
    const m = String((err && (err.message || err.msg || err.error_description || err.code)) || err || '');
    for (const k of KNOWN_ERRORS) if (m.includes(k)) return k;
    if (/anonymous/i.test(m) && /disabled|not enabled/i.test(m)) return 'anon_disabled';
    if (/rate limit|too many/i.test(m)) return 'rate_limited';
    if (/fetch|network|load failed|timeout/i.test(m) || !navigator.onLine) return 'network';
    return 'unknown';
  }

  async function ensureSession() {
    const c = client();
    const { data } = await c.auth.getSession();
    if (data.session) return data.session;
    const r = await c.auth.signInAnonymously();
    if (r.error) throw new CloudError(codeOf(r.error), r.error);
    return r.data.session;
  }

  async function link(fn, code, username, pin) {
    try {
      await ensureSession();
    } catch (e) {
      throw e instanceof CloudError ? e : new CloudError(codeOf(e), e);
    }
    const { data, error } = await client().rpc(fn, { p_code: code, p_username: username, p_pin: pin });
    if (error) throw new CloudError(codeOf(error), error);
    if (data && data.error) throw new CloudError(data.error);
    const p = {
      id: data.student_id, username: data.username, classId: data.class_id,
      className: data.class_name, classCode: data.class_code, accommodations: data.accommodations || {}
    };
    setProfile(p);
    return p;
  }

  /** New student: create an account in a class. */
  const join = (code, username, pin) => link('join_class', code, username, pin);
  /** Returning student on this device. */
  const login = (code, username, pin) => link('student_login', code, username, pin);

  async function logout() {
    try {
      await flush();
      const { data } = await client().auth.getUser();
      if (data && data.user) await client().from('student_devices').delete().eq('auth_uid', data.user.id);
      await client().auth.signOut();
    } catch (e) { /* offline: forget locally anyway */ }
    setProfile(null);
    writeJSON(OUTBOX_KEY, null);
  }

  /**
   * Re-read the student's row (accommodations, name, class).
   * Returns the updated profile, or { removed: true } if this device is no longer linked
   * (teacher removed the student). Returns null when offline.
   */
  async function refreshProfile() {
    const p = profile();
    if (!p) return null;
    try {
      const { data, error } = await client().from('students').select('id, username, accommodations, class_id, classes(name, join_code)').eq('id', p.id).maybeSingle();
      if (error) return null;
      if (!data) { setProfile(null); writeJSON(OUTBOX_KEY, null); return { removed: true }; }
      const np = { ...p, username: data.username, accommodations: data.accommodations || {},
        className: data.classes ? data.classes.name : p.className, classCode: data.classes ? data.classes.join_code : p.classCode };
      setProfile(np);
      return np;
    } catch (e) { return null; }
  }

  async function pullState() {
    const p = profile();
    if (!p) return null;
    const { data, error } = await client().from('student_state').select('state, updated_at').eq('student_id', p.id).maybeSingle();
    if (error) throw new CloudError(codeOf(error), error);
    return data ? data.state : null;
  }

  let pushTimer = null, pendingState = null;
  /** Upload the save (debounced). `summary` feeds the teacher's roster columns. */
  function pushState(state, summary, now) {
    if (!profile()) return;
    pendingState = { state, summary };
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, now ? 0 : 2500);
  }
  async function pushNow() {
    const p = profile();
    if (!p || !pendingState || !navigator.onLine) return;
    const { state, summary } = pendingState;
    pendingState = null;
    const { error } = await client().from('student_state').upsert({
      student_id: p.id, state, updated_at: new Date().toISOString(), ...summary
    }, { onConflict: 'student_id' });
    if (error) pendingState = pendingState || { state, summary }; // retry on the next push/flush
  }

  /** Queue an attempt or lesson result for upload. kind: 'attempt' | 'lesson' */
  function queue(kind, row) {
    const p = profile();
    if (!p) return;
    const box = readJSON(OUTBOX_KEY, []);
    box.push({ kind, row: { client_id: uuid(), student_id: p.id, at: new Date().toISOString(), ...row } });
    writeJSON(OUTBOX_KEY, box.slice(-OUTBOX_MAX));
  }

  let flushing = null;
  async function flush() {
    if (!profile() || !navigator.onLine) return;
    if (flushing) return flushing;
    flushing = (async () => {
      const box = readJSON(OUTBOX_KEY, []);
      const tables = { attempt: 'attempts', lesson: 'lesson_results' };
      const sent = new Set();
      for (const [kind, table] of Object.entries(tables)) {
        const rows = box.filter(b => b.kind === kind).map(b => b.row);
        for (let i = 0; i < rows.length; i += 200) {
          const chunk = rows.slice(i, i + 200);
          const { error } = await client().from(table).upsert(chunk, { onConflict: 'client_id', ignoreDuplicates: true });
          if (error) break;
          chunk.forEach(r => sent.add(r.client_id));
        }
      }
      // Keep whatever wasn't sent (and anything queued while we were sending).
      writeJSON(OUTBOX_KEY, readJSON(OUTBOX_KEY, []).filter(b => !sent.has(b.row.client_id)));
      await pushNow();
    })().finally(() => { flushing = null; });
    return flushing;
  }

  const pending = () => readJSON(OUTBOX_KEY, []).length;

  if (enabled) {
    window.addEventListener('online', () => flush());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { clearTimeout(pushTimer); flush(); } });
  }

  window.Z2H_CLOUD = { enabled, profile, join, login, logout, refreshProfile, pullState, pushState, queue, flush, pending, CloudError };
})();
