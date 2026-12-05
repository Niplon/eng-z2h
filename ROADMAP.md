# Roadmap — Zero to Hero

Where this project is going, and why. Keep this file up to date as decisions change.

**Target learners:** Hebrew-speaking high-school students (grades 10–11), mostly near-beginners, including students with learning difficulties. They use the app mainly on phones. Goal: the **3-point English bagrut**.

**Teaching approach:** comprehensible input first, explicit grammar second. Learners get a lot of English they mostly understand, built around their interests. Short targeted lessons cover the points where Hebrew interferes. The full framework is summarised in the [appendix](#appendix-the-framework).

---

## 1. Decisions

| # | Question | Decision |
|---|---|---|
| D1 | Learner level | Mostly near-beginners, so **phonics and decoding are the main path**, not a side branch. A placement test lets stronger students skip ahead. |
| D2 | Setting | **Student accounts and a teacher dashboard.** This needs a backend. |
| D3 | Exam target | **3-point bagrut.** |
| D4 | Learning-difficulty support | **Hebrew instructions are read aloud.** |
| D5 | Hebrew in practice | Translation exercises **stay, as one option** among English-only types. The Hebrew-letter pronunciation guide stays **as an optional aid** (a setting). |
| D6 | Audio and images | Browser text-to-speech (English `en-US`, Hebrew `he-IL`). Images are generated SVG or come from a free open-licensed set (see §6). |
| D7 | AI features (speaking or writing feedback) | **Not now.** Everything must work without an AI model. |
| D8 | Devices | **Mainly mobile**, so the app is designed mobile-first and installable as a home-screen web app (PWA). |
| D9 | Video and other input | **In the app**, including embedded YouTube or other sources. |
| D10 | Roadmap | This file is the roadmap. |
| D11 | Backend | **Supabase** is approved. |
| D12 | Videos | **The project owner provides the videos** (format in Phase 5). |
| D13 | Bagrut sources | Align Phase 7 with the **2025 and 2026** 3-point exams. |
| D14 | Images | **OpenMoji** approved, licence CC BY-SA 4.0 (credit shown in the app and the README). |
| D15 | Timeline | No fixed date: **as soon as possible**, delivered in releases (§3a). |

---

## 2. Current state (v1, December 2026)

A static web game with no build step: `index.html`, `js/data.js` (content), `js/engine.js` (logic), `js/app.js` (UI). It is hosted on GitHub Pages.

- 18 units and 54 lessons: alphabet (letter names), 8 vocabulary units (about 120 words), 8 sentence units (about 90 sentences).
- Exercises: new-item card, multiple choice (English→Hebrew, Hebrew→English, listen→meaning), match pairs, typing (translation and dictation), word-tile sentences, speaking (Web Speech API).
- Game layer: 5 hearts, stars, XP, ranks, streak, review of mistakes. Progress is stored in `localStorage` only.

### Compared with the framework

| Area | Status |
|---|---|
| 0. Diagnose | ✅ Placement test and per-unit "test out" (R2). |
| 1. Alphabet and sounds | 🟡 Letter *names* in A–Z order. No sounds, no high-use-first order, no handwriting, no pictures. |
| 2. Phonics and decoding | ❌ Missing |
| 3. Core vocabulary | 🟡 About 120 words, no spaced repetition, no pictures |
| 4. Input phase | ❌ Missing |
| 5. Output phase | 🟡 Translation typing and repeat-after-me speaking only |
| 6. Bagrut layer | ❌ Missing |
| Interest-based content | ❌ Generic topics |
| Short and daily | 🟡 Streak only; some lessons run 26 steps |
| Hebrew-specific errors | 🟡 Optional tips only, no targeted practice; no present perfect or pronunciation work |
| Hebrew only for explanation | ⚠️ Conflict: nearly all practice is translation |
| Fluency before accuracy | ⚠️ Conflict: hearts, failing a whole lesson, every error corrected |
| Listen while reading | 🟡 Single items only, no connected text |
| Visible progress | 🟡 XP and stars, not words learned or texts read |
| Age-appropriate | 🟡 Some childish items and icons |
| Learning-difficulty adaptations | 🟡 Partial; instructions are text only |

### Conflicts to fix (included in the phases below)

1. Practice is almost entirely translation. Translation becomes one option (D5).
2. The Hebrew-letter pronunciation guide (`say`) maps English onto Hebrew sounds. It can't show th, w vs v, or ship vs sheep. It becomes an optional setting, and the phonics track replaces its role.
3. Spelling is tested (typing from unit 3) before any decoding is taught.
4. Letters are taught by name in A–Z order, not by sound in high-use order.
5. Accuracy-first rules: 0 hearts fails the lesson, a failed speaking item costs a heart, short words need exact spelling.
6. A strict linear path with no way to test out.
7. Lessons are too long for learners with learning difficulties.

---

## 3. Phases

Effort: **S** about 1–3 days · **M** about 1–2 weeks · **L** several weeks (often mostly content work).
Phases are ordered by impact on near-beginners. Phases 3 and 4 can run in parallel with Phase 2 after Phase 1 is done.

### Phase 0 — Foundations, no backend yet (M) — ✅ done (December 2026)

Status:
- **Done:** JSON content with stable ids, item state, the learning-difficulty rules, Hebrew read-aloud with a missing-voice hint, the optional-aid settings, installable app and offline cache, record-and-compare speaking.
- **Deferred:**
  - Correcting only the lesson's target pattern needs error tags (Phase 4).
  - A dyslexia-friendly *font file* isn't bundled yet; there's an extra-spacing mode instead.
  - Settings are per device until Phase 1 lets teachers set accommodations.

Needed before anything else can scale.

- **Content moves to versioned JSON** in `content/`. Every item gets a stable `id` (schema in §5). The engine reads JSON instead of `data.js`.
- **Per-item learning state** (§5), stored locally in this phase and synced in Phase 1.
- **Rules friendly to learning difficulties:**
  - No hearts by default (teacher can turn them on).
  - Lessons capped at 8–12 items.
  - Speaking never costs anything.
  - Errors are corrected only for the lesson's target pattern, plus the right answer shown once.
- **Hebrew read-aloud (D4):** a 🔊 next to every instruction and grammar tip, plus an "always read instructions aloud" setting, using `he-IL` text-to-speech. If the phone has no Hebrew voice, show a one-time message on how to install one.
- **Optional-aid settings (D5):** "Show Hebrew pronunciation" and "Include translation exercises".
- **Mobile polish (D8):**
  - Installable home-screen app with offline caching.
  - Large tap targets, and layout that keeps working when the on-screen keyboard opens.
  - Font-size setting and a dyslexia-friendly font option.
- **Speaking fallback without AI (D7, D8):** if speech recognition isn't available (it's unreliable on iPhone), use record → play back → compare with the model audio → student marks themselves.

**Done when:** v1 content runs from JSON; a lesson never fails a learner; every instruction can be heard in Hebrew; the app installs on Android and iPhone.

### Phase 1 — Accounts and teacher dashboard (L) — ✅ built (December 2026)

Status: built and tested against a local Postgres that imitates Supabase (41 security checks), and in the browser with a stand-in client. The one-time setup in [`docs/supabase-setup.md`](docs/supabase-setup.md) is done and was checked end to end on the live project.

Changes from the original plan:
- Student devices sign in **anonymously**, then link to the student by class code, username and PIN. This replaced picture passwords: no email, and one student can use several devices.
- The per-item learning state is stored inside the synced save (`student_state.state`), not as one row per item. `attempts` keeps every answer for analytics.
- Assignments and the daily goal move to R2.
- The "most common Hebrew-interference errors" view waits for Phase 4's error tags. Until then the dashboard shows the items each class finds hardest.

- **Backend: Supabase** (D11): Postgres, login, row-level security, free tier. The front end stays static on GitHub Pages.
  - Setup needed from the project owner: create the Supabase project and share its URL and public (anon) key. Those two are safe in the front end. The service-role key must **never** go into this repo, which is public.
  - Access rules are enforced in the database with row-level security: a student sees only their own data, a teacher only their own classes.
- **Student login built for minors:** the teacher creates a class and gets a join code. Students sign in with the class code, a username, and a picture password or PIN. **No student email.** Collect the least personal data possible, and confirm with the school's privacy rules before launch.
- **Teacher dashboard (mobile-friendly, also used on desktop):**
  - Classes and roster: create, join codes, reset a student's PIN.
  - Per student: placement result, current stage, lessons done, **words known**, per-skill level (letters, decoding, listening, vocabulary, reading, writing, speaking), minutes per day, streak, last active.
  - Per class: the most common **Hebrew-interference error types**, and items most students fail.
  - **Accommodations per student:** read-aloud always on, fewer choices, no hearts, longer audio, pronunciation guide on.
  - Assign units or content and set a daily goal.
  - CSV export.
- Sync local progress to the account. Lessons keep working offline and sync later.

**Done when:** a teacher can create a class, students join from phones, and the dashboard shows live progress and error types.

### Phase 2 — Placement test and phonics track (L)

The main path for near-beginners (D1). It replaces `abc1`/`abc2`.

- **Placement test (M):** ✅ built (December 2026). About 10 minutes, adaptive, scored separately for letter sounds, letter names, decoding (real and made-up words), listening, vocabulary and spelling. It sets the starting point and unlocks content, and the result shows on the dashboard. Any unit also gets **"test out"** ✅ (⏩ on the unit: its challenge without speaking or retries; 8 of 10 right counts that unit and every earlier unfinished one as done).
  - How it works: each skill climbs its levels (`content/placement.json`). A level is passed with 2 right answers and failed with 2 wrong ones, and the skill stops at the first failed level. "לא יודע/ת" counts as wrong, so guessing isn't needed. Reading skills are skipped when the letters aren't there yet, so a true beginner answers about 6 questions.
  - No right/wrong feedback during the test. The result screen shows each skill and where the student starts.
  - Units are "tested out" as a prefix of the course, by the rules in `content/placement.json`. A retake never locks a unit again. Tested-out units stay playable but don't add to words known.
  - The result is stored in the student's save (`state.placement`), which already syncs, so no new table was needed. When the phonics track replaces `abc1`/`abc2`, the letter, sound and decoding levels will choose the phonics starting point.
- **Phonics track — status (December 2026):** ✅ units `ph1`–`ph9` alternate with the word units after the ABCs (ph1, greet, ph2, numbers, … ph8, verbs, ph9), so listening and picture vocabulary start on day 1 alongside decoding. They cover: the four letter-sound groups with short words made only from taught letters, blends, digraphs, long vowels, r-controlled vowels and endings, and 30 sight words. Students who had already reached a later unit skip the phonics units before it (the ones further on are new material); the placement test places into them by sounds and decoding level. Still to do: b/d/p/q "odd one out", trace-then-copy, decodable micro-texts, and the remaining ~20 sight words. `abc1`/`abc2` (letter names) stay as the first two units for now.
  - Text-to-speech can't say a bare sound reliably, so each sound is taught through a keyword with a picture (s → sun ☀️) plus its Hebrew-letter equivalent (ס). Pictures are emoji for now (OpenMoji later).
- **Phonics sequence:**
  1. Letter sounds in groups: s a t p i n → m d g o c k → e u r h b f l → j v w x y z q
  2. Blending 3-letter short-vowel words (sat, pin, dog)
  3. Lowercase and uppercase, with drills for b/d/p/q and m/w
  4. Consonant blends (st, pl, tr)
  5. Digraphs: sh, ch, th, wh, ck, ng
  6. Long vowels and spelling patterns: silent-e (cake, bike), ai/ay (rain), oa/ow (boat), ee/ea (sheep), igh
  7. R-controlled vowels (car, bird) and common endings (-ing, -ed, -s)
  8. About 50 high-frequency irregular sight words (the, was, said, you, are…)
- **New exercise types:**
  - Hear a sound → pick the letter. ✅ (through the keyword; also letter → picture)
  - Blend the sounds → pick the picture. ✅ (read the word → pick the picture)
  - Build a word from letter tiles. ✅ (digraphs are one tile)
  - Minimal-pair listening (ship/sheep, very/wary, think/sink). ✅ (hear → pick among words spelled alike)
  - Spot the odd letter (b/d/p/q).
  - **Trace, then copy** on a touch canvas (multisensory: see, say, hear, write).
- **Decodable micro-texts** for teens (2–5 sentences using only the patterns taught so far), with read-along highlighting.

**Done when:** a near-beginner can go from no letter sounds to reading decodable teen texts aloud, with the dashboard tracking each step.

### Phase 3 — Vocabulary and spaced repetition (L, mostly content)

- **Spaced repetition:** a simple box system (Leitner, 5 boxes) over **all** items learned, not just mistakes. A daily **5–10 minute review** card on the home screen. Items move between boxes based on recall in English-only exercise types.
- **Vocabulary target:**
  - 500 words → 1,000 (the core for 3-point bagrut)
  - → about 2,000 high-frequency words as a stretch goal, from a high-frequency word list for learners (exact source to be decided)
  - Each word has an image, audio and a CEFR level.
- **Teen themes (D1 + framework):** gaming, sports, music, social media and creators, school life, food, travel, tech, friendship. The current childish items (`baby`, "The dog is big") and egg/chick rank icons get replaced.
- **Images first, writing later:** while decoding is weak, items show a picture with audio. The written form appears as the student's phonics stage allows.

### Phase 4 — English-first practice and Hebrew-interference mini-lessons (M)

- **English-only exercise types:**
  - Picture → word, and audio → picture
  - Fill the gap in an English sentence
  - English definitions
  - True/false about a picture

  Translation exercises stay as one option (D5), and the teacher can turn them on or off per student.
- **Mini-lessons on Hebrew interference.** Each is a contrastive card ("in Hebrew X, in English Y") read aloud in Hebrew, followed by 5–8 targeted English drills:
  - *to be* in the present: fix "He happy" → "He is happy"
  - a / an / the, and zero article
  - adjective before noun (word-tile order)
  - present simple vs continuous
  - **present perfect** (new unit), vs past simple
  - pronunciation: th, w/v, ship/sheep, h; minimal pairs plus record-and-compare
  - spelling–sound mismatch and written vowels (vowel-pattern spelling drills)
- **Error tagging:** every mistake records an error type. The dashboard and feedback focus on 1–2 patterns at a time (fluency before accuracy).

### Phase 5 — Input library (L, mostly content and curation)

The bulk of learning time, according to the framework.

- **Graded stories and dialogues** at 90–95% known words, checked automatically against the student's known-word list. Read-along: text and audio together with **word-by-word highlighting**. Tap a word for audio, picture and a Hebrew gloss. 2–4 comprehension questions (some answerable by picture).
- **Video (D9):**
  - Curated clips per level and theme, embedded **in the app** with the privacy-enhanced YouTube player (`youtube-nocookie.com`) and English captions forced on.
  - Each clip comes with a short task: before (key words), during (spot or tick), after (a few questions).
  - Teachers can add clips to a class playlist.
  - Embeds work only for videos whose owners allow embedding. Students can't search YouTube from the app.
  - **The project owner provides the clips (D12).** For each clip, send: link, optional start and end time, level (beginner / basic / bagrut), theme, and any key words or questions you want asked. A spreadsheet is fine; it gets converted into `content/videos/*.json`. Missing tasks are drafted by the project and reviewed by you.
- Progress counts texts read and minutes listened.

### Phase 6 — Output (M)

- **Writing progression:**
  - Copy a sentence (after tracing in Phase 2)
  - Sentence frames ("I like ___ because ___")
  - Short messages or a journal with a self-checklist: capital letter, *to be*, article, full stop
  - Short paragraph
  - The teacher sees submissions on the dashboard and can leave a short comment. No AI feedback (D7).
- **Speaking:**
  - Shadowing: listen, then say it, with recognition or record-and-compare.
  - Picture prompts ("Describe the picture").
  - Recorded answers the teacher can listen to (optional; needs storage and consent).

### Phase 7 — 3-point bagrut layer (L)

- Align with the **2025 and 2026 3-point exams** (D13). Analyse them for text types and lengths, question types, vocabulary level, writing tasks and the oral-exam format, and write the results into `docs/bagrut-analysis.md`.
  - The exam papers themselves should **not** be committed: the repo is public and the papers belong to the Ministry of Education. Keep them private and commit only the analysis and our own original practice items written in the same format.
  - The papers need to be supplied (PDF), or this session's network needs access to the Ministry's site to fetch them.
- Reading-comprehension question types and strategies (main idea, details, vocabulary in context, reference words), timed only as an option.
- Writing tasks in the exam format.
- Oral exam practice: personal questions, describing a picture, and topic project prompts, with record-and-compare.
- A practice-test mode that shows the readiness score on the dashboard.

### Quick wins to do any time (S) — ✅ done

- Progress view: **words known**, texts read, per-skill bars.
- Replace childish rank icons and items.
- Make grammar tips part of the lesson flow, not hidden behind 💡.

---

### 3a. Release plan (D15: as soon as possible)

Each release is usable on its own by a class.

| Release | Contains | Result |
|---|---|---|
| **R1 — Classroom pilot** | Phase 0 ✅ + Phase 1 ✅ (Supabase set up) + quick wins ✅ | Students log in on phones, current content with kinder rules and Hebrew read-aloud, teacher dashboard live. |
| **R2 — Near-beginner path** | Phase 2 + Phase 3 (spaced repetition, first 500 words, OpenMoji images) | Placement test, phonics from letter sounds to decodable texts, daily review. |
| **R3 — English-first and input** | Phase 4 + Phase 5 (owner's videos and first graded stories) | Hebrew-interference mini-lessons, read-along stories, video tasks. |
| **R4 — Bagrut ready** | Phase 3 to 1,000 words + Phase 6 + Phase 7 | Writing and speaking tasks, exam-format practice and readiness score. |

---

## 4. Lesson flow (target)

```
Placement ─► Phonics track (near-beginners) ──────────► Decodable texts
                 │                                            │
                 └─ from day 1: listening + picture vocab ────┤
                                                              ▼
Daily session (20–30 min, on a phone):
  1. Review due items (spaced repetition)       5–10 min
  2. New lesson (8–12 items)                    5–10 min
  3. Input: story / video with task            10 min
  4. (sometimes) Hebrew-interference mini-lesson or writing task
```

Stages 1 and 2 are done in order. Listening and vocabulary start on day 1 as audio and pictures, and switch to text as decoding develops.

---

## 5. Data model

The content stays as versioned JSON in the repo. Learner data lives in the backend (Phase 1) and is cached locally for offline use.

```jsonc
// content/items/*.json
{
  "id": "w.game.0012",
  "en": "player",
  "he": "שחקן",                      // short gloss, optional in practice
  "say": "פְּלֵייֶר",                   // optional pronunciation aid (D5)
  "kind": "word",                    // letter | sound | word | phrase | sentence
  "cefr": "A1",
  "freq": 412,                       // rank in the frequency list
  "themes": ["gaming", "sports"],
  "phonics": ["ay", "r-controlled"], // patterns needed to decode it
  "errors": [],                      // Hebrew-interference tags it practises
  "image": "img/player.svg",
  "example": { "en": "She is a great player.", "he": "היא שחקנית מעולה." }
}
// content/units/*.json — ordered item ids + lesson recipe + tip { he, en }
// content/texts/*.json — graded story/dialogue: sentences, item ids, questions, level
// content/videos/*.json — provider, video id, start/end, level, themes, task
```

```sql
-- backend tables (Phase 1)
teachers(id, display_name, ...)
classes(id, teacher_id, name, join_code)
students(id, class_id, username, pin_hash, accommodations jsonb, settings jsonb)
item_state(student_id, item_id, box, due_at, seen, correct, wrong, last_seen)
attempts(id, student_id, item_id, exercise_type, skill, correct, error_tag, ms, at)
lesson_results(student_id, unit_id, lesson, stars, minutes, at)
placement_results(student_id, skill, level, at)
writing_submissions(id, student_id, prompt_id, text, teacher_comment, at)
assignments(id, class_id, content_ref, due_at)
```

Skills tracked: `letters, decoding, listening, vocabulary, reading, writing, speaking`.
Error tags: `to-be, article, adj-order, tense-continuous, tense-perfect, pron-th, pron-wv, pron-vowel-length, pron-h, spelling-vowel`.

---

## 6. Images (D6)

**Decision (D14): OpenMoji.** Credit line in the app's About screen and in the README: “Emoji graphics by OpenMoji – the open-source emoji and icon project. License: CC BY-SA 4.0.” Any OpenMoji SVG we edit is shared under the same licence.

Sources, in order:

1. **[OpenMoji](https://openmoji.org)**: about 4,000 open-source SVG icons in one consistent style, which suits teens and isn't childish. Licence **CC BY-SA 4.0**: requires credit, and changed versions must keep the same licence. Bundle the SVGs you use with the app, so it works offline.
2. **[Twemoji](https://github.com/jdecked/twemoji)**: SVG emoji graphics, licence **CC BY 4.0** (credit required). A good source for everyday objects.
3. **Generated SVG** made for this project: simple scenes and diagrams (mouth shapes for th, w/v), built from shared parts.
4. **Figma connector (already connected to this workspace):** can generate vector illustrations when a custom image is needed. Export them as SVG and commit them. Check what your Figma plan allows for generation and licensing.

Avoid stock photo sites for core vocabulary: their licences and styles vary, and many images aren't appropriate for students.

---

## 7. Risks and constraints

- **Minors' privacy (Phase 1):** collect as little as possible, no student emails. Get school or parent consent before storing voice recordings. Check the school's rules for student data before launch.
- **Mobile speech:** speech recognition is unreliable on iPhone browsers. Record-and-compare is the fallback that always works.
- **Hebrew voices:** some phones have no `he-IL` voice installed. Detect this and guide the student to install one.
- **Embedded video:** clips can be removed or have embedding turned off. Check the playlist links regularly, and keep text and audio input as the main material.
- **Content volume is the bottleneck,** not code: 1,000–2,000 words, decodable texts, graded stories and video tasks. Plan time for writing and reviewing content.

---

## 8. Open questions

Resolved: backend (D11), videos (D12), bagrut sources (D13), images (D14), timeline (D15).

Still open:

1. Who reviews the graded texts and word lists for level and content? (Default: the project drafts them and the project owner approves.)
2. Supply the 2025 and 2026 exam papers, or allow network access to the Ministry's site (Phase 7).
3. ~~Supabase project URL and public key~~ received, and the one-time setup ([`docs/supabase-setup.md`](docs/supabase-setup.md)) is done.

---

## Appendix: the framework

**Stages**

0. Diagnose: test letters (names and sounds), decoding, listening, vocabulary and writing separately.
1. Alphabet and letter sounds, high-use letters first, with handwriting.
2. Phonics and decoding, with teen decodable texts.
3. Core vocabulary to about 2,000 words with daily spaced repetition.
4. Input phase, the bulk of learning time.
5. Output phase.
6. Exam layer (bagrut).

Stages 1 and 2 are done in order. Stages 3 and 4 start on day 1 as audio and pictures.

**Guidelines**

- Interest over curriculum.
- Short and daily.
- Explicitly target Hebrew-specific errors.
- Use Hebrew for explanation only.
- Fluency before accuracy.
- Listen while reading.
- Make progress visible.
- Use age-appropriate materials.

**Learning difficulties**

- Shorter chunks, more repetition, quick wins.
- Multisensory phonics: see, say, hear, write.
- Minimal reading load, supported by audio and visuals.
